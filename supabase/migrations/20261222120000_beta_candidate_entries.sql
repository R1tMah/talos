-- Dated entries per beta candidate (feedback, updates, status changes), replacing the undated
-- feedback/updates blobs in the new UI. Expand only: the blobs stay, and so does
-- update_beta_candidate's 7-arg signature, which custom tool v2 still calls.

create table public.beta_candidate_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  candidate_id uuid not null references public.beta_candidates(id),
  kind text not null check (kind in ('feedback', 'update', 'status')),
  body text not null check (body = btrim(body) and body <> '' and char_length(body) <= 4000),
  noted_on date not null default public.owner_today(),
  -- Split out of an undated blob: the day is the candidate's last edit, not when it was said.
  date_approx boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index beta_candidate_entries_by_candidate
  on public.beta_candidate_entries (user_id, candidate_id, noted_on desc);

alter table public.beta_candidate_entries enable row level security;
revoke all on public.beta_candidate_entries from anon, authenticated;
grant select, insert, update on public.beta_candidate_entries to authenticated;

create policy owner_read on public.beta_candidate_entries for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_owner()));
create policy owner_insert on public.beta_candidate_entries for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_owner()));
create policy owner_update on public.beta_candidate_entries for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_owner()))
  with check (user_id = (select auth.uid()) and (select public.is_owner()));

alter table public.beta_candidates
  add column account_email text check (account_email is null or (account_email = lower(btrim(account_email)) and account_email like '%_@_%' and char_length(account_email) <= 320)),
  add column status_changed_at timestamptz;

create function public.add_beta_candidate_entry(
  p_candidate_id uuid,
  p_kind text,
  p_body text,
  p_noted_on date default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_body text := regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g');
  v_row public.beta_candidate_entries;
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  if p_kind is null or p_kind not in ('feedback', 'update') then
    return jsonb_build_object('status', 'invalid', 'detail', 'An entry is feedback or an update.');
  end if;
  if v_body = '' or char_length(v_body) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Write something (up to 4,000 characters).');
  end if;
  if not exists (select 1 from public.beta_candidates where id = p_candidate_id and deleted_at is null) then
    return jsonb_build_object('status', 'not_found', 'detail', 'Candidate not found.');
  end if;
  insert into public.beta_candidate_entries (candidate_id, kind, body, noted_on)
  values (p_candidate_id, p_kind, v_body, coalesce(p_noted_on, public.owner_today()))
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

create function public.update_beta_candidate_entry(p_id uuid, p_body text, p_noted_on date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_body text := regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g');
  v_row public.beta_candidate_entries;
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  if v_body = '' or char_length(v_body) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Write something (up to 4,000 characters).');
  end if;
  if p_noted_on is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick a date.');
  end if;
  update public.beta_candidate_entries
  set body = v_body, noted_on = p_noted_on, date_approx = false
  where id = p_id and deleted_at is null
  returning * into v_row;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'Entry not found.');
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

create function public.remove_beta_candidate_entry(p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  update public.beta_candidate_entries set deleted_at = now() where id = p_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'Entry not found.');
  end if;
  return jsonb_build_object('status', 'saved');
end;
$$;

create function public.set_beta_candidate_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.beta_candidates;
  v_row public.beta_candidates;
  v_labels constant jsonb := '{"candidate": "Candidate", "invited": "Invited", "active": "Active", "passed": "Passed"}';
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  if p_status is null or p_status not in ('candidate', 'invited', 'active', 'passed') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown status.');
  end if;
  select * into v_before from public.beta_candidates where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'Candidate not found.');
  end if;
  if v_before.status = p_status then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before));
  end if;
  update public.beta_candidates
  set status = p_status, status_changed_at = now(), updated_at = now()
  where id = p_id
  returning * into v_row;
  insert into public.beta_candidate_entries (candidate_id, kind, body)
  values (p_id, 'status', (v_labels->>v_before.status) || ' → ' || (v_labels->>p_status));
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

create function public.set_beta_candidate_account(p_id uuid, p_email text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_row public.beta_candidates;
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  if v_email is not null and (v_email not like '%_@_%' or char_length(v_email) > 320) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Enter the email they sign in with.');
  end if;
  update public.beta_candidates
  set account_email = v_email, updated_at = now()
  where id = p_id and deleted_at is null
  returning * into v_row;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'Candidate not found.');
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function
  public.add_beta_candidate_entry(uuid, text, text, date),
  public.update_beta_candidate_entry(uuid, text, date),
  public.remove_beta_candidate_entry(uuid),
  public.set_beta_candidate_status(uuid, text),
  public.set_beta_candidate_account(uuid, text)
from public, anon;
grant execute on function
  public.add_beta_candidate_entry(uuid, text, text, date),
  public.update_beta_candidate_entry(uuid, text, date),
  public.remove_beta_candidate_entry(uuid),
  public.set_beta_candidate_status(uuid, text),
  public.set_beta_candidate_account(uuid, text)
to authenticated;

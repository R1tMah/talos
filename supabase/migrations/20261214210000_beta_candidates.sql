-- Owner-only list of potential beta testers and why they'd be good to invite.
-- Soft-deleted via deleted_at; every read and write requires is_owner().

create table public.beta_candidates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 120),
  contact text check (contact is null or (contact = btrim(contact) and contact <> '' and char_length(contact) <= 200)),
  notes text not null default '' check (char_length(notes) <= 4000),
  status text not null default 'candidate' check (status in ('candidate', 'invited', 'active', 'passed')),
  deleted_at timestamptz
);

create index beta_candidates_user_id on public.beta_candidates (user_id);

alter table public.beta_candidates enable row level security;
revoke all on public.beta_candidates from anon, authenticated;
grant select, insert, update on public.beta_candidates to authenticated;

create policy owner_read on public.beta_candidates for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_owner()));
create policy owner_insert on public.beta_candidates for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_owner()));
create policy owner_update on public.beta_candidates for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_owner()))
  with check (user_id = (select auth.uid()) and (select public.is_owner()));

create function public.add_beta_candidate(
  p_name text,
  p_contact text default null,
  p_notes text default '',
  p_status text default 'candidate'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_contact text := nullif(btrim(coalesce(p_contact, '')), '');
  v_notes text := btrim(coalesce(p_notes, ''));
  v_status text := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'candidate');
  v_row public.beta_candidates;
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  if v_name = '' or char_length(v_name) > 120 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Enter a name (1 to 120 characters).');
  end if;
  if v_contact is not null and char_length(v_contact) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Contact must be 200 characters or fewer.');
  end if;
  if char_length(v_notes) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Notes must be 4,000 characters or fewer.');
  end if;
  if v_status not in ('candidate', 'invited', 'active', 'passed') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown status.');
  end if;
  insert into public.beta_candidates (name, contact, notes, status)
  values (v_name, v_contact, v_notes, v_status)
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.add_beta_candidate(text, text, text, text) from public, anon;
grant execute on function public.add_beta_candidate(text, text, text, text) to authenticated;

create function public.update_beta_candidate(
  p_id uuid,
  p_name text,
  p_contact text default null,
  p_notes text default '',
  p_status text default 'candidate'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_contact text := nullif(btrim(coalesce(p_contact, '')), '');
  v_notes text := btrim(coalesce(p_notes, ''));
  v_status text := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'candidate');
  v_row public.beta_candidates;
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  if v_name = '' or char_length(v_name) > 120 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Enter a name (1 to 120 characters).');
  end if;
  if v_contact is not null and char_length(v_contact) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Contact must be 200 characters or fewer.');
  end if;
  if char_length(v_notes) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Notes must be 4,000 characters or fewer.');
  end if;
  if v_status not in ('candidate', 'invited', 'active', 'passed') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown status.');
  end if;
  update public.beta_candidates
  set name = v_name, contact = v_contact, notes = v_notes, status = v_status, updated_at = now()
  where id = p_id and deleted_at is null
  returning * into v_row;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'Candidate not found.');
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.update_beta_candidate(uuid, text, text, text, text) from public, anon;
grant execute on function public.update_beta_candidate(uuid, text, text, text, text) to authenticated;

create function public.remove_beta_candidate(p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner can manage beta candidates.');
  end if;
  update public.beta_candidates
  set deleted_at = now(), updated_at = now()
  where id = p_id and deleted_at is null;
  return jsonb_build_object('status', case when found then 'saved' else 'not_found' end);
end;
$$;

revoke execute on function public.remove_beta_candidate(uuid) from public, anon;
grant execute on function public.remove_beta_candidate(uuid) to authenticated;

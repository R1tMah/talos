-- Add owner-tracked updates and user feedback to beta_candidates, keeping existing
-- 4-arg add_beta_candidate / 5-arg update_beta_candidate callers working during deploy.
alter table public.beta_candidates
  add column updates text not null default '' check (char_length(updates) <= 4000),
  add column feedback text not null default '' check (char_length(feedback) <= 4000);

drop function public.add_beta_candidate(text, text, text, text);
create function public.add_beta_candidate(
  p_name text,
  p_contact text default null,
  p_notes text default '',
  p_status text default 'candidate',
  p_updates text default '',
  p_feedback text default ''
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
  v_updates text := btrim(coalesce(p_updates, ''));
  v_feedback text := btrim(coalesce(p_feedback, ''));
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
  if char_length(v_updates) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Updates must be 4,000 characters or fewer.');
  end if;
  if char_length(v_feedback) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Feedback must be 4,000 characters or fewer.');
  end if;
  if v_status not in ('candidate', 'invited', 'active', 'passed') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown status.');
  end if;
  insert into public.beta_candidates (name, contact, notes, status, updates, feedback)
  values (v_name, v_contact, v_notes, v_status, v_updates, v_feedback)
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.add_beta_candidate(text, text, text, text, text, text) from public, anon;
grant execute on function public.add_beta_candidate(text, text, text, text, text, text) to authenticated;

drop function public.update_beta_candidate(uuid, text, text, text, text);
create function public.update_beta_candidate(
  p_id uuid,
  p_name text,
  p_contact text default null,
  p_notes text default '',
  p_status text default 'candidate',
  p_updates text default null,
  p_feedback text default null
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
  v_updates text := case when p_updates is null then null else btrim(p_updates) end;
  v_feedback text := case when p_feedback is null then null else btrim(p_feedback) end;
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
  if v_updates is not null and char_length(v_updates) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Updates must be 4,000 characters or fewer.');
  end if;
  if v_feedback is not null and char_length(v_feedback) > 4000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Feedback must be 4,000 characters or fewer.');
  end if;
  if v_status not in ('candidate', 'invited', 'active', 'passed') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown status.');
  end if;
  update public.beta_candidates
  set name = v_name,
      contact = v_contact,
      notes = v_notes,
      status = v_status,
      updates = coalesce(v_updates, updates),
      feedback = coalesce(v_feedback, feedback),
      updated_at = now()
  where id = p_id and deleted_at is null
  returning * into v_row;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'Candidate not found.');
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.update_beta_candidate(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_beta_candidate(uuid, text, text, text, text, text, text) to authenticated;

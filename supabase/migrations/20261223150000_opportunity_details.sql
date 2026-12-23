-- Recruiting 9B: an opportunity's location and employment type (contract §1's `location` and
-- `employmentType`, not stored in v1). A new table keyed by opportunity_id, per contract §4 and
-- §8: adding columns to applications or application_reminders would make undo_action see every
-- earlier action on them as a conflict.
--
-- One row per opportunity, kept for good: clearing both values sets them to null rather than
-- soft deleting, so Undo's soft delete and restore of the insert never collide with the unique
-- index (as application_status_stages does).

create table public.opportunity_details (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  created_at timestamptz not null default now(),
  -- A to-apply or application id (contract §4), so no foreign key. Read back through
  -- opportunity_id(opportunity_id), so two to-apply rows one application absorbed still resolve.
  opportunity_id uuid not null,
  location text check (length(location) <= 200),
  employment_type text check (length(employment_type) <= 100),
  deleted_at timestamptz
);

create unique index opportunity_details_opportunity_idx on public.opportunity_details (user_id, opportunity_id)
  where deleted_at is null;

alter table public.opportunity_details enable row level security;
grant select, insert, update on public.opportunity_details to authenticated;
create policy owner_all on public.opportunity_details for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The row for any application or to-apply id's opportunity: the live one when there is one,
-- else the newest removed one (Undo of its insert), else none.
create function public.opportunity_details_row(p_opportunity_id uuid)
returns public.opportunity_details
language sql
stable
set search_path = ''
as $$
  select d.* from public.opportunity_details d
  where d.opportunity_id = p_opportunity_id or public.opportunity_id(d.opportunity_id) = p_opportunity_id
  order by (d.deleted_at is null) desc, d.created_at desc, d.id
  limit 1
$$;

-- Location and employment type for any application or to-apply id. { status: 'saved', row,
-- action_id } (action_id null when nothing changed) | { status: 'not_found' } (no such record
-- the caller can see: also the cross-user guard) | { status: 'invalid', detail }. Values are
-- trimmed; blank is none.
create function public.set_opportunity_details(p_record_id uuid, p_location text, p_employment_type text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_opp uuid := public.opportunity_id(p_record_id);
  v_location text := nullif(btrim(coalesce(p_location, '')), '');
  v_type text := nullif(btrim(coalesce(p_employment_type, '')), '');
  v_before public.opportunity_details;
  v_row public.opportunity_details;
  v_action uuid;
begin
  if v_opp is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if length(v_location) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Location is over 200 characters.');
  end if;
  if length(v_type) > 100 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Employment type is over 100 characters.');
  end if;

  select * into v_before from public.opportunity_details_row(v_opp);
  if v_before.id is null then
    if v_location is null and v_type is null then
      return jsonb_build_object('status', 'saved', 'row', null, 'action_id', null);
    end if;
    insert into public.opportunity_details (opportunity_id, location, employment_type)
    values (v_opp, v_location, v_type)
    returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'opportunity_details', v_row.id, null, to_jsonb(v_row))
    returning id into v_action;
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
  end if;

  perform 1 from public.opportunity_details where id = v_before.id for update;
  if v_before.deleted_at is null and v_before.location is not distinct from v_location
     and v_before.employment_type is not distinct from v_type then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.opportunity_details
  set location = v_location, employment_type = v_type, deleted_at = null
  where id = v_before.id
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'opportunity_details', v_row.id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- What the detail page and its Edit sheet read: { location, employment_type }, both null when
-- none was saved (or the id isn't the caller's).
create function public.get_opportunity_details(p_record_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('location', d.location, 'employment_type', d.employment_type)
  from (select 1) one
  left join lateral (
    select * from public.opportunity_details_row(public.opportunity_id(p_record_id)) x where x.deleted_at is null
  ) d on true
$$;

-- ==== Undo ================================================================================
-- Copied from 20261223141700_opportunity_foundation.sql, plus opportunity_details.
create or replace function public.undoable_table(p_table text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_table = any (array['weights', 'breaks', 'food_log', 'saved_meals', 'leetcode_log', 'callbacks', 'notes',
                              'applications', 'foods', 'workouts', 'sets', 'exercises', 'application_reminders', 'runs',
                              'reminders', 'finance_transactions', 'checking_balances', 'vanguard_holdings', 'subscriptions',
                              'seasons', 'season_notes', 'phases', 'spending', 'life_experiences', 'eod_answers',
                              'callback_updates', 'chess_notes', 'saved_spends', 'application_resumes', 'resume_templates',
                              'resume_entries', 'resume_bullets', 'resume_skill_lines', 'job_attachments', 'spend_categories',
                              'application_statuses', 'experience_categories', 'journals', 'season_journals',
                              'application_status_stages', 'opportunity_details'])
$$;

revoke execute on function public.opportunity_details_row(uuid) from public, anon;
grant execute on function public.opportunity_details_row(uuid) to authenticated;
revoke execute on function public.set_opportunity_details(uuid, text, text, text) from public, anon;
grant execute on function public.set_opportunity_details(uuid, text, text, text) to authenticated;
revoke execute on function public.get_opportunity_details(uuid) from public, anon;
grant execute on function public.get_opportunity_details(uuid) to authenticated;

-- Recruiting v1: one opportunity across its whole lifecycle, read over the tables that already
-- exist. docs/recruiting/opportunity-contract.md is the contract this implements.
--
-- Nothing existing changes shape. An opportunity's ID is the ID of the record that first
-- captured it: the earliest to-apply row (application_reminders) linked to an application, or
-- the application itself when none is. Applying already links the to-apply row to the new
-- application (apply_application_reminder, close_apply_reminders), so the ID stays the same
-- from capture to applied to closed, and no row needs a new column or a backfill.
--
-- Stage semantics go in a new table, not a column on application_statuses: a new column would
-- change to_jsonb(application_statuses), and undo_action would then see every earlier status
-- action as a conflict.

-- ==== Stage semantics for a user's statuses ===============================================
-- One row per status, kept for good: clearing a choice sets stage to null (the key's default
-- applies again), so Undo's soft delete and restore never collide with the unique index.

create table public.application_status_stages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  created_at timestamptz not null default now(),
  status_id uuid not null references public.application_statuses(id),
  stage text check (stage in ('applied', 'assessment', 'interview', 'offer', 'closed')),
  closure_reason text check (closure_reason in ('rejected', 'withdrawn', 'accepted', 'no_response')),
  deleted_at timestamptz,
  check (closure_reason is null or stage = 'closed')
);

create unique index application_status_stages_status_idx on public.application_status_stages (user_id, status_id);

alter table public.application_status_stages enable row level security;
grant select, insert, update on public.application_status_stages to authenticated;
create policy owner_all on public.application_status_stages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- A status's stage and closure reason: the user's choice when they made one, else the
-- starting status's by its key, else none. A status no list row has (free text from an import
-- or an old write) has none. Removed statuses keep theirs, for the applications still on them.
create function public.status_stage(p_status text)
returns table (stage text, closure_reason text)
language sql
stable
set search_path = ''
as $$
  with s as (
    select s.id, s.key from public.application_statuses s
    where lower(s.name) = lower(btrim(p_status))
    order by (s.deleted_at is null) desc, s.deleted_at desc nulls first
    limit 1
  )
  select coalesce(c.stage, case s.key when 'applied' then 'applied' when 'oa' then 'assessment'
                                       when 'interview' then 'interview' when 'offer' then 'offer'
                                       when 'rejected' then 'closed' end),
         case when c.stage is not null then c.closure_reason
              when s.key = 'rejected' then 'rejected' end
  from s
  left join public.application_status_stages c on c.status_id = s.id and c.deleted_at is null
$$;

-- Sets (or, with a null stage, clears) one status's stage. Returns { status: 'saved', row,
-- action_id } (action_id null when nothing changed) | { status: 'not_found' } | { status: 'invalid' }.
create function public.set_application_status_stage(p_status_id uuid, p_stage text, p_closure_reason text default null, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.application_status_stages;
  v_row public.application_status_stages;
  v_action uuid;
begin
  if (p_stage is not null and p_stage not in ('applied', 'assessment', 'interview', 'offer', 'closed'))
     or (p_closure_reason is not null and (p_stage is distinct from 'closed'
         or p_closure_reason not in ('rejected', 'withdrawn', 'accepted', 'no_response'))) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not exists (select 1 from public.application_statuses where id = p_status_id) then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_before from public.application_status_stages where status_id = p_status_id for update;
  if not found then
    if p_stage is null then
      return jsonb_build_object('status', 'saved', 'row', null, 'action_id', null);
    end if;
    insert into public.application_status_stages (status_id, stage, closure_reason)
    values (p_status_id, p_stage, p_closure_reason)
    returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'application_status_stages', v_row.id, null, to_jsonb(v_row))
    returning id into v_action;
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
  end if;

  if v_before.deleted_at is null and v_before.stage is not distinct from p_stage
     and v_before.closure_reason is not distinct from p_closure_reason then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.application_status_stages
  set stage = p_stage, closure_reason = p_closure_reason, deleted_at = null
  where id = v_before.id
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_status_stages', v_row.id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ==== The opportunity ID ==================================================================
-- Any application or to-apply id → its opportunity's ID, or null when the caller can't see
-- such a record (another user's, or none). Later tables (contacts, events, prep) store this
-- ID and read it back through this function, so two to-apply rows that one application
-- absorbed still resolve to one opportunity.
create function public.opportunity_id(p_record_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select coalesce(
        (select r.id from public.application_reminders r where r.application_id = a.id order by r.created_at, r.id limit 1),
        a.id)
     from public.applications a where a.id = p_record_id),
    (select coalesce(
        (select coalesce(
            (select r2.id from public.application_reminders r2 where r2.application_id = a.id order by r2.created_at, r2.id limit 1),
            a.id)
         from public.applications a where a.id = r.application_id and a.deleted_at is null),
        r.id)
     from public.application_reminders r where r.id = p_record_id))
$$;

-- ==== The opportunities ===================================================================
-- Every live opportunity, one row each: an application (with the to-apply row it came from,
-- when there is one), or a to-apply row not yet applied. Removed records (deleted_at) are left
-- out, as every screen leaves them out. Reads go through each table's own policy.
create view public.opportunities_v1 with (security_invoker = true) as
select
  coalesce(r.id, a.id) as id,
  a.user_id,
  a.company as organization,
  a.position as role,
  coalesce(a.posting_url, r.posting_url) as link,
  coalesce(a.job_description, r.job_description) as description,
  coalesce(r.noted_date, a.applied_date) as captured_on,
  a.applied_date as applied_on,
  a.status as status_label,
  st.stage,
  st.closure_reason,
  a.id as application_id,
  r.id as to_apply_id,
  coalesce(a.reminder_id, r.reminder_id) as next_action_reminder_id,
  a.created_at
from public.applications a
left join lateral (
  select x.* from public.application_reminders x where x.application_id = a.id order by x.created_at, x.id limit 1
) r on true
left join lateral public.status_stage(a.status) st on true
where a.deleted_at is null
union all
select
  r.id,
  r.user_id,
  r.company,
  r.position,
  r.posting_url,
  r.job_description,
  r.noted_date,
  null::date,
  null::text,
  'saved',
  null::text,
  null::uuid,
  r.id,
  r.reminder_id,
  r.created_at
from public.application_reminders r
where r.deleted_at is null
  and not exists (select 1 from public.applications a where a.id = r.application_id and a.deleted_at is null);

grant select on public.opportunities_v1 to authenticated;

-- ==== Undo ================================================================================
-- Copied from 20261221173500_season_journals.sql, plus application_status_stages.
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
                              'application_status_stages'])
$$;

revoke execute on function public.status_stage(text) from public, anon;
grant execute on function public.status_stage(text) to authenticated, service_role;
revoke execute on function public.set_application_status_stage(uuid, text, text, text) from public, anon;
grant execute on function public.set_application_status_stage(uuid, text, text, text) to authenticated;
revoke execute on function public.opportunity_id(uuid) from public, anon;
grant execute on function public.opportunity_id(uuid) to authenticated, service_role;

-- Recurring reminders, the owner's only (like Long-Term Reminders): "Take out the trash every
-- Tuesday", "Pay rent on the 1st". A rule makes an ordinary public.reminders row (a copy) on each
-- day it falls on, due that day, so the banner, Done, dismiss and Undo treat it like any other.
--
--   recurring_reminders             the rule: the owner's words verbatim and one of four
--                                   schedules. saved_on is the logical day it was last saved.
--   recurring_reminder_occurrences  one row per (rule, day) handled: the copy made, or null when
--                                   that day was skipped because the previous copy was still open.
--                                   Never two copies of one day, and the link from a copy to its
--                                   rule (reminders itself is unchanged: undo_action compares whole
--                                   rows, so a new column there would make every older reminder
--                                   action look "changed since").
--
-- Only the latest occurrence on or before today is ever made, and only if it falls on or after
-- both start_date and saved_on: missed days never make several copies, and a save never makes a
-- copy for a past day. The cron job never writes to a rule, so Undo of a rule's add, edit or
-- delete never conflicts with it.

-- ==== Tables ================================================================================
create table public.recurring_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  body text not null check (btrim(body) <> ''),
  repeats text not null check (repeats in ('daily', 'weekly', 'monthly', 'yearly')),
  -- Weekly: extract(dow) numbers, 0 = Sunday, sorted and distinct.
  weekdays smallint[],
  -- Yearly.
  month smallint check (month between 1 and 12),
  -- Monthly and yearly. Past the month's end means its last day.
  month_day smallint check (month_day between 1 and 31),
  start_date date not null,
  saved_on date not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint recurring_reminders_schedule check (
    case repeats
      when 'daily' then weekdays is null and month is null and month_day is null
      when 'weekly' then weekdays is not null and cardinality(weekdays) between 1 and 7
        and 0 <= all (weekdays) and 6 >= all (weekdays) and month is null and month_day is null
      when 'monthly' then month_day is not null and weekdays is null and month is null
      when 'yearly' then month is not null and month_day is not null and weekdays is null
        and month_day <= extract(day from make_date(2000, month, 1) + interval '1 month' - interval '1 day')
    end
  )
);

create index recurring_reminders_user on public.recurring_reminders (user_id, created_at);

create table public.recurring_reminder_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  recurring_id uuid not null references public.recurring_reminders (id),
  occurrence date not null,
  reminder_id uuid references public.reminders (id),
  created_at timestamptz not null default now()
);

create unique index recurring_reminder_occurrences_day on public.recurring_reminder_occurrences (user_id, recurring_id, occurrence);
create index recurring_reminder_occurrences_reminder on public.recurring_reminder_occurrences (reminder_id) where reminder_id is not null;

-- ==== Access: own rows, and only the owner's ================================================
alter table public.recurring_reminders enable row level security;
alter table public.recurring_reminder_occurrences enable row level security;
revoke all on public.recurring_reminders, public.recurring_reminder_occurrences from anon, authenticated;
grant select, insert, update on public.recurring_reminders, public.recurring_reminder_occurrences to authenticated;
create policy owner_all on public.recurring_reminders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.recurring_reminder_occurrences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy recurring_reminders_owner_only on public.recurring_reminders
  as restrictive for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy recurring_reminders_owner_only on public.recurring_reminder_occurrences
  as restrictive for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- ==== Schedule arithmetic ===================================================================
-- The day of p_month (1-12) in p_year that a "day N" rule falls on: N, or the month's last day.
create function public.recurring_month_day(p_year int, p_month int, p_day int)
returns date
language sql
immutable
set search_path = ''
as $$
  select make_date(p_year, p_month, 1)
    + (least(p_day, extract(day from make_date(p_year, p_month, 1) + interval '1 month' - interval '1 day')::int) - 1)
$$;

-- The latest day on or before p_to that the schedule falls on.
create function public.recurring_on_or_before(p_repeats text, p_weekdays smallint[], p_month smallint, p_month_day smallint, p_to date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_repeats
    when 'daily' then p_to
    when 'weekly' then (select max(p_to - d) from generate_series(0, 6) d
                        where extract(dow from p_to - d)::smallint = any (p_weekdays))
    when 'monthly' then (select case when c <= p_to then c
                                     else public.recurring_month_day(extract(year from p_to - interval '1 month')::int,
                                                                     extract(month from p_to - interval '1 month')::int, p_month_day) end
                         from public.recurring_month_day(extract(year from p_to)::int, extract(month from p_to)::int, p_month_day) c)
    when 'yearly' then (select case when c <= p_to then c
                                    else public.recurring_month_day(extract(year from p_to)::int - 1, p_month, p_month_day) end
                        from public.recurring_month_day(extract(year from p_to)::int, p_month, p_month_day) c)
  end
$$;

-- The earliest day on or after p_from that the schedule falls on.
create function public.recurring_on_or_after(p_repeats text, p_weekdays smallint[], p_month smallint, p_month_day smallint, p_from date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_repeats
    when 'daily' then p_from
    when 'weekly' then (select min(p_from + d) from generate_series(0, 6) d
                        where extract(dow from p_from + d)::smallint = any (p_weekdays))
    when 'monthly' then (select case when c >= p_from then c
                                     else public.recurring_month_day(extract(year from p_from + interval '1 month')::int,
                                                                     extract(month from p_from + interval '1 month')::int, p_month_day) end
                         from public.recurring_month_day(extract(year from p_from)::int, extract(month from p_from)::int, p_month_day) c)
    when 'yearly' then (select case when c >= p_from then c
                                    else public.recurring_month_day(extract(year from p_from)::int + 1, p_month, p_month_day) end
                        from public.recurring_month_day(extract(year from p_from)::int, p_month, p_month_day) c)
  end
$$;

-- ==== Making a copy =========================================================================
-- Makes the rule's copy for its latest due day, if that day hasn't been handled. While the last
-- copy is still open the day is recorded as skipped instead, so after Done the next copy waits
-- for the next day the rule falls on. Returns the copy's action id, or null. Runs as the caller:
-- the app's saves (RLS applies) and the cron job (no user, no RLS). p_today is for checks that
-- need a fixed day; everything else leaves it out.
create function public.recurring_reminder_catch_up(p_id uuid, p_today date default null)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_rule public.recurring_reminders;
  v_today date;
  v_due date;
  v_occ uuid;
  v_row public.reminders;
  v_action uuid;
begin
  select * into v_rule from public.recurring_reminders where id = p_id and deleted_at is null for update;
  if not found then
    return null;
  end if;
  v_today := coalesce(p_today, public.user_today(v_rule.user_id));
  v_due := public.recurring_on_or_before(v_rule.repeats, v_rule.weekdays, v_rule.month, v_rule.month_day, v_today);
  if v_due is null or v_due < greatest(v_rule.start_date, v_rule.saved_on)
     or exists (select 1 from public.recurring_reminder_occurrences o
                where o.user_id = v_rule.user_id and o.recurring_id = p_id and o.occurrence >= v_due) then
    return null;
  end if;

  insert into public.recurring_reminder_occurrences (user_id, recurring_id, occurrence)
  values (v_rule.user_id, p_id, v_due) returning id into v_occ;

  if exists (select 1 from public.recurring_reminder_occurrences o
             join public.reminders r on r.id = o.reminder_id
             where o.user_id = v_rule.user_id and o.recurring_id = p_id and r.done_at is null and r.deleted_at is null) then
    return null;
  end if;

  insert into public.reminders (user_id, noted_date, body, due_date)
  values (v_rule.user_id, v_today, v_rule.body, v_due) returning * into v_row;
  update public.recurring_reminder_occurrences set reminder_id = v_row.id where id = v_occ;
  insert into public.actions (user_id, tool, table_name, row_id, before, after)
  values (v_rule.user_id, 'schedule', 'reminders', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  return v_action;
end;
$$;

-- Every live rule, hourly. One rule failing doesn't stop the rest.
create function public.recurring_reminders_tick()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_n integer := 0;
begin
  for v_id in select id from public.recurring_reminders where deleted_at is null order by created_at loop
    begin
      if public.recurring_reminder_catch_up(v_id) is not null then
        v_n := v_n + 1;
      end if;
    exception when others then
      raise warning 'recurring_reminders_tick: rule %: %', v_id, sqlerrm;
    end;
  end loop;
  return v_n;
end;
$$;

-- ==== Writes (each logs an actions row, so Undo works) =======================================
-- { status: 'saved', row, action_id, action_ids }: action_id is the rule's; action_ids adds the
-- copy made for today, if one was, so one Undo takes both back. The body is saved exactly.
create function public.add_recurring_reminder(p_body text, p_repeats text, p_weekdays smallint[], p_month smallint,
                                              p_month_day smallint, p_start date, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_row public.recurring_reminders;
  v_action uuid;
  v_copy uuid;
begin
  insert into public.recurring_reminders (user_id, body, repeats, weekdays, month, month_day, start_date, saved_on)
  values (v_user, p_body, p_repeats, (select array_agg(distinct d order by d) from unnest(p_weekdays) d), p_month, p_month_day,
          p_start, coalesce(public.user_today(v_user), current_date))
  returning * into v_row;
  insert into public.actions (user_id, tool, table_name, row_id, before, after)
  values (v_user, p_tool, 'recurring_reminders', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  v_copy := public.recurring_reminder_catch_up(v_row.id);
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
    'action_ids', array_remove(array[v_action, v_copy], null));
end;
$$;

-- Everything but the id, as given. Copies already made stay as they are.
create function public.update_recurring_reminder(p_id uuid, p_body text, p_repeats text, p_weekdays smallint[], p_month smallint,
                                                 p_month_day smallint, p_start date, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.recurring_reminders;
  v_row public.recurring_reminders;
  v_action uuid;
  v_copy uuid;
begin
  select * into v_before from public.recurring_reminders where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.recurring_reminders
  set body = p_body, repeats = p_repeats, weekdays = (select array_agg(distinct d order by d) from unnest(p_weekdays) d),
      month = p_month, month_day = p_month_day, start_date = p_start,
      saved_on = coalesce(public.user_today(v_before.user_id), current_date)
  where id = p_id returning * into v_row;
  insert into public.actions (user_id, tool, table_name, row_id, before, after)
  values (v_row.user_id, p_tool, 'recurring_reminders', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  v_copy := public.recurring_reminder_catch_up(p_id);
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
    'action_ids', array_remove(array[v_action, v_copy], null));
end;
$$;

-- Soft delete. An open copy stays on the banner: it's an ordinary reminder by now.
create function public.delete_recurring_reminder(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.recurring_reminders;
  v_row public.recurring_reminders;
  v_action uuid;
begin
  select * into v_before from public.recurring_reminders where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.recurring_reminders set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (user_id, tool, table_name, row_id, before, after)
  values (v_row.user_id, p_tool, 'recurring_reminders', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ==== Reads ==================================================================================
-- The Recurring Reminders screen: each live rule and the day its next copy shows up.
create view public.open_recurring_reminders with (security_invoker = true) as
select r.id, r.created_at, r.body, r.repeats, r.weekdays, r.month, r.month_day, r.start_date,
       public.recurring_on_or_after(r.repeats, r.weekdays, r.month, r.month_day,
         greatest(r.start_date, r.saved_on, t.today,
                  (select max(o.occurrence) + 1 from public.recurring_reminder_occurrences o
                   where o.user_id = r.user_id and o.recurring_id = r.id))) as next_date
from public.recurring_reminders r
cross join lateral (select coalesce(public.user_today(r.user_id), current_date) as today) t
where r.deleted_at is null
order by next_date, r.created_at;

grant select on public.open_recurring_reminders to authenticated;

-- The banner's list, as 20261106200000 has it, plus whether each one is a recurring rule's copy.
create or replace view public.open_reminders with (security_invoker = true) as
select id, created_at, noted_date, body, due_date, surface_date,
       exists (select 1 from public.recurring_reminder_occurrences o where o.reminder_id = reminders.id) as repeats
from public.reminders
where deleted_at is null and done_at is null
  and (surface_date is null or surface_date <= public.owner_today())
order by due_date nulls last, created_at;

-- ==== Undo can reach rules (latest definition: 20261224220000_contacts.sql) =================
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
                              'application_status_stages', 'opportunity_details', 'documents', 'document_versions',
                              'opportunity_documents', 'interview_events', 'interview_event_changes', 'prep_activity_types',
                              'prep_entries', 'contacts', 'contact_opportunities', 'contact_interactions',
                              'recurring_reminders'])
$$;

-- ==== Execute rights =========================================================================
revoke execute on function
  public.recurring_month_day(int, int, int),
  public.recurring_on_or_before(text, smallint[], smallint, smallint, date),
  public.recurring_on_or_after(text, smallint[], smallint, smallint, date),
  public.recurring_reminder_catch_up(uuid, date),
  public.recurring_reminders_tick(),
  public.add_recurring_reminder(text, text, smallint[], smallint, smallint, date, text),
  public.update_recurring_reminder(uuid, text, text, smallint[], smallint, smallint, date, text),
  public.delete_recurring_reminder(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.recurring_month_day(int, int, int),
  public.recurring_on_or_before(text, smallint[], smallint, smallint, date),
  public.recurring_on_or_after(text, smallint[], smallint, smallint, date),
  public.recurring_reminder_catch_up(uuid, date),
  public.add_recurring_reminder(text, text, smallint[], smallint, smallint, date, text),
  public.update_recurring_reminder(uuid, text, text, smallint[], smallint, smallint, date, text),
  public.delete_recurring_reminder(uuid, text)
to authenticated;

-- Hourly, so a copy shows up within the hour the owner's day starts (4am rule).
select cron.schedule('recurring-reminders', '5 * * * *', 'select public.recurring_reminders_tick()');

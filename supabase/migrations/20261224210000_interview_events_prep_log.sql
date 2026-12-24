-- Recruiting 9E: scheduled events and a general preparation log, for any profession. The
-- contract is docs/recruiting/interviews-prep-contract.md.
--
--   interview_events          per-event data beside a callback (one row per callback, made on
--                             the first write that needs it): the start as an instant plus the
--                             IANA zone it was entered in, duration, round, meeting and contact
--                             text, preparation notes, a reminder, a status, and an optional
--                             link to a saved or applied opportunity (contract §4).
--   interview_event_changes   append-only history: scheduled, rescheduled (from → to),
--                             canceled, completed. An Undo of a change soft-deletes its row, so
--                             an undone reschedule leaves no trace and a real one always does.
--   prep_activity_types       the user's own list of preparation activities.
--   prep_entries              one logged preparation activity: date, type (by id), minutes
--                             and/or a quantity, notes and resources verbatim, an optional
--                             opportunity.
--
-- callbacks stays the record of an event: its rows, debriefs, threads, callback_counts, the
-- inbox scan, MCP and chat keep working unchanged. No column is added to it (contract §8: Undo
-- compares rows exactly); the new functions write its existing columns (date, company, kind,
-- application_id) and log each change, as update_callback does.
--
-- Nothing reads or writes leetcode_log, notes, mock_sessions or prep_completions: the
-- specialist trackers keep their own data, and the app reads them alongside the general log.
--
-- Same conventions as the document library: security-invoker writes returning
-- { status: 'saved', row, action_id, action_ids } (action_ids in the order written, action_id
-- the last; undo them newest first) | { status: 'not_found' } (also the cross-user guard) |
-- { status: 'invalid', detail }. Every function takes a trailing p_tool default 'manual'.

-- ==== Tables ================================================================================
create table public.interview_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  callback_id uuid not null references public.callbacks (id),
  -- A to-apply or application id (contract §4), so no foreign key. Read back through
  -- opportunity_id(opportunity_id). Null: the callback's own application_id decides.
  opportunity_id uuid,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'canceled')),
  -- Both or neither: a date-only event keeps its day on callbacks.logical_date alone.
  starts_at timestamptz,
  time_zone text,
  duration_minutes int check (duration_minutes between 1 and 1440),
  round_label text check (round_label ~ '\S' and length(round_label) <= 100),
  meeting_details text check (length(meeting_details) <= 2000),
  contact_details text check (length(contact_details) <= 2000),
  prep_notes text check (length(prep_notes) <= 20000),
  reminder_id uuid references public.reminders (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint time_shape check ((starts_at is null) = (time_zone is null))
);

-- One per callback, removed ones included: a write after an Undo of its insert brings the same
-- row back rather than making a second.
create unique index interview_events_callback on public.interview_events (user_id, callback_id);
create index interview_events_opportunity on public.interview_events (user_id, opportunity_id) where opportunity_id is not null;

create table public.interview_event_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  event_id uuid not null references public.interview_events (id),
  callback_id uuid not null references public.callbacks (id),
  change text not null check (change in ('scheduled', 'rescheduled', 'canceled', 'completed')),
  from_date date,
  from_starts_at timestamptz,
  from_time_zone text,
  to_date date,
  to_starts_at timestamptz,
  to_time_zone text,
  -- The user's words about the change, verbatim.
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index interview_event_changes_event on public.interview_event_changes (event_id, created_at);
create index interview_event_changes_user on public.interview_event_changes (user_id, created_at);

create table public.prep_activity_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  name text not null check (name ~ '\S' and length(name) <= 60),
  position int not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index prep_activity_types_name on public.prep_activity_types (user_id, lower(name)) where deleted_at is null;

create table public.prep_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  logical_date date not null,
  -- By id, so a rename never changes what past entries were.
  activity_type_id uuid not null references public.prep_activity_types (id),
  duration_minutes int check (duration_minutes between 1 and 1440),
  quantity numeric check (quantity > 0 and quantity <= 100000),
  unit text check (unit ~ '\S' and length(unit) <= 30),
  notes text check (length(notes) <= 20000),
  resources text check (length(resources) <= 5000),
  opportunity_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint unit_needs_quantity check (unit is null or quantity is not null)
);

create index prep_entries_user_date on public.prep_entries (user_id, logical_date desc);
create index prep_entries_opportunity on public.prep_entries (user_id, opportunity_id) where opportunity_id is not null;
create index prep_entries_type on public.prep_entries (activity_type_id);

-- ==== Access: own rows only, no DELETE =======================================================
alter table public.interview_events enable row level security;
alter table public.interview_event_changes enable row level security;
alter table public.prep_activity_types enable row level security;
alter table public.prep_entries enable row level security;
revoke all on public.interview_events, public.interview_event_changes, public.prep_activity_types, public.prep_entries
  from anon, authenticated;
grant select, insert, update on public.interview_events, public.interview_event_changes, public.prep_activity_types,
  public.prep_entries to authenticated;
create policy owner_all on public.interview_events for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.interview_event_changes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.prep_activity_types for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.prep_entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ==== Integrity triggers ======================================================================
-- Foreign keys are checked without RLS, so a direct insert could name another user's callback,
-- event, reminder or activity type. These run as the caller, so RLS hides other users' rows
-- and the reference is refused.

create function public.interview_event_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.callbacks c where c.id = new.callback_id and c.user_id = new.user_id) then
      raise exception 'interview_events: callback % not found', new.callback_id using errcode = '23503';
    end if;
    if new.opportunity_id is not null and public.opportunity_id(new.opportunity_id) is null then
      raise exception 'interview_events: opportunity % not found', new.opportunity_id using errcode = '23503';
    end if;
  elsif (new.callback_id, new.created_at, new.user_id) is distinct from (old.callback_id, old.created_at, old.user_id) then
    raise exception 'interview_events %: an event stays with its callback', old.id using errcode = '23514';
  end if;
  if new.reminder_id is not null and new.reminder_id is distinct from (case when tg_op = 'UPDATE' then old.reminder_id end)
     and not exists (select 1 from public.reminders r where r.id = new.reminder_id and r.user_id = new.user_id) then
    raise exception 'interview_events: reminder % not found', new.reminder_id using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger interview_events_guard
before insert or update on public.interview_events
for each row execute function public.interview_event_guard();

-- History is a record: after insert only deleted_at changes (Undo of the change that wrote it).
create function public.interview_event_change_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.interview_events e
                   where e.id = new.event_id and e.callback_id = new.callback_id and e.user_id = new.user_id) then
      raise exception 'interview_event_changes: event % not found', new.event_id using errcode = '23503';
    end if;
    return new;
  end if;
  if (to_jsonb(new) - 'deleted_at') is distinct from (to_jsonb(old) - 'deleted_at') then
    raise exception 'interview_event_changes %: history can''t be rewritten', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger interview_event_changes_guard
before insert or update on public.interview_event_changes
for each row execute function public.interview_event_change_guard();

create function public.prep_entry_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.activity_type_id is distinct from (case when tg_op = 'UPDATE' then old.activity_type_id end)
     and not exists (select 1 from public.prep_activity_types t where t.id = new.activity_type_id and t.user_id = new.user_id) then
    raise exception 'prep_entries: activity type % not found', new.activity_type_id using errcode = '23503';
  end if;
  if tg_op = 'INSERT' and new.opportunity_id is not null and public.opportunity_id(new.opportunity_id) is null then
    raise exception 'prep_entries: opportunity % not found', new.opportunity_id using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and (new.created_at, new.user_id) is distinct from (old.created_at, old.user_id) then
    raise exception 'prep_entries %: created_at and user_id don''t change', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger prep_entries_guard
before insert or update on public.prep_entries
for each row execute function public.prep_entry_guard();

-- ==== Shared pieces ===========================================================================
-- Text the user wrote, verbatim; nothing but whitespace means none.
create function public.verbatim_or_null(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_text ~ '\S' then p_text end
$$;

-- Whether p_tz is an IANA zone name Postgres knows ("America/New_York", "UTC"); POSIX strings
-- like "EST5EDT+3" are not accepted.
create function public.is_time_zone(p_tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_tz is not null and exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz)
$$;

-- The status a callback with no event row reads as: after the caller's today, scheduled; on or
-- before it (or undated), completed. Same rule as eventStatusOf in TypeScript.
create function public.callback_default_status(p_date date)
returns text
language sql
stable
set search_path = ''
as $$
  select case when p_date > coalesce(public.owner_today(), current_date) then 'scheduled' else 'completed' end
$$;

-- Writes the event row of a live callback the caller can see: inserts it (or brings back a
-- removed one) or updates it with p_patch (column → value, as to_jsonb gives them). Logs one
-- action when anything changed; o_action is null when nothing did. o_row is null when there's
-- no such callback.
create function public.put_interview_event(p_callback_id uuid, p_patch jsonb, p_tool text,
                                           out o_row public.interview_events, out o_action uuid)
language plpgsql
set search_path = ''
as $$
declare
  v_cb public.callbacks;
  v_before public.interview_events;
  v_new public.interview_events;
begin
  select * into v_cb from public.callbacks where id = p_callback_id and deleted_at is null for update;
  if not found then
    return;
  end if;

  select * into v_before from public.interview_events where callback_id = p_callback_id for update;
  if not found then
    v_new.id := gen_random_uuid();
    v_new.user_id := v_cb.user_id;
    v_new.callback_id := p_callback_id;
    v_new.status := public.callback_default_status(v_cb.logical_date);
    v_new.created_at := now();
    v_new.updated_at := now();
    v_new := jsonb_populate_record(v_new, p_patch);
    insert into public.interview_events select v_new.* returning * into o_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'interview_events', o_row.id, null, to_jsonb(o_row))
    returning id into o_action;
    return;
  end if;

  v_new := jsonb_populate_record(v_before, p_patch || '{"deleted_at": null}'::jsonb);
  if to_jsonb(v_new) = to_jsonb(v_before) then
    o_row := v_before;
    return;
  end if;
  update public.interview_events
  set opportunity_id = v_new.opportunity_id, status = v_new.status, starts_at = v_new.starts_at,
      time_zone = v_new.time_zone, duration_minutes = v_new.duration_minutes, round_label = v_new.round_label,
      meeting_details = v_new.meeting_details, contact_details = v_new.contact_details, prep_notes = v_new.prep_notes,
      reminder_id = v_new.reminder_id, deleted_at = null, updated_at = now()
  where id = v_before.id
  returning * into o_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'interview_events', o_row.id, to_jsonb(v_before), to_jsonb(o_row))
  returning id into o_action;
end;
$$;

-- One history row, logged.
create function public.add_interview_event_change(p_event public.interview_events, p_change text,
                                                  p_from_date date, p_from_starts_at timestamptz, p_from_time_zone text,
                                                  p_to_date date, p_to_starts_at timestamptz, p_to_time_zone text,
                                                  p_note text, p_tool text,
                                                  out o_row public.interview_event_changes, out o_action uuid)
language plpgsql
set search_path = ''
as $$
begin
  insert into public.interview_event_changes (event_id, callback_id, change, from_date, from_starts_at, from_time_zone,
                                              to_date, to_starts_at, to_time_zone, note)
  values (p_event.id, p_event.callback_id, p_change, p_from_date, p_from_starts_at, p_from_time_zone,
          p_to_date, p_to_starts_at, p_to_time_zone, public.verbatim_or_null(p_note))
  returning * into o_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'interview_event_changes', o_row.id, null, to_jsonb(o_row))
  returning id into o_action;
end;
$$;

-- The checks every time entry shares. Null when fine, else the sentence to show.
create function public.interview_time_problem(p_date date, p_time time, p_time_zone text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_date is null then 'A date is required.'
    when p_time is not null and p_time_zone is null then 'Pick the time zone the time is in.'
    when p_time is not null and not public.is_time_zone(p_time_zone) then 'That time zone isn''t recognized.'
  end
$$;

-- The application behind an opportunity, or null while it's saved (not applied).
create function public.opportunity_application(p_opportunity_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select o.application_id from public.opportunities_v1 o where o.id = p_opportunity_id
$$;

-- ==== Event writes ============================================================================
-- A new event: the callback row and its event row (and the 'scheduled' history row) in one
-- call. p_time null = a date-only event (no instant, no zone). With p_time, the start is that
-- wall-clock time in p_time_zone on p_date, converted here so daylight-saving rules are
-- Postgres's: a time in the spring-forward gap moves forward an hour, an ambiguous fall-back
-- time reads as standard time. p_record_id (an application or to-apply id) links it to that
-- opportunity, the user's choice; without one the callback gets today's application_for() match,
-- as log_callback does. p_company may be blank with p_record_id: the opportunity's organization.
create function public.schedule_interview_event(
  p_company text,
  p_kind text,
  p_date date,
  p_time time default null,
  p_time_zone text default null,
  p_duration_minutes int default null,
  p_round_label text default null,
  p_meeting_details text default null,
  p_contact_details text default null,
  p_prep_notes text default null,
  p_record_id uuid default null,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_put record;
  v_kind text := btrim(coalesce(p_kind, ''), E' \t\r\n');
  v_company text := btrim(coalesce(p_company, ''), E' \t\r\n');
  v_round text := nullif(btrim(coalesce(p_round_label, ''), E' \t\r\n'), '');
  v_problem text := public.interview_time_problem(p_date, p_time, p_time_zone);
  v_opp uuid;
  v_app uuid;
  v_cb public.callbacks;
  v_event public.interview_events;
  v_change public.interview_event_changes;
  v_starts timestamptz;
  v_a1 uuid;
  v_a2 uuid;
  v_a3 uuid;
begin
  if v_kind = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick a type of event.');
  end if;
  if length(v_kind) > 60 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The type is over 60 characters.');
  end if;
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if p_duration_minutes is not null and p_duration_minutes not between 1 and 1440 then
    return jsonb_build_object('status', 'invalid', 'detail', 'A length is between 1 minute and 24 hours.');
  end if;
  if length(v_round) > 100 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The round is over 100 characters.');
  end if;
  if length(p_meeting_details) > 2000 or length(p_contact_details) > 2000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Meeting and contact details are at most 2,000 characters.');
  end if;
  if length(p_prep_notes) > 20000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Preparation notes are at most 20,000 characters.');
  end if;

  if p_record_id is not null then
    v_opp := public.opportunity_id(p_record_id);
    if v_opp is null then
      return jsonb_build_object('status', 'not_found');
    end if;
    v_app := public.opportunity_application(v_opp);
    if v_company = '' then
      select o.organization into v_company from public.opportunities_v1 o where o.id = v_opp;
    end if;
  end if;
  if coalesce(v_company, '') = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'An organization is required.');
  end if;
  if length(v_company) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The organization is over 200 characters.');
  end if;
  if p_time is not null then
    v_starts := (p_date + p_time) at time zone p_time_zone;
  end if;

  insert into public.callbacks (logical_date, company, application_id, kind)
  values (p_date, v_company, case when p_record_id is null then public.application_for(v_company) else v_app end, v_kind)
  returning * into v_cb;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'callbacks', v_cb.id, null, to_jsonb(v_cb))
  returning id into v_a1;

  select * into v_put from public.put_interview_event(v_cb.id, jsonb_build_object(
    'status', 'scheduled', 'opportunity_id', v_opp, 'starts_at', v_starts,
    'time_zone', case when p_time is not null then p_time_zone end, 'duration_minutes', p_duration_minutes,
    'round_label', v_round, 'meeting_details', public.verbatim_or_null(p_meeting_details),
    'contact_details', public.verbatim_or_null(p_contact_details), 'prep_notes', public.verbatim_or_null(p_prep_notes)
  ), p_tool);
  v_event := v_put.o_row;
  v_a2 := v_put.o_action;

  select * into v_put from public.add_interview_event_change(v_event, 'scheduled', null, null, null, p_date, v_event.starts_at, v_event.time_zone,
                                         null, p_tool);
  v_change := v_put.o_row;
  v_a3 := v_put.o_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_event), 'callback', to_jsonb(v_cb), 'change', to_jsonb(v_change),
                            'action_id', v_a3, 'action_ids', jsonb_build_array(v_a1, v_a2, v_a3));
end;
$$;

-- The event's details, all given (a blank or null field clears it). Time, status and link
-- have their own functions. Works on any live callback: the first call makes its event row.
create function public.update_interview_event(
  p_callback_id uuid,
  p_duration_minutes int,
  p_round_label text,
  p_meeting_details text,
  p_contact_details text,
  p_prep_notes text,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_put record;
  v_round text := nullif(btrim(coalesce(p_round_label, ''), E' \t\r\n'), '');
  v_event public.interview_events;
  v_action uuid;
begin
  if p_duration_minutes is not null and p_duration_minutes not between 1 and 1440 then
    return jsonb_build_object('status', 'invalid', 'detail', 'A length is between 1 minute and 24 hours.');
  end if;
  if length(v_round) > 100 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The round is over 100 characters.');
  end if;
  if length(p_meeting_details) > 2000 or length(p_contact_details) > 2000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Meeting and contact details are at most 2,000 characters.');
  end if;
  if length(p_prep_notes) > 20000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Preparation notes are at most 20,000 characters.');
  end if;

  select * into v_put from public.put_interview_event(p_callback_id, jsonb_build_object(
    'duration_minutes', p_duration_minutes, 'round_label', v_round,
    'meeting_details', public.verbatim_or_null(p_meeting_details),
    'contact_details', public.verbatim_or_null(p_contact_details), 'prep_notes', public.verbatim_or_null(p_prep_notes)
  ), p_tool);
  v_event := v_put.o_row;
  v_action := v_put.o_action;
  if v_event.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_event), 'action_id', v_action,
                            'action_ids', case when v_action is null then '[]'::jsonb else jsonb_build_array(v_action) end);
end;
$$;

-- A new time for an event that's scheduled, or canceled and now rebooked (it becomes scheduled
-- again). A completed event isn't moved: what happened stays as it happened. Writes, in order:
-- the callback's date (when the day changes, so every reader of callbacks sees the new day),
-- the event, a 'rescheduled' history row (from → to, with p_note verbatim), and the linked
-- reminder's day when it's still open. Same time and already scheduled: saved, no action.
create function public.reschedule_interview_event(
  p_callback_id uuid,
  p_date date,
  p_time time default null,
  p_time_zone text default null,
  p_note text default null,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_put record;
  v_problem text := public.interview_time_problem(p_date, p_time, p_time_zone);
  v_cb public.callbacks;
  v_cb_after public.callbacks;
  v_old public.interview_events;
  v_event public.interview_events;
  v_change public.interview_event_changes;
  v_reminder public.reminders;
  v_reminder_after public.reminders;
  v_status text;
  v_starts timestamptz;
  v_zone text;
  v_ids jsonb := '[]'::jsonb;
  v_action uuid;
begin
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if length(p_note) > 2000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The note is over 2,000 characters.');
  end if;
  select * into v_cb from public.callbacks where id = p_callback_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into v_old from public.interview_events where callback_id = p_callback_id and deleted_at is null;
  v_status := coalesce(v_old.status, public.callback_default_status(v_cb.logical_date));
  if v_status = 'completed' then
    return jsonb_build_object('status', 'invalid', 'detail', 'It''s marked as held, so it can''t be moved.');
  end if;
  if p_time is not null then
    v_starts := (p_date + p_time) at time zone p_time_zone;
    v_zone := p_time_zone;
  end if;
  if v_status = 'scheduled' and v_cb.logical_date is not distinct from p_date
     and v_old.starts_at is not distinct from v_starts and v_old.time_zone is not distinct from v_zone then
    return jsonb_build_object('status', 'saved', 'row', case when v_old.id is null then null else to_jsonb(v_old) end,
                              'action_id', null, 'action_ids', '[]'::jsonb);
  end if;

  if v_cb.logical_date is distinct from p_date then
    update public.callbacks set logical_date = p_date where id = p_callback_id returning * into v_cb_after;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'callbacks', p_callback_id, to_jsonb(v_cb), to_jsonb(v_cb_after))
    returning id into v_action;
    v_ids := v_ids || to_jsonb(v_action);
  end if;

  select * into v_put from public.put_interview_event(p_callback_id, jsonb_build_object('status', 'scheduled', 'starts_at', v_starts, 'time_zone', v_zone),
                                  p_tool);
  v_event := v_put.o_row;
  v_action := v_put.o_action;
  if v_action is not null then
    v_ids := v_ids || to_jsonb(v_action);
  end if;

  select * into v_put from public.add_interview_event_change(v_event, 'rescheduled', v_cb.logical_date, v_old.starts_at, v_old.time_zone,
                                         p_date, v_starts, v_zone, p_note, p_tool);
  v_change := v_put.o_row;
  v_action := v_put.o_action;
  v_ids := v_ids || to_jsonb(v_action);

  if v_event.reminder_id is not null then
    select * into v_reminder from public.reminders
    where id = v_event.reminder_id and deleted_at is null and done_at is null for update;
    if found and v_reminder.due_date is distinct from p_date then
      update public.reminders set due_date = p_date where id = v_reminder.id returning * into v_reminder_after;
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'reminders', v_reminder.id, to_jsonb(v_reminder), to_jsonb(v_reminder_after))
      returning id into v_action;
      v_ids := v_ids || to_jsonb(v_action);
    end if;
  end if;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_event), 'change', to_jsonb(v_change),
                            'action_id', v_ids->>(jsonb_array_length(v_ids) - 1), 'action_ids', v_ids);
end;
$$;

-- Cancel (from scheduled) or mark held (p_status 'completed', from scheduled). The event, a
-- history row with p_note verbatim, and for a cancellation the linked reminder, if still open,
-- removed (soft). Already in that status: saved, no action. Completed ↔ canceled is refused:
-- an event that happened is never turned into one that didn't, or the reverse.
create function public.set_interview_event_status(
  p_callback_id uuid,
  p_status text,
  p_note text default null,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_put record;
  v_cb public.callbacks;
  v_old public.interview_events;
  v_event public.interview_events;
  v_change public.interview_event_changes;
  v_reminder public.reminders;
  v_reminder_after public.reminders;
  v_status text;
  v_ids jsonb := '[]'::jsonb;
  v_action uuid;
begin
  if p_status is null or p_status not in ('completed', 'canceled') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Bad status.');
  end if;
  if length(p_note) > 2000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The note is over 2,000 characters.');
  end if;
  select * into v_cb from public.callbacks where id = p_callback_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into v_old from public.interview_events where callback_id = p_callback_id and deleted_at is null;
  v_status := coalesce(v_old.status, public.callback_default_status(v_cb.logical_date));
  if v_status = p_status and v_old.id is not null then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_old), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  if v_status = 'completed' and p_status = 'canceled' then
    return jsonb_build_object('status', 'invalid', 'detail', 'It''s marked as held, so it can''t be canceled.');
  end if;
  if v_status = 'canceled' and p_status = 'completed' then
    return jsonb_build_object('status', 'invalid', 'detail', 'It was canceled. Reschedule it to set a new time.');
  end if;

  select * into v_put from public.put_interview_event(p_callback_id, jsonb_build_object('status', p_status), p_tool);
  v_event := v_put.o_row;
  v_action := v_put.o_action;
  if v_action is not null then
    v_ids := v_ids || to_jsonb(v_action);
  end if;

  select * into v_put from public.add_interview_event_change(v_event, p_status, v_cb.logical_date, v_event.starts_at, v_event.time_zone,
                                         null, null, null, p_note, p_tool);
  v_change := v_put.o_row;
  v_action := v_put.o_action;
  v_ids := v_ids || to_jsonb(v_action);

  if p_status = 'canceled' and v_event.reminder_id is not null then
    select * into v_reminder from public.reminders
    where id = v_event.reminder_id and deleted_at is null and done_at is null for update;
    if found then
      update public.reminders set deleted_at = now() where id = v_reminder.id returning * into v_reminder_after;
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'reminders', v_reminder.id, to_jsonb(v_reminder), to_jsonb(v_reminder_after))
      returning id into v_action;
      v_ids := v_ids || to_jsonb(v_action);
    end if;
  end if;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_event), 'change', to_jsonb(v_change),
                            'action_id', v_ids->>(jsonb_array_length(v_ids) - 1), 'action_ids', v_ids);
end;
$$;

-- Links the event to the opportunity of an application or to-apply id (the user's choice), or
-- unlinks it (p_record_id null). callbacks.application_id follows, so the screens and tools that
-- read only callbacks agree: the opportunity's application, or null while it's saved or when
-- unlinked. Writes the event, then the callback when its application_id changes.
create function public.link_interview_event(p_callback_id uuid, p_record_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_put record;
  v_cb public.callbacks;
  v_cb_after public.callbacks;
  v_opp uuid;
  v_app uuid;
  v_event public.interview_events;
  v_ids jsonb := '[]'::jsonb;
  v_action uuid;
begin
  select * into v_cb from public.callbacks where id = p_callback_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_record_id is not null then
    v_opp := public.opportunity_id(p_record_id);
    if v_opp is null then
      return jsonb_build_object('status', 'not_found');
    end if;
    v_app := public.opportunity_application(v_opp);
  end if;

  select * into v_put from public.put_interview_event(p_callback_id, jsonb_build_object('opportunity_id', v_opp), p_tool);
  v_event := v_put.o_row;
  v_action := v_put.o_action;
  if v_action is not null then
    v_ids := v_ids || to_jsonb(v_action);
  end if;

  if v_cb.application_id is distinct from v_app then
    update public.callbacks set application_id = v_app where id = p_callback_id returning * into v_cb_after;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'callbacks', p_callback_id, to_jsonb(v_cb), to_jsonb(v_cb_after))
    returning id into v_action;
    v_ids := v_ids || to_jsonb(v_action);
  end if;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_event), 'callback', to_jsonb(coalesce(v_cb_after, v_cb)),
                            'action_id', v_ids->>(jsonb_array_length(v_ids) - 1), 'action_ids', v_ids);
end;
$$;

-- A reminder due on the event's day (the callback's logical_date). Reminders are date-only, so
-- due_date is that day and nothing more; surface_date stays null because long-term reminders
-- are owner-only (20261216160000), and timed delivery is 9F's. p_body sets it (a new reminder,
-- or the open one's text and day); null removes the linked one (soft) and clears the link.
-- p_body is stored verbatim.
create function public.set_interview_event_reminder(p_callback_id uuid, p_body text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_put record;
  v_cb public.callbacks;
  v_old public.interview_events;
  v_event public.interview_events;
  v_reminder public.reminders;
  v_reminder_after public.reminders;
  v_ids jsonb := '[]'::jsonb;
  v_action uuid;
begin
  if p_body is not null and p_body !~ '\S' then
    return jsonb_build_object('status', 'invalid', 'detail', 'The reminder needs some text.');
  end if;
  select * into v_cb from public.callbacks where id = p_callback_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into v_old from public.interview_events where callback_id = p_callback_id and deleted_at is null;
  if v_old.reminder_id is not null then
    select * into v_reminder from public.reminders where id = v_old.reminder_id and deleted_at is null and done_at is null for update;
  end if;

  if p_body is null then
    if v_reminder.id is not null then
      update public.reminders set deleted_at = now() where id = v_reminder.id returning * into v_reminder_after;
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'reminders', v_reminder.id, to_jsonb(v_reminder), to_jsonb(v_reminder_after))
      returning id into v_action;
      v_ids := v_ids || to_jsonb(v_action);
    end if;
    if v_old.reminder_id is not null then
      select * into v_put from public.put_interview_event(p_callback_id, '{"reminder_id": null}'::jsonb, p_tool);
      v_event := v_put.o_row;
      v_action := v_put.o_action;
      v_ids := v_ids || to_jsonb(v_action);
    end if;
    return jsonb_build_object('status', 'saved', 'row', case when coalesce(v_event.id, v_old.id) is null then null
                                                             else to_jsonb(coalesce(v_event, v_old)) end,
                              'reminder', null,
                              'action_id', v_ids->>(jsonb_array_length(v_ids) - 1), 'action_ids', v_ids);
  end if;

  if v_cb.logical_date is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Give it a date first.');
  end if;

  if v_reminder.id is not null then
    if v_reminder.body is distinct from p_body or v_reminder.due_date is distinct from v_cb.logical_date then
      update public.reminders set body = p_body, due_date = v_cb.logical_date
      where id = v_reminder.id returning * into v_reminder_after;
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'reminders', v_reminder.id, to_jsonb(v_reminder), to_jsonb(v_reminder_after))
      returning id into v_action;
      v_ids := v_ids || to_jsonb(v_action);
    end if;
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_old), 'reminder', to_jsonb(coalesce(v_reminder_after, v_reminder)),
                              'action_id', v_ids->>(jsonb_array_length(v_ids) - 1), 'action_ids', v_ids);
  end if;

  insert into public.reminders (noted_date, body, due_date)
  values (coalesce(public.owner_today(), current_date), p_body, v_cb.logical_date)
  returning * into v_reminder_after;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'reminders', v_reminder_after.id, null, to_jsonb(v_reminder_after))
  returning id into v_action;
  v_ids := v_ids || to_jsonb(v_action);

  select * into v_put from public.put_interview_event(p_callback_id, jsonb_build_object('reminder_id', v_reminder_after.id), p_tool);
  v_event := v_put.o_row;
  v_action := v_put.o_action;
  v_ids := v_ids || to_jsonb(v_action);

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_event), 'reminder', to_jsonb(v_reminder_after),
                            'action_id', v_ids->>(jsonb_array_length(v_ids) - 1), 'action_ids', v_ids);
end;
$$;

-- ==== Event reads =============================================================================
-- Every live callback with the opportunity it belongs to: the event's own link when it has one
-- that still resolves, else its callback's application_id (old rows, and the inbox/chat/MCP
-- writes), each read through opportunity_id() so merges resolve. Null: not linked.
create function public.interview_event_opportunities()
returns table (callback_id uuid, opportunity_id uuid)
language sql
stable
set search_path = ''
as $$
  select c.id,
         coalesce(case when e.opportunity_id is not null then public.opportunity_id(e.opportunity_id) end,
                  case when c.application_id is not null then public.opportunity_id(c.application_id) end)
  from public.callbacks c
  left join public.interview_events e on e.callback_id = c.id and e.deleted_at is null
  where c.deleted_at is null
$$;

-- ==== Preparation writes ======================================================================
-- A new activity type at the end of the list. The same name (any case) as a live one:
-- { status: 'conflict', existing }.
create function public.add_prep_activity_type(p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''), E' \t\r\n');
  v_existing public.prep_activity_types;
  v_row public.prep_activity_types;
  v_action uuid;
begin
  if v_name = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'A name is required.');
  end if;
  if length(v_name) > 60 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The name is over 60 characters.');
  end if;
  select * into v_existing from public.prep_activity_types where lower(name) = lower(v_name) and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;
  insert into public.prep_activity_types (name, position)
  values (v_name, coalesce((select max(position) from public.prep_activity_types where deleted_at is null), 0) + 1)
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'prep_activity_types', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Rename. Entries keep pointing at the type, so they read the new name. Unchanged: no action.
create function public.rename_prep_activity_type(p_id uuid, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''), E' \t\r\n');
  v_before public.prep_activity_types;
  v_existing public.prep_activity_types;
  v_row public.prep_activity_types;
  v_action uuid;
begin
  select * into v_before from public.prep_activity_types where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_name = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'A name is required.');
  end if;
  if length(v_name) > 60 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The name is over 60 characters.');
  end if;
  if v_name = v_before.name then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  select * into v_existing from public.prep_activity_types
  where lower(name) = lower(v_name) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;
  update public.prep_activity_types set name = v_name, updated_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'prep_activity_types', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Archive (hidden from the picker; its entries stay and still read its name) or unarchive.
create function public.archive_prep_activity_type(p_id uuid, p_archived boolean default true, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.prep_activity_types;
  v_row public.prep_activity_types;
  v_action uuid;
begin
  select * into v_before from public.prep_activity_types where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (v_before.archived_at is not null) = coalesce(p_archived, true) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;
  update public.prep_activity_types
  set archived_at = case when coalesce(p_archived, true) then now() end, updated_at = now()
  where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'prep_activity_types', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- The whole list in a new order: p_ids is every live type (archived included), each once.
-- Positions become 1..n; each row that moved is logged, so one Undo puts the order back.
create function public.reorder_prep_activity_types(p_ids uuid[], p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.prep_activity_types;
  v_row public.prep_activity_types;
  v_ids jsonb := '[]'::jsonb;
  v_action uuid;
  v_i int;
begin
  perform 1 from public.prep_activity_types where deleted_at is null for update;
  if p_ids is null or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x)
     or (select array_agg(id order by id) from public.prep_activity_types where deleted_at is null)
        is distinct from (select array_agg(x order by x) from unnest(p_ids) x) then
    return jsonb_build_object('status', 'invalid', 'detail', 'The list changed. Reload and try again.');
  end if;
  for v_i in 1 .. cardinality(p_ids) loop
    select * into v_before from public.prep_activity_types where id = p_ids[v_i];
    if v_before.position <> v_i then
      update public.prep_activity_types set position = v_i, updated_at = now() where id = v_before.id returning * into v_row;
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'prep_activity_types', v_row.id, to_jsonb(v_before), to_jsonb(v_row))
      returning id into v_action;
      v_ids := v_ids || to_jsonb(v_action);
    end if;
  end loop;
  return jsonb_build_object('status', 'saved', 'row', null,
                            'action_id', case when jsonb_array_length(v_ids) > 0 then v_ids->>(jsonb_array_length(v_ids) - 1) end,
                            'action_ids', v_ids);
end;
$$;

-- The checks log and update share. Null when fine, else the sentence to show.
create function public.prep_entry_problem(p_date date, p_duration_minutes int, p_quantity numeric, p_unit text,
                                          p_notes text, p_resources text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_date is null then 'A date is required.'
    when p_duration_minutes is not null and p_duration_minutes not between 1 and 1440 then 'Minutes are between 1 and 1,440.'
    when p_quantity is not null and (p_quantity <= 0 or p_quantity > 100000) then 'An amount is more than 0 and at most 100,000.'
    when btrim(coalesce(p_unit, '')) <> '' and p_quantity is null then 'A unit needs an amount.'
    when length(btrim(coalesce(p_unit, ''))) > 30 then 'The unit is over 30 characters.'
    when length(p_notes) > 20000 then 'Notes are at most 20,000 characters.'
    when length(p_resources) > 5000 then 'Resources are at most 5,000 characters.'
  end
$$;

-- One preparation entry. The type is p_activity_type_id (a live one of the caller's, archived
-- is fine) or p_activity_name: a live type with that name (any case), unarchived if it was
-- archived, else a new one at the end of the list (how a suggested type becomes the user's own
-- on first use). p_record_id links it to that opportunity. Notes and resources verbatim.
create function public.log_prep_entry(
  p_date date,
  p_activity_type_id uuid default null,
  p_activity_name text default null,
  p_duration_minutes int default null,
  p_quantity numeric default null,
  p_unit text default null,
  p_notes text default null,
  p_resources text default null,
  p_record_id uuid default null,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_problem text := public.prep_entry_problem(p_date, p_duration_minutes, p_quantity, p_unit, p_notes, p_resources);
  v_type public.prep_activity_types;
  v_type_after public.prep_activity_types;
  v_out jsonb;
  v_opp uuid;
  v_row public.prep_entries;
  v_ids jsonb := '[]'::jsonb;
  v_action uuid;
begin
  if (p_activity_type_id is null) = (p_activity_name is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick an activity.');
  end if;
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if p_record_id is not null then
    v_opp := public.opportunity_id(p_record_id);
    if v_opp is null then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  if p_activity_type_id is not null then
    select * into v_type from public.prep_activity_types where id = p_activity_type_id and deleted_at is null;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  else
    select * into v_type from public.prep_activity_types
    where lower(name) = lower(btrim(p_activity_name, E' \t\r\n')) and deleted_at is null for update;
    if found and v_type.archived_at is not null then
      update public.prep_activity_types set archived_at = null, updated_at = now() where id = v_type.id returning * into v_type_after;
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'prep_activity_types', v_type.id, to_jsonb(v_type), to_jsonb(v_type_after))
      returning id into v_action;
      v_ids := v_ids || to_jsonb(v_action);
      v_type := v_type_after;
    elsif not found then
      v_out := public.add_prep_activity_type(p_activity_name, p_tool);
      if v_out->>'status' <> 'saved' then
        return v_out;
      end if;
      v_type := jsonb_populate_record(null::public.prep_activity_types, v_out->'row');
      v_ids := v_ids || (v_out->'action_ids');
    end if;
  end if;

  insert into public.prep_entries (logical_date, activity_type_id, duration_minutes, quantity, unit, notes, resources, opportunity_id)
  values (p_date, v_type.id, p_duration_minutes, p_quantity, nullif(btrim(coalesce(p_unit, '')), ''),
          public.verbatim_or_null(p_notes), public.verbatim_or_null(p_resources), v_opp)
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'prep_entries', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;
  v_ids := v_ids || to_jsonb(v_action);

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'activity_type', to_jsonb(v_type),
                            'action_id', v_action, 'action_ids', v_ids);
end;
$$;

-- Every field of an entry, all given (null clears). p_record_id: the opportunity to link, null
-- for none; an existing link that no longer resolves is kept when p_keep_link is true (the
-- screen passes it when the user didn't touch the link). Unchanged: no action.
create function public.update_prep_entry(
  p_id uuid,
  p_date date,
  p_activity_type_id uuid,
  p_duration_minutes int,
  p_quantity numeric,
  p_unit text,
  p_notes text,
  p_resources text,
  p_record_id uuid,
  p_keep_link boolean default false,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_problem text := public.prep_entry_problem(p_date, p_duration_minutes, p_quantity, p_unit, p_notes, p_resources);
  v_before public.prep_entries;
  v_row public.prep_entries;
  v_opp uuid;
  v_action uuid;
begin
  select * into v_before from public.prep_entries where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if not exists (select 1 from public.prep_activity_types where id = p_activity_type_id and deleted_at is null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if coalesce(p_keep_link, false) then
    v_opp := v_before.opportunity_id;
  elsif p_record_id is not null then
    v_opp := public.opportunity_id(p_record_id);
    if v_opp is null then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  if (v_before.logical_date, v_before.activity_type_id, v_before.duration_minutes, v_before.quantity, v_before.unit,
      v_before.notes, v_before.resources, v_before.opportunity_id)
     is not distinct from
     (p_date, p_activity_type_id, p_duration_minutes, p_quantity, nullif(btrim(coalesce(p_unit, '')), ''),
      public.verbatim_or_null(p_notes), public.verbatim_or_null(p_resources), v_opp) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null, 'action_ids', '[]'::jsonb);
  end if;

  update public.prep_entries
  set logical_date = p_date, activity_type_id = p_activity_type_id, duration_minutes = p_duration_minutes,
      quantity = p_quantity, unit = nullif(btrim(coalesce(p_unit, '')), ''), notes = public.verbatim_or_null(p_notes),
      resources = public.verbatim_or_null(p_resources), opportunity_id = v_opp, updated_at = now()
  where id = p_id
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'prep_entries', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- Soft delete.
create function public.remove_prep_entry(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.prep_entries;
  v_row public.prep_entries;
  v_action uuid;
begin
  select * into v_before from public.prep_entries where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.prep_entries set deleted_at = now(), updated_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'prep_entries', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
end;
$$;

-- ==== Undo ====================================================================================
-- Copied from 20261223170000_document_library.sql, plus interview_events,
-- interview_event_changes, prep_activity_types and prep_entries.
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
                              'prep_entries'])
$$;

-- ==== Execute rights ==========================================================================
revoke execute on function
  public.interview_event_guard(),
  public.interview_event_change_guard(),
  public.prep_entry_guard(),
  public.verbatim_or_null(text),
  public.is_time_zone(text),
  public.callback_default_status(date),
  public.put_interview_event(uuid, jsonb, text),
  public.add_interview_event_change(public.interview_events, text, date, timestamptz, text, date, timestamptz, text, text, text),
  public.interview_time_problem(date, time, text),
  public.opportunity_application(uuid),
  public.prep_entry_problem(date, int, numeric, text, text, text),
  public.schedule_interview_event(text, text, date, time, text, int, text, text, text, text, uuid, text),
  public.update_interview_event(uuid, int, text, text, text, text, text),
  public.reschedule_interview_event(uuid, date, time, text, text, text),
  public.set_interview_event_status(uuid, text, text, text),
  public.link_interview_event(uuid, uuid, text),
  public.set_interview_event_reminder(uuid, text, text),
  public.interview_event_opportunities(),
  public.add_prep_activity_type(text, text),
  public.rename_prep_activity_type(uuid, text, text),
  public.archive_prep_activity_type(uuid, boolean, text),
  public.reorder_prep_activity_types(uuid[], text),
  public.log_prep_entry(date, uuid, text, int, numeric, text, text, text, uuid, text),
  public.update_prep_entry(uuid, date, uuid, int, numeric, text, text, text, uuid, boolean, text),
  public.remove_prep_entry(uuid, text)
from public, anon;

-- The helpers run inside the writes (security invoker, so as the caller): the caller needs
-- execute on them too, but none is exposed as an API of its own.
grant execute on function
  public.verbatim_or_null(text),
  public.is_time_zone(text),
  public.callback_default_status(date),
  public.put_interview_event(uuid, jsonb, text),
  public.add_interview_event_change(public.interview_events, text, date, timestamptz, text, date, timestamptz, text, text, text),
  public.interview_time_problem(date, time, text),
  public.opportunity_application(uuid),
  public.prep_entry_problem(date, int, numeric, text, text, text),
  public.schedule_interview_event(text, text, date, time, text, int, text, text, text, text, uuid, text),
  public.update_interview_event(uuid, int, text, text, text, text, text),
  public.reschedule_interview_event(uuid, date, time, text, text, text),
  public.set_interview_event_status(uuid, text, text, text),
  public.link_interview_event(uuid, uuid, text),
  public.set_interview_event_reminder(uuid, text, text),
  public.interview_event_opportunities(),
  public.add_prep_activity_type(text, text),
  public.rename_prep_activity_type(uuid, text, text),
  public.archive_prep_activity_type(uuid, boolean, text),
  public.reorder_prep_activity_types(uuid[], text),
  public.log_prep_entry(date, uuid, text, int, numeric, text, text, text, uuid, text),
  public.update_prep_entry(uuid, date, uuid, int, numeric, text, text, text, uuid, boolean, text),
  public.remove_prep_entry(uuid, text)
to authenticated;

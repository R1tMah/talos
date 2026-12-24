-- Interview events and the preparation log (20261224210000_interview_events_prep_log): an
-- event scheduled with its time zone, rescheduled with history and its reminder, canceled, each
-- undone; an event on a saved opportunity keeping its id through applying; prep entries with a
-- renamed and an archived activity type; another user denied all of it.
--
-- PASSES ONLY ONCE THE OWNER APPLIES THE MIGRATION. Until then this file fails (there is no
-- interview_events table). Before then, scripts/check-interviews-prep.mjs checks the same on a
-- local copy, including callbacks made before the migration and account deletion.
--
-- Works as two logins created inside the transaction, so it reads only their own rows and never
-- the owner's.

select pg_temp.put('a', gen_random_uuid()::text);
select pg_temp.put('b', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role) values
  (pg_temp.get('a')::uuid, 'events-a@example.invalid', 'authenticated', 'authenticated'),
  (pg_temp.get('b')::uuid, 'events-b@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);

-- Reverts every action of one write's result, newest first.
create function pg_temp.undo_all(p_out text) returns text
language sql as $$
  select public.undo_actions(
    array(select x from jsonb_array_elements_text(p_out::jsonb->'action_ids') with ordinality t(x, n) order by n desc)::uuid[],
    (p_out::jsonb->>'action_id')::uuid)->>'status'
$$;

-- ---- Schedule --------------------------------------------------------------------------------
select pg_temp.put('saved', public.add_application_reminder('ZZ Globex', 'Teacher', '2026-12-01')->'row'->>'id');
select pg_temp.put('s', public.schedule_interview_event('ZZ Acme', 'Interview', '2027-03-15', '10:00', 'America/New_York', 45,
                                                        'Round 1', 'Room 4', 'Sam', 'Read the posting.')::text);
select pg_temp.put('cb', pg_temp.get('s')::jsonb->'callback'->>'id');
select pg_temp.ok('schedule writes the callback, the event and its history in one call',
  pg_temp.get('s')::jsonb->>'status' = 'saved' and jsonb_array_length(pg_temp.get('s')::jsonb->'action_ids') = 3
  and (select logical_date = '2027-03-15' and kind = 'Interview' from public.callbacks where id::text = pg_temp.get('cb'))
  and (select count(*) = 1 from public.interview_event_changes where callback_id::text = pg_temp.get('cb') and change = 'scheduled'),
  pg_temp.get('s'));
select pg_temp.ok('10:00 in New York after the DST change is 14:00 UTC',
  (select starts_at = '2027-03-15 14:00:00+00' and time_zone = 'America/New_York' from public.interview_events where callback_id::text = pg_temp.get('cb')));
select pg_temp.ok('a time without a zone, or an unknown zone, is refused',
  public.schedule_interview_event('ZZ X', 'Interview', '2027-03-15', '10:00')->>'status' = 'invalid'
  and public.schedule_interview_event('ZZ X', 'Interview', '2027-03-15', '10:00', 'Mars/Olympus')->>'status' = 'invalid');

-- ---- Reminder, reschedule, cancel ------------------------------------------------------------
select pg_temp.put('rem', public.set_interview_event_reminder(pg_temp.get('cb')::uuid, 'Interview: ZZ Acme')->'reminder'->>'id');
select pg_temp.ok('the reminder is due on the event''s day and isn''t long-term',
  (select due_date = '2027-03-15' and surface_date is null from public.reminders where id::text = pg_temp.get('rem')));
select pg_temp.put('r', public.reschedule_interview_event(pg_temp.get('cb')::uuid, '2027-03-17', '09:30', 'Europe/London', 'Moved by them.')::text);
select pg_temp.ok('reschedule moves the callback day, the event and the reminder, and records from → to',
  (select logical_date = '2027-03-17' from public.callbacks where id::text = pg_temp.get('cb'))
  and (select starts_at = '2027-03-17 09:30:00+00' from public.interview_events where callback_id::text = pg_temp.get('cb'))
  and (select due_date = '2027-03-17' from public.reminders where id::text = pg_temp.get('rem'))
  and (select from_date = '2027-03-15' and to_date = '2027-03-17' and note = 'Moved by them.'
       from public.interview_event_changes where callback_id::text = pg_temp.get('cb') and change = 'rescheduled'),
  pg_temp.get('r'));
select pg_temp.ok('Undo of the reschedule reverts every step', pg_temp.undo_all(pg_temp.get('r')) = 'done');
select pg_temp.ok('after Undo: the old time and day, and no reschedule in history',
  (select logical_date = '2027-03-15' from public.callbacks where id::text = pg_temp.get('cb'))
  and (select starts_at = '2027-03-15 14:00:00+00' from public.interview_events where callback_id::text = pg_temp.get('cb'))
  and not exists (select 1 from public.interview_event_changes where callback_id::text = pg_temp.get('cb') and change = 'rescheduled' and deleted_at is null));
select pg_temp.put('c', public.set_interview_event_status(pg_temp.get('cb')::uuid, 'canceled', 'Filled.')::text);
select pg_temp.ok('cancel keeps the callback, records the cancellation and removes the open reminder',
  (select status = 'canceled' from public.interview_events where callback_id::text = pg_temp.get('cb'))
  and (select deleted_at is null from public.callbacks where id::text = pg_temp.get('cb'))
  and (select deleted_at is not null from public.reminders where id::text = pg_temp.get('rem')),
  pg_temp.get('c'));
select pg_temp.ok('a canceled event can''t be marked held',
  public.set_interview_event_status(pg_temp.get('cb')::uuid, 'completed')->>'status' = 'invalid');
select pg_temp.ok('Undo of the cancel', pg_temp.undo_all(pg_temp.get('c')) = 'done');
select pg_temp.ok('after Undo: scheduled, the reminder back',
  (select status = 'scheduled' from public.interview_events where callback_id::text = pg_temp.get('cb'))
  and (select deleted_at is null from public.reminders where id::text = pg_temp.get('rem')));
select pg_temp.ok('history can''t be rewritten',
  pg_temp.err(format('update public.interview_event_changes set note = %L where callback_id = %L', 'x', pg_temp.get('cb'))) = '23514');

-- ---- Opportunities ---------------------------------------------------------------------------
select pg_temp.put('e2', public.schedule_interview_event('', 'Recruiter screen', '2027-03-16', p_record_id => pg_temp.get('saved')::uuid)::text);
select pg_temp.put('cb2', pg_temp.get('e2')::jsonb->'callback'->>'id');
select pg_temp.ok('an event on a saved opportunity takes its organization and id',
  (select company = 'ZZ Globex' and application_id is null from public.callbacks where id::text = pg_temp.get('cb2'))
  and (select opportunity_id::text = pg_temp.get('saved') from public.interview_event_opportunities() where callback_id::text = pg_temp.get('cb2')));
select pg_temp.put('app', public.apply_application_reminder(pg_temp.get('saved')::uuid, '2026-12-11')->'row'->>'id');
select pg_temp.ok('after applying, the event keeps the same opportunity id',
  (select opportunity_id::text = pg_temp.get('saved') from public.interview_event_opportunities() where callback_id::text = pg_temp.get('cb2')));
select pg_temp.ok('link to the application',
  public.link_interview_event(pg_temp.get('cb')::uuid, pg_temp.get('app')::uuid)->>'status' = 'saved');
select pg_temp.ok('callbacks.application_id follows the link',
  (select application_id::text = pg_temp.get('app') from public.callbacks where id::text = pg_temp.get('cb')));
select pg_temp.ok('unlink', public.link_interview_event(pg_temp.get('cb')::uuid, null)->>'status' = 'saved');
select pg_temp.ok('after unlink: no application, no opportunity',
  (select application_id is null from public.callbacks where id::text = pg_temp.get('cb'))
  and (select opportunity_id is null from public.interview_event_opportunities() where callback_id::text = pg_temp.get('cb')));

-- ---- Preparation -----------------------------------------------------------------------------
select pg_temp.put('p', public.log_prep_entry('2026-12-20', p_activity_name => 'ZZ Interview practice', p_duration_minutes => 30,
                                              p_notes => E'  verbatim\n')::text);
select pg_temp.put('type', pg_temp.get('p')::jsonb->'activity_type'->>'id');
select pg_temp.ok('logging with a new activity name makes the type in the same call, notes verbatim',
  jsonb_array_length(pg_temp.get('p')::jsonb->'action_ids') = 2 and pg_temp.get('p')::jsonb->'row'->>'notes' = E'  verbatim\n');
select pg_temp.ok('rename', public.rename_prep_activity_type(pg_temp.get('type')::uuid, 'ZZ Mock interviews')->>'status' = 'saved');
select pg_temp.ok('the entry reads the new name by id',
  (select t.name = 'ZZ Mock interviews' from public.prep_entries e join public.prep_activity_types t on t.id = e.activity_type_id
       where e.id::text = pg_temp.get('p')::jsonb->'row'->>'id'));
select pg_temp.ok('archive', public.archive_prep_activity_type(pg_temp.get('type')::uuid)->>'status' = 'saved');
select pg_temp.ok('archive keeps the entry; logging the name again finds the type',
  exists (select 1 from public.prep_entries where activity_type_id::text = pg_temp.get('type') and deleted_at is null)
  and public.log_prep_entry('2026-12-21', p_activity_name => 'zz mock INTERVIEWS')->'activity_type'->>'id' = pg_temp.get('type'));
select pg_temp.ok('and unarchives it', (select archived_at is null from public.prep_activity_types where id::text = pg_temp.get('type')));
select pg_temp.ok('a unit without an amount is refused',
  public.log_prep_entry('2026-12-21', pg_temp.get('type')::uuid, p_unit => 'pages')->>'status' = 'invalid');
select pg_temp.put('rm', public.remove_prep_entry((pg_temp.get('p')::jsonb->'row'->>'id')::uuid)::text);
select pg_temp.ok('Undo of removing an entry', public.undo_action((pg_temp.get('rm')::jsonb->>'action_id')::uuid)->>'status' = 'done');
select pg_temp.ok('the entry is back',
  (select deleted_at is null from public.prep_entries where id::text = pg_temp.get('p')::jsonb->'row'->>'id'));

-- ---- Another user ----------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('b'), 'role', 'authenticated')::text, true);
select pg_temp.ok('another user sees no events, history, types or entries',
  not exists (select 1 from public.interview_events where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.interview_event_changes where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.prep_activity_types where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.prep_entries where user_id::text = pg_temp.get('a'))
  and not exists (select 1 from public.interview_event_opportunities() where callback_id::text = pg_temp.get('cb')));
select pg_temp.ok('another user''s writes find nothing',
  public.update_interview_event(pg_temp.get('cb')::uuid, null, null, null, null, null)->>'status' = 'not_found'
  and public.reschedule_interview_event(pg_temp.get('cb')::uuid, '2027-01-01')->>'status' = 'not_found'
  and public.set_interview_event_status(pg_temp.get('cb')::uuid, 'canceled')->>'status' = 'not_found'
  and public.link_interview_event(pg_temp.get('cb')::uuid, null)->>'status' = 'not_found'
  and public.set_interview_event_reminder(pg_temp.get('cb')::uuid, 'x')->>'status' = 'not_found'
  and public.schedule_interview_event('X', 'Interview', '2027-03-15', p_record_id => pg_temp.get('app')::uuid)->>'status' = 'not_found'
  and public.rename_prep_activity_type(pg_temp.get('type')::uuid, 'x')->>'status' = 'not_found'
  and public.log_prep_entry('2026-12-21', pg_temp.get('type')::uuid)->>'status' = 'not_found'
  and public.remove_prep_entry((pg_temp.get('p')::jsonb->'row'->>'id')::uuid)->>'status' = 'not_found');
select pg_temp.ok('another user can''t insert an event on someone else''s callback or an entry of their type',
  pg_temp.err(format('insert into public.interview_events (callback_id) values (%L)', pg_temp.get('cb'))) is not null
  and pg_temp.err(format('insert into public.prep_entries (logical_date, activity_type_id) values (%L, %L)', '2026-12-21', pg_temp.get('type'))) is not null);

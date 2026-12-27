-- Recurring reminders (20261227120000): rules make ordinary reminders on the days they fall on,
-- one at a time. Runs as the owner. Dates far from today keep it independent of the live data.

select pg_temp.ok('a monthly 31st falls on Feb 28',
  public.recurring_on_or_after('monthly', null, null, 31::smallint, '2027-02-01') = '2027-02-28');
select pg_temp.ok('a yearly Feb 29 falls on Feb 28 in other years and Feb 29 in leap years',
  public.recurring_on_or_after('yearly', null, 2::smallint, 29::smallint, '2027-01-01') = '2027-02-28'
  and public.recurring_on_or_after('yearly', null, 2::smallint, 29::smallint, '2027-03-01') = '2028-02-29');
select pg_temp.ok('weekly Mon/Wed/Fri: the next after a Tuesday is Wednesday',
  public.recurring_on_or_after('weekly', '{1,3,5}'::smallint[], null, null, '2026-12-29') = '2026-12-30');

-- A rule starting in the far future: saved, listed, no copy yet.
select pg_temp.put('far', public.add_recurring_reminder('zz test: renew registration', 'yearly', null, 3::smallint, 3::smallint, '2099-01-01')::text);
select pg_temp.ok('the owner adds a rule',
  (pg_temp.get('far'))::jsonb->>'status' = 'saved');
select pg_temp.ok('its next day is the first after its start',
  (select next_date from public.open_recurring_reminders where id = ((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid) = '2099-03-03');
select pg_temp.ok('a rule that has not started makes no copy',
  not exists (select 1 from public.recurring_reminder_occurrences where recurring_id = ((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid));

-- A daily rule starting today makes today's copy at once, tagged on the banner.
select pg_temp.put('daily', public.add_recurring_reminder('zz test: stretch', 'daily', null, null, null, public.owner_today())::text);
select pg_temp.ok('a rule whose day is today makes the copy at once, in the same Undo',
  jsonb_array_length((pg_temp.get('daily'))::jsonb->'action_ids') = 2);
select pg_temp.ok('the copy is on the banner, due today, tagged as repeating',
  (select due_date = public.owner_today() and repeats from public.open_reminders where body = 'zz test: stretch'));
select pg_temp.ok('saving again the same day makes no second copy',
  jsonb_array_length(public.update_recurring_reminder(((pg_temp.get('daily'))::jsonb->'row'->>'id')::uuid, 'zz test: stretch more',
    'daily', null, null, null, public.owner_today())->'action_ids') = 1);
select pg_temp.ok('editing the rule leaves the copy as it was',
  exists (select 1 from public.open_reminders where body = 'zz test: stretch'));

-- Undo: edit, delete, add.
select pg_temp.put('edit', public.update_recurring_reminder(((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid, 'zz test: renew it', 'monthly',
  null, null, 1::smallint, '2099-01-01')->>'action_id');
select public.undo_action(pg_temp.get('edit')::uuid);
select pg_temp.ok('undoing an edit puts the rule back',
  (select body = 'zz test: renew registration' and repeats = 'yearly' from public.recurring_reminders where id = ((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid));
select pg_temp.put('del', public.delete_recurring_reminder(((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid)->>'action_id');
select pg_temp.ok('a deleted rule is off the list',
  not exists (select 1 from public.open_recurring_reminders where id = ((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid));
select public.undo_action(pg_temp.get('del')::uuid);
select pg_temp.ok('undoing the delete brings it back',
  exists (select 1 from public.open_recurring_reminders where id = ((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid));
select public.undo_action(((pg_temp.get('far'))::jsonb->>'action_id')::uuid);
select pg_temp.ok('undoing the add removes it',
  not exists (select 1 from public.open_recurring_reminders where id = ((pg_temp.get('far'))::jsonb->'row'->>'id')::uuid));

select pg_temp.ok('a malformed schedule is refused',
  pg_temp.err($$select public.add_recurring_reminder('zz test: bad', 'yearly', null, 2::smallint, 30::smallint, '2099-01-01')$$) = '23514');
select pg_temp.ok('the app cannot run the tick',
  pg_temp.err($$select public.recurring_reminders_tick()$$) = '42501');

-- Another user (an id with no account) sees and writes nothing.
select set_config('request.jwt.claims', '{"sub":"0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b","role":"authenticated"}', true);
select pg_temp.ok('another user sees no rules',
  not exists (select 1 from public.recurring_reminders) and not exists (select 1 from public.open_recurring_reminders));
select pg_temp.ok('another user cannot add one',
  pg_temp.err($$select public.add_recurring_reminder('zz test: x', 'daily', null, null, null, '2099-01-01')$$) is not null);
select set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);

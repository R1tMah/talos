-- Recruiting 9B (20261223150000_opportunity_details): an opportunity's location and employment
-- type are stored under its opportunity ID, survive applying, are undoable, and a user can't
-- read or write another user's.
--
-- PASSES ONLY ONCE THE OWNER APPLIES THE MIGRATION (and 20261223141700 before it). Until then
-- this file fails (there is no set_opportunity_details). Before then,
-- scripts/check-opportunity-details.mjs checks the same on a local copy.
--
-- Works as two logins created inside the transaction, so it reads only their own rows and
-- never the owner's.

select pg_temp.put('a', gen_random_uuid()::text);
select pg_temp.put('b', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role) values
  (pg_temp.get('a')::uuid, 'opd-a@example.invalid', 'authenticated', 'authenticated'),
  (pg_temp.get('b')::uuid, 'opd-b@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);

select pg_temp.put('saved', (public.add_job('ZZ Clinic', 'Receptionist', '', '', '2026-12-10')->'row'->>'id'));
select public.set_opportunity_details(pg_temp.get('saved')::uuid, ' Portland, OR ', 'Part-time');
select pg_temp.ok('a saved job''s details read back, trimmed',
  public.get_opportunity_details(pg_temp.get('saved')::uuid) = '{"location": "Portland, OR", "employment_type": "Part-time"}'::jsonb,
  public.get_opportunity_details(pg_temp.get('saved')::uuid)::text);

select pg_temp.put('app', (public.apply_application_reminder(pg_temp.get('saved')::uuid, '2026-12-11')->'row'->>'id'));
select pg_temp.ok('applying keeps them: they read back from the application''s id',
  public.get_opportunity_details(pg_temp.get('app')::uuid)->>'location' = 'Portland, OR');

select pg_temp.put('edit', public.set_opportunity_details(pg_temp.get('app')::uuid, 'Remote', 'Part-time')->>'action_id');
select pg_temp.ok('editing through the application changes the one row',
  (select count(*) = 1 and min(location) = 'Remote' from public.opportunity_details where user_id::text = pg_temp.get('a')));

select pg_temp.put('undo', public.undo_action(pg_temp.get('edit')::uuid)->>'status');
-- A separate statement: get_opportunity_details() is stable, so the one that wrote would read the old row.
select pg_temp.ok('Undo of the edit puts the old location back',
  pg_temp.get('undo') = 'done'
  and public.get_opportunity_details(pg_temp.get('app')::uuid)->>'location' = 'Portland, OR');

select pg_temp.ok('a job that isn''t there is not_found',
  public.set_opportunity_details(gen_random_uuid(), 'x', null)->>'status' = 'not_found');

-- ---- Another user --------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('b'), 'role', 'authenticated')::text, true);
select pg_temp.ok('another user can''t write details onto someone else''s job',
  public.set_opportunity_details(pg_temp.get('app')::uuid, 'Hacked', null)->>'status' = 'not_found');
select pg_temp.ok('another user reads none of them',
  public.get_opportunity_details(pg_temp.get('app')::uuid) = '{"location": null, "employment_type": null}'::jsonb
  and not exists (select 1 from public.opportunity_details where user_id::text = pg_temp.get('a')));
select pg_temp.ok('another user can''t insert a row as someone else',
  pg_temp.err(format('insert into public.opportunity_details (user_id, opportunity_id, location) values (%L, %L, ''x'')',
                     pg_temp.get('a'), pg_temp.get('saved'))) = '42501');

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);
select pg_temp.ok('the first user''s details are untouched',
  public.get_opportunity_details(pg_temp.get('app')::uuid)->>'location' = 'Portland, OR');

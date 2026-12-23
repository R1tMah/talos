-- Recruiting v1 (20261223141700_opportunity_foundation, 20261223141800_neutral_status_seed): an
-- opportunity keeps one ID from capture to closure, a status's stage and closure reason read
-- back through status_stage(), a new account starts with neutral statuses, and a user sees none
-- of another user's opportunities, IDs or stage choices.
--
-- PASSES ONLY ONCE THE OWNER APPLIES BOTH MIGRATIONS. Until then this file fails (there is no
-- opportunities_v1). Before then, scripts/check-opportunity-foundation.mjs checks the same on a
-- local copy, with an account made before the migrations.
--
-- Works as two logins created inside the transaction, so it reads only their own rows and
-- never the owner's.

select pg_temp.put('a', gen_random_uuid()::text);
select pg_temp.put('b', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role) values
  (pg_temp.get('a')::uuid, 'opp-a@example.invalid', 'authenticated', 'authenticated'),
  (pg_temp.get('b')::uuid, 'opp-b@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);

-- ---- A new account ------------------------------------------------------------------------
select pg_temp.ok('a new account starts with neutral statuses, no OA stage',
  (select string_agg(name, ',' order by position) from public.application_statuses where deleted_at is null)
    = 'Applied,Assessment,Interview,Offer,Rejected,Withdrawn,No response,Accepted',
  (select string_agg(name, ',' order by position) from public.application_statuses where deleted_at is null));
select pg_temp.ok('its closed statuses carry their closure reasons',
  (select string_agg(s.name || '=' || st.stage || '/' || coalesce(st.closure_reason, '-'), ',' order by s.position)
   from public.application_statuses s, lateral public.status_stage(s.name) st where s.position >= 5)
    = 'Rejected=closed/rejected,Withdrawn=closed/withdrawn,No response=closed/no_response,Accepted=closed/accepted');

-- ---- One ID from capture to closure --------------------------------------------------------
select pg_temp.put('saved', (public.add_application_reminder('ZZ City Library', 'Librarian', '2026-12-10')->'row'->>'id'));
select pg_temp.ok('a captured opportunity is saved, under the to-apply row''s ID',
  (select stage = 'saved' and to_apply_id::text = pg_temp.get('saved') and application_id is null
   from public.opportunities_v1 where id::text = pg_temp.get('saved')));

select pg_temp.put('app', (public.apply_application_reminder(pg_temp.get('saved')::uuid, '2026-12-11')->'row'->>'id'));
select pg_temp.ok('applying keeps the ID',
  (select stage = 'applied' and application_id::text = pg_temp.get('app')
   from public.opportunities_v1 where id::text = pg_temp.get('saved')));
select pg_temp.ok('opportunity_id maps the application and the to-apply row to it',
  public.opportunity_id(pg_temp.get('app')::uuid)::text = pg_temp.get('saved')
  and public.opportunity_id(pg_temp.get('saved')::uuid)::text = pg_temp.get('saved'));

select public.update_application(pg_temp.get('app')::uuid, 'ZZ City Library', 'Librarian', '2026-12-11', 'Interview', null);
select pg_temp.ok('moving to Interview, skipping Assessment, keeps the ID',
  (select stage = 'interview' from public.opportunities_v1 where id::text = pg_temp.get('saved')));
select public.update_application(pg_temp.get('app')::uuid, 'ZZ City Library', 'Librarian', '2026-12-11', 'Accepted', null);
select pg_temp.ok('closing as Accepted keeps the ID, with the reason',
  (select stage = 'closed' and closure_reason = 'accepted' and application_id::text = pg_temp.get('app')
   from public.opportunities_v1 where id::text = pg_temp.get('saved')));
select pg_temp.ok('one opportunity, not two',
  (select count(*) from public.opportunities_v1 where organization = 'ZZ City Library') = 1);

-- ---- Stage choices -------------------------------------------------------------------------
select pg_temp.put('mine', (public.add_application_status('ZZ Ghosted')->'row'->>'id'));
select pg_temp.ok('a custom status has no stage until picked',
  (select stage is null from public.status_stage('ZZ Ghosted')));
select pg_temp.put('pick', public.set_application_status_stage(pg_temp.get('mine')::uuid, 'closed', 'no_response')->>'status');
-- A separate statement: status_stage() is stable, so the one that wrote would read the old row.
select pg_temp.ok('picking one sets it',
  pg_temp.get('pick') = 'saved'
  and (select stage = 'closed' and closure_reason = 'no_response' from public.status_stage('ZZ Ghosted')));
select pg_temp.ok('a closure reason off the closed stage is refused',
  public.set_application_status_stage(pg_temp.get('mine')::uuid, 'offer', 'accepted')->>'status' = 'invalid');

-- ---- Another user --------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('b'), 'role', 'authenticated')::text, true);
select pg_temp.ok('another user sees none of the opportunities',
  not exists (select 1 from public.opportunities_v1 where user_id::text = pg_temp.get('a')));
select pg_temp.ok('another user''s IDs resolve to nothing',
  public.opportunity_id(pg_temp.get('app')::uuid) is null and public.opportunity_id(pg_temp.get('saved')::uuid) is null);
select pg_temp.ok('another user can''t set a stage on someone else''s status',
  public.set_application_status_stage(pg_temp.get('mine')::uuid, 'offer')->>'status' = 'not_found');
select pg_temp.ok('another user sees none of the stage choices',
  not exists (select 1 from public.application_status_stages where user_id::text = pg_temp.get('a')));
select pg_temp.ok('another user can''t write a stage choice as someone else',
  pg_temp.err(format('insert into public.application_status_stages (user_id, status_id, stage) values (%L, %L, ''offer'')',
                     pg_temp.get('a'), pg_temp.get('mine'))) = '42501');

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('a'), 'role', 'authenticated')::text, true);
select pg_temp.ok('the first user''s choice is untouched',
  (select stage = 'closed' and closure_reason = 'no_response' from public.status_stage('ZZ Ghosted')));

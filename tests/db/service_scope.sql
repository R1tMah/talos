-- Multi-user phase 2: the server acting as one user, no owner fallback, new-user provisioning.
--
-- Needs 20261211120000_service_scope, 20261211130000_no_owner_fallback and
-- 20261211140000_trigger_user_scope applied. Until the owner applies them this file fails
-- (provision_user doesn't exist, and the fallback is still there). Before then, scripts/check-user-isolation.mjs checks the same things on a local copy.
--
-- The app acts as a user by signing a JWT for them: role authenticated (userClient), or role
-- service_role with the user as sub (serviceClientFor). Here that's the same role and claims
-- set directly. Runs as the owner (see _setup.sql), creates a new login inside the
-- transaction, and never commits.

-- Results are recorded from the service role too.
grant all on _t, _v to service_role;
grant usage on sequence _t_n_seq to service_role;

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('new', gen_random_uuid()::text);

-- The owner's rows for the new user to miss: a weigh-in on a far-future day, and its action.
select pg_temp.put('ow', public.save_weight('2099-06-01', 180.5)::text);
select pg_temp.put('ow_action', pg_temp.get('ow')::jsonb->>'action_id');

-- ---- No owner fallback ------------------------------------------------------------------
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select pg_temp.ok('with no user, default_user_id() is null', public.default_user_id() is null);
select pg_temp.ok('a service-key insert with no user fails instead of landing as the owner',
  pg_temp.err($$insert into public.weights (logical_date, weight_lb) values ('2099-06-02', 1)$$) = '23502');
select pg_temp.ok('the service role can read which user an extension token belongs to',
  has_column_privilege('service_role', 'public.extension_tokens', 'user_id', 'select'));
select pg_temp.ok('provision_user isn''t callable by the service role',
  pg_temp.err(format($$select public.provision_user(%L)$$, pg_temp.get('new'))) = '42501');

-- ---- A new login gets their rows, once --------------------------------------------------
reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('new')::uuid, 'service-scope-test@example.invalid', 'authenticated', 'authenticated');
select pg_temp.ok('the one-row tables were made for the new user',
  (select count(*) from public.settings where user_id = pg_temp.get('new')::uuid) = 1
  and (select count(*) from public.push_settings where user_id = pg_temp.get('new')::uuid) = 1
  and (select count(*) from public.inbox_scan where user_id = pg_temp.get('new')::uuid) = 1
  and (select count(*) from public.weekly_email where user_id = pg_temp.get('new')::uuid) = 1
  and (select count(*) from public.mock_settings where user_id = pg_temp.get('new')::uuid) = 1
  and (select count(*) from public.home_cards where user_id = pg_temp.get('new')::uuid) = 1
  and (select count(*) from public.about_edits where user_id = pg_temp.get('new')::uuid) = 1);
select pg_temp.ok('the starting lists were made for the new user',
  (select count(*) from public.spend_categories where user_id = pg_temp.get('new')::uuid) = 8
  and (select count(*) from public.application_statuses where user_id = pg_temp.get('new')::uuid) = 5
  and (select count(*) from public.experience_categories where user_id = pg_temp.get('new')::uuid) = 10
  and (select count(*) from public.exercises where user_id = pg_temp.get('new')::uuid) = 17
  and (select count(*) from public.plans where user_id = pg_temp.get('new')::uuid) = 3
  and (select count(*) from public.plan_exercises where user_id = pg_temp.get('new')::uuid) = 17
  and (select count(*) from public.watch_sources where user_id = pg_temp.get('new')::uuid) = 6
  and (select count(*) from public.eod_questions where user_id = pg_temp.get('new')::uuid) = 3);
select pg_temp.ok('provisioning again adds nothing',
  public.provision_user(pg_temp.get('new')::uuid)->>'status' = 'skipped'
  and (select count(*) from public.spend_categories where user_id = pg_temp.get('new')::uuid) = 8
  and (select count(*) from public.settings where user_id = pg_temp.get('new')::uuid) = 1);

-- ---- Acting as the new user (userClient) ------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('new'), 'role', 'authenticated')::text, true);
select pg_temp.ok('provision_user isn''t callable by a signed-in user',
  pg_temp.err(format($$select public.provision_user(%L)$$, pg_temp.get('new'))) = '42501');
select pg_temp.put('w', public.save_weight('2099-06-01', 140)::text);
select pg_temp.ok('save_weight on a day the owner has one saves for the new user',
  pg_temp.get('w')::jsonb->>'status' = 'saved' and pg_temp.get('w')::jsonb->'row'->>'user_id' = pg_temp.get('new'), pg_temp.get('w'));
select pg_temp.put('c', public.add_spend_category('Service scope test')::text);
select pg_temp.ok('add_spend_category numbers from the new user''s own list',
  (pg_temp.get('c')::jsonb->'row'->>'position')::int = 9 and pg_temp.get('c')::jsonb->'row'->>'user_id' = pg_temp.get('new'), pg_temp.get('c'));
select pg_temp.ok('connector_week has the new user''s weigh-in and not the owner''s',
  (public.connector_week('2099-05-29', '2099-06-04')->'weight'->>'entries')::int = 1
  and (public.connector_week('2099-05-29', '2099-06-04')->'weight'->>'high_lb')::numeric = 140);
select pg_temp.ok('undo_action can''t take the owner''s action',
  public.undo_action(pg_temp.get('ow_action')::uuid)->>'status' = 'not_found');
select pg_temp.ok('extension_undo can''t take the owner''s action',
  coalesce(public.extension_undo(pg_temp.get('ow_action')::uuid)->>'status', '') not in ('done', 'saved'));

-- ---- The service role on the new user's behalf (serviceClientFor) -------------------------
-- No RLS here: only the functions' own user filter keeps it to the new user.
set local role service_role;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('new'), 'role', 'service_role')::text, true);
select pg_temp.put('ins', pg_temp.err($$insert into public.weights (logical_date, weight_lb) values ('2099-06-03', 141)$$));
select pg_temp.ok('an insert with no user_id lands as the new user',
  pg_temp.get('ins') is null
  and (select user_id::text from public.weights where logical_date = '2099-06-03' and deleted_at is null) = pg_temp.get('new'), pg_temp.get('ins'));
select pg_temp.put('u', public.undo_action()::text);
select pg_temp.ok('undo_action() takes the new user''s last action, not the owner''s',
  pg_temp.get('u')::jsonb->>'status' = 'done' and pg_temp.get('u')::jsonb->'action'->>'user_id' = pg_temp.get('new'), left(pg_temp.get('u'), 300));

-- ---- Triggers act for the row's user, whoever writes it (20261211140000) -----------------
-- The service role acting for the owner writes rows that name the new user. Each trigger
-- must work on the new user's rows: their phase's targets, their status names, their open
-- entry for the company, and leave the owner's entry for the same company open.
reset role;
insert into public.application_reminders (user_id, noted_date, company, position) values
  (pg_temp.get('owner')::uuid, '2099-06-01', 'Service Scope Co', 'Engineer'),
  (pg_temp.get('new')::uuid, '2099-06-01', 'Service Scope Co', 'Engineer');
update public.application_statuses set name = 'Submitted' where user_id = pg_temp.get('new')::uuid and key = 'applied';
set local role service_role;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('owner'), 'role', 'service_role')::text, true);
insert into public.food_log (user_id, logical_date, description, calories, protein_g, source)
values (pg_temp.get('new')::uuid, '2099-06-05', 'Rice', 200, 4, 'manual');
insert into public.phases (user_id, name, start_date, calorie_target, protein_target_g)
values (pg_temp.get('new')::uuid, 'Service scope cut', '2099-06-04', 1234, 140);
insert into public.applications (user_id, company, position, applied_date, status)
values (pg_temp.get('new')::uuid, 'Service Scope Co', 'Engineer', '2099-06-05', 'Applied');
reset role;
select pg_temp.ok('the new user''s food day has their new phase''s target',
  (select calorie_target from public.daily_targets where user_id = pg_temp.get('new')::uuid and logical_date = '2099-06-05') = 1234);
select pg_temp.ok('the new user''s application takes their own status name',
  (select status from public.applications where user_id = pg_temp.get('new')::uuid and company = 'Service Scope Co') = 'Submitted');
select pg_temp.ok('the application closes the new user''s entry and not the owner''s',
  (select application_id is not null from public.application_reminders where user_id = pg_temp.get('new')::uuid and company = 'Service Scope Co')
  and (select application_id is null from public.application_reminders where user_id = pg_temp.get('owner')::uuid and company = 'Service Scope Co'));

-- ---- The database's own jobs --------------------------------------------------------------
select pg_temp.ok('the one-argument add_scheduled_reminder is gone',
  to_regprocedure('public.add_scheduled_reminder(text)') is null);
select pg_temp.ok('every cron job that adds a scheduled reminder names its user',
  not exists (select 1 from cron.job where command like '%add_scheduled_reminder%'
              and command not like '%440421a2-aa8b-4990-875e-f1433dd8be01%'));

-- Back to the owner: their weigh-in is still theirs and live.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('owner'), 'role', 'authenticated')::text, true);
select pg_temp.ok('the owner''s weigh-in and action are untouched',
  (select weight_lb = 180.5 and deleted_at is null from public.weights where id = (pg_temp.get('ow')::jsonb->'row'->>'id')::uuid)
  and (select undone_at is null from public.actions where id = pg_temp.get('ow_action')::uuid));

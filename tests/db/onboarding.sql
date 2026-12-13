-- Onboarding on the server: each user's row, the events, the invite list and its auth hook.
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261212170000_onboarding. Until then this file fails
-- (there is no onboarding table). Before then, scripts/check-onboarding.mjs checks the same on
-- a local copy.
--
-- Runs as the owner (see _setup.sql), creates a second login inside the transaction, and
-- switches between the two by changing the JWT claims. Nothing is kept: the file never commits.
-- It reads only rows it made, and the owner's own onboarding row.

-- Signed out is the anon role, which needs the results tables too.
grant all on _t, _v to anon;
grant usage on sequence _t_n_seq to anon;

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('other', gen_random_uuid()::text);

select pg_temp.ok('the owner is done with onboarding',
  (select step = 'done' and done_at is not null from public.onboarding));
select pg_temp.put('owner_row', (select to_jsonb(o)::text from public.onboarding o));

select pg_temp.put('inv', public.add_invite('zz-onboarding-test@example.invalid')::text);
select pg_temp.ok('the owner invites an email', pg_temp.get('inv')::jsonb->>'status' = 'saved', pg_temp.get('inv'));

-- ---- Signed out -----------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok('signed out, an invited email is invited',
  public.check_invite('ZZ-Onboarding-Test@example.invalid') = 'invited');
select pg_temp.ok('signed out, an email with no invite and no account isn''t',
  public.check_invite('zz-nobody-' || gen_random_uuid() || '@example.invalid') = 'not_invited');
select pg_temp.ok('signed out can''t read the invite list', pg_temp.err('select * from public.invites') = '42501');
select pg_temp.ok('signed out logs install_page_viewed only',
  pg_temp.err($$select public.log_onboarding_event('install_page_viewed', '{"device": "zz-test"}')$$) is null
  and pg_temp.err($$select public.log_onboarding_event('signed_up', null)$$) = '42501');

-- ---- The auth hook ----------------------------------------------------------------------------
-- Called as the database owner here; that only Auth's role may call it is checked locally.
reset role;
select pg_temp.ok('the hook refuses an email with no invite',
  (public.before_user_created(jsonb_build_object('user', jsonb_build_object('email', 'zz-nobody@example.invalid')))
    -> 'error' ->> 'http_code') = '403');
select pg_temp.ok('the hook lets an invited email in',
  public.before_user_created('{"user": {"email": "zz-onboarding-test@example.invalid"}}') = '{}'::jsonb);
select pg_temp.ok('...and marks the invite used',
  (select used_at is not null from public.invites where email = 'zz-onboarding-test@example.invalid' and deleted_at is null));

-- ---- A second login walks through -------------------------------------------------------------
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'zz-onboarding-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

-- 'intent' since 20261213180000_onboarding_intent.
select pg_temp.ok('a new login starts at the intent step',
  (select count(*) = 1 and bool_and(step = 'intent' and user_id = pg_temp.get('other')::uuid) from public.onboarding));
select pg_temp.put('r', public.update_onboarding('{"step": "tabs", "tabs": ["nutrition"]}')::text);
select pg_temp.ok('they move on and pick tabs', pg_temp.get('r')::jsonb->'row'->>'step' = 'tabs', pg_temp.get('r'));
select pg_temp.put('r', public.record_first_log('chat')::text);
select pg_temp.ok('their first log moves them to notifications',
  pg_temp.get('r')::jsonb->'row'->>'step' = 'notifications' and pg_temp.get('r')::jsonb->'row'->>'first_log_at' is not null);
select pg_temp.put('r', public.update_onboarding('{"nudge_hour": 21, "step": "done"}')::text);
select pg_temp.ok('they set a nudge and finish',
  (pg_temp.get('r')::jsonb->'row'->>'nudge_hour')::int = 21 and pg_temp.get('r')::jsonb->'row'->>'done_at' is not null);
select pg_temp.ok('a bad step is refused', pg_temp.err($$select public.update_onboarding('{"step": "nope"}')$$) = '23514');
select pg_temp.ok('they can''t invite', public.add_invite('zz-pal@example.invalid')->>'status' = 'refused');
select pg_temp.ok('they can''t read the invite list or the events',
  not exists (select 1 from public.invites) and not exists (select 1 from public.onboarding_events));
select pg_temp.ok('they can''t move the owner''s row',
  pg_temp.err(format($$update public.onboarding set step = 'season' where user_id = %L$$, pg_temp.get('owner'))) is null);

select set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
select pg_temp.ok('the owner''s row is as it was', (select to_jsonb(o)::text from public.onboarding o) = pg_temp.get('owner_row'));
select pg_temp.ok('the owner reads the signed-out event',
  exists (select 1 from public.onboarding_events where user_id is null and value->>'device' = 'zz-test'));

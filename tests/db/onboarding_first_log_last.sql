-- Moving first_log to the last step (20261214100000_onboarding_first_log_last):
-- record_first_log moves 'first_log' -> 'done' and stamps done_at, while leaving 'finish',
-- 'tabs', and 'done' at their own step.
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261214100000_onboarding_first_log_last.sql.
-- Before then, scripts/check-onboarding-first-log-last.mjs checks the same on a local copy.

select pg_temp.put('u1', gen_random_uuid()::text);
select pg_temp.put('u2', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role)
values
  (pg_temp.get('u1')::uuid, 'first-log-last-1@example.invalid', 'authenticated', 'authenticated'),
  (pg_temp.get('u2')::uuid, 'first-log-last-2@example.invalid', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('u1'), 'role', 'authenticated')::text, true);

select pg_temp.put('s1', public.update_onboarding('{"step": "first_log"}')::text);
select pg_temp.put('r1', public.record_first_log('chat')::text);
select pg_temp.ok('record_first_log moves first_log to done and stamps done_at',
  pg_temp.get('r1')::jsonb->'row'->>'step' = 'done'
  and pg_temp.get('r1')::jsonb->'row'->>'first_log_at' is not null
  and pg_temp.get('r1')::jsonb->'row'->>'done_at' is not null,
  pg_temp.get('r1'));

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('u2'), 'role', 'authenticated')::text, true);

select pg_temp.put('s2', public.update_onboarding('{"step": "finish"}')::text);
select pg_temp.put('r2', public.record_first_log('chat')::text);
select pg_temp.ok('record_first_log leaves finish at finish with no done_at',
  pg_temp.get('r2')::jsonb->'row'->>'step' = 'finish'
  and pg_temp.get('r2')::jsonb->'row'->>'first_log_at' is not null
  and pg_temp.get('r2')::jsonb->'row'->>'done_at' is null,
  pg_temp.get('r2'));

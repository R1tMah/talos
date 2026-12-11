-- The Claude spending cap: api_caps, set_api_caps(), api_budget().
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213100000_api_caps. Until then this file fails (there
-- is no api_caps table). Before then, scripts/check-api-caps.mjs checks the same on a local copy.
--
-- Runs as the owner (see _setup.sql), creates a second login inside the transaction, and
-- switches between the two by changing the JWT claims. Nothing is kept: the file never commits.
-- It writes only its own rows, so it doesn't depend on the owner's usage.

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('other', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'caps-test@example.invalid', 'authenticated', 'authenticated');
insert into public.api_usage (user_id, model, input_tokens, output_tokens)
values (pg_temp.get('other')::uuid, 'claude-haiku-5-5', 1234, 56);
set local role authenticated;

-- ---- The owner ---------------------------------------------------------------------------

select pg_temp.ok('the owner is never capped',
  (select (b->>'owner')::boolean and b->'daily_cap' = 'null'::jsonb and b->'monthly_cap' = 'null'::jsonb from (select public.api_budget() b) x));
select pg_temp.ok('a new user starts on the default caps',
  (select b->>'daily_cap' = '2' and b->>'monthly_cap' = '20' and not (b->>'custom')::boolean
   from (select public.api_budget(pg_temp.get('other')::uuid) b) x));
select pg_temp.ok('the owner reads that user''s usage',
  (select (b->'usage'->0->>'input_tokens')::int = 1234 from (select public.api_budget(pg_temp.get('other')::uuid) b) x));
select pg_temp.ok('the owner may set a user''s caps',
  pg_temp.err(format('select public.set_api_caps(%L, 5, null)', pg_temp.get('other'))) is null);
-- A statement of its own: it has to see the write above.
select pg_temp.ok('the owner reads the caps they set',
  (select daily_usd = 5 and monthly_usd is null from public.api_caps where user_id = pg_temp.get('other')::uuid));
select pg_temp.ok('the owner can''t cap themself',
  pg_temp.err(format('select public.set_api_caps(%L, 1, 1)', pg_temp.get('owner'))) is not null);

-- ---- The other user ----------------------------------------------------------------------

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('a user reads their own caps, null as no cap',
  (select b->>'daily_cap' = '5.00' and b->'monthly_cap' = 'null'::jsonb and (b->>'custom')::boolean from (select public.api_budget() b) x));
select pg_temp.ok('a user can''t raise their own cap',
  pg_temp.err(format('select public.set_api_caps(%L, 1000, 1000)', pg_temp.get('other'))) = '42501');
select pg_temp.ok('a user can''t write api_caps directly',
  pg_temp.err(format('update public.api_caps set daily_usd = 1000 where user_id = %L', pg_temp.get('other'))) is not null
  and pg_temp.err('delete from public.api_caps') is not null);
select pg_temp.ok('a user can''t read the owner''s budget',
  pg_temp.err(format('select public.api_budget(%L)', pg_temp.get('owner'))) = '42501');
select pg_temp.ok('a user sees only their own usage and caps',
  not exists (select 1 from public.api_usage where user_id <> pg_temp.get('other')::uuid)
  and not exists (select 1 from public.api_caps where user_id <> pg_temp.get('other')::uuid));

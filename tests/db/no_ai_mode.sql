-- No-AI mode: account_access.ai_enabled, set_user_ai(), invites.ai_enabled carried to signup,
-- api_budget()'s ai_enabled.
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213170000_no_ai_mode. Until then this file fails (there
-- is no set_user_ai). Before then, scripts/check-no-ai-mode.mjs checks the same on a local copy.
--
-- Runs as the owner (see _setup.sql), creates two logins inside the transaction, and switches
-- between them by changing the JWT claims. Nothing is kept: the file never commits. It reads
-- only its own rows.

select pg_temp.put('owner', '440421a2-aa8b-4990-875e-f1433dd8be01');
select pg_temp.put('other', gen_random_uuid()::text);
select pg_temp.put('invited', gen_random_uuid()::text);

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'no-ai-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;

-- ---- The owner ---------------------------------------------------------------------------

select pg_temp.ok('a new user starts with AI on',
  (select (b->>'ai_enabled')::boolean from (select public.api_budget(pg_temp.get('other')::uuid) b) x));
select pg_temp.ok('the owner switches a user''s AI off',
  pg_temp.err(format('select public.set_user_ai(%L, false)', pg_temp.get('other'))) is null);
select pg_temp.ok('their budget says AI is off',
  (select not (b->>'ai_enabled')::boolean from (select public.api_budget(pg_temp.get('other')::uuid) b) x));
select pg_temp.ok('the owner''s own AI can''t be switched off',
  pg_temp.err(format('select public.set_user_ai(%L, false)', pg_temp.get('owner'))) = '42501'
  and (select (b->>'ai_enabled')::boolean from (select public.api_budget() b) x));

-- An invite with AI off, then the account made from it.
select pg_temp.ok('the owner invites someone with AI off',
  (select r->>'status' = 'saved' and not (r->'row'->>'ai_enabled')::boolean
   from (select public.add_invite('no-ai-invited@example.invalid', false) r) x));
reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('invited')::uuid, 'no-ai-invited@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select pg_temp.ok('the invite''s AI setting carries to their account',
  (select not ai_enabled from public.account_access where user_id = pg_temp.get('invited')::uuid));

-- ---- The user with AI off ----------------------------------------------------------------

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('a user reads that their AI is off',
  (select not ai_enabled from public.account_access where user_id = pg_temp.get('other')::uuid)
  and (select not (b->>'ai_enabled')::boolean from (select public.api_budget() b) x));
select pg_temp.ok('a user can''t switch their own AI back on',
  pg_temp.err(format('select public.set_user_ai(%L, true)', pg_temp.get('other'))) = '42501');
select pg_temp.ok('nor by writing account_access',
  pg_temp.err(format('update public.account_access set ai_enabled = true where user_id = %L', pg_temp.get('other'))) is not null
  and pg_temp.err(format('insert into public.account_access (user_id, ai_enabled) values (%L, true)', pg_temp.get('other'))) is not null
  and pg_temp.err('delete from public.account_access') is not null);
select pg_temp.ok('it''s still off',
  (select not ai_enabled from public.account_access where user_id = pg_temp.get('other')::uuid));
select pg_temp.ok('a user logs a quick_log_redirect event',
  pg_temp.err('select public.log_onboarding_event(''quick_log_redirect'', ''{"tab":"runs"}'')') is null);

-- ---- The owner turns it back on ----------------------------------------------------------

select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('owner'), 'role', 'authenticated')::text, true);
select pg_temp.ok('the owner switches it back on',
  pg_temp.err(format('select public.set_user_ai(%L, true)', pg_temp.get('other'))) is null
  and (select ai_enabled from public.account_access where user_id = pg_temp.get('other')::uuid)
  and (select (b->>'ai_enabled')::boolean from (select public.api_budget(pg_temp.get('other')::uuid) b) x));

-- "What brings you here?": onboarding's intents, intent_other and the intent step
-- (20261213180000_onboarding_intent).
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213180000_onboarding_intent. Until then there are no
-- intents columns and a new login starts at the season. Before then,
-- scripts/check-onboarding-intent.mjs checks the same on a local copy (and that rows already
-- mid-onboarding or done don't move, which this file can't see).
--
-- Runs as the owner (see _setup.sql), creates a second login inside the transaction, and
-- switches between the two by changing the JWT claims. Nothing is kept: the file never commits.

select pg_temp.put('other', gen_random_uuid()::text);
select pg_temp.put('owner_row', (select to_jsonb(o)::text from public.onboarding o));

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'zz-intent-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('a new login starts at intent, with no answers',
  (select step = 'intent' and intents = '{}' and intent_other is null from public.onboarding));

select pg_temp.put('r', public.update_onboarding('{"intents": ["shape", "other", "job"], "intent_other": " learn piano "}')::text);
select pg_temp.ok('the answers save sorted, with the text trimmed',
  pg_temp.get('r')::jsonb->>'status' = 'saved'
  and pg_temp.get('r')::jsonb->'row'->'intents' = '["job", "other", "shape"]'::jsonb
  and pg_temp.get('r')::jsonb->'row'->>'intent_other' = 'learn piano', pg_temp.get('r'));
select pg_temp.ok('blank text stores null',
  public.update_onboarding('{"intent_other": "  "}')->'row'->>'intent_other' is null);
select pg_temp.ok('no answers is refused',
  public.update_onboarding('{"intents": []}')->>'status' = 'invalid');
select pg_temp.ok('an unknown answer is refused',
  public.update_onboarding('{"intents": ["fame"]}')->>'status' = 'invalid');
select pg_temp.ok('over 500 characters is refused by the table',
  pg_temp.err(format($$select public.update_onboarding('{"intent_other": "%s"}')$$, repeat('x', 501))) = '23514');
select pg_temp.ok('intent moves on to the season, with the answers kept',
  (select r->'row'->>'step' = 'season' and jsonb_array_length(r->'row'->'intents') = 3
   from (select public.update_onboarding('{"step": "season"}') r) x));
select pg_temp.ok('intent_chosen logs',
  pg_temp.err($$select public.log_onboarding_event('intent_chosen', '{"intents": ["shape"], "other_text": false}')$$) is null);

select set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
select pg_temp.ok('the owner''s row is as it was', (select to_jsonb(o)::text from public.onboarding o) = pg_temp.get('owner_row'));

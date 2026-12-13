-- Season banner dismissal & preserved 'season' step constraint (20261213230000_season_banner).
--
-- PASSES ONLY ONCE THE OWNER APPLIES 20261213230000_season_banner. Before then,
-- scripts/check-season-banner.mjs checks the same on a local PGlite copy.

select pg_temp.put('other', gen_random_uuid()::text);
select pg_temp.put('owner_row', (select to_jsonb(o)::text from public.onboarding o));

reset role;
insert into auth.users (id, email, aud, role)
values (pg_temp.get('other')::uuid, 'zz-season-banner-test@example.invalid', 'authenticated', 'authenticated');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.get('other'), 'role', 'authenticated')::text, true);

select pg_temp.ok('season stays valid in onboarding_step_check',
  (public.update_onboarding('{"step": "season"}')->'row'->>'step') = 'season');

select pg_temp.ok('season_banner_dismissed stamps and clears season_banner_dismissed_at',
  (public.update_onboarding('{"season_banner_dismissed": true}')->'row'->>'season_banner_dismissed_at') is not null
  and (public.update_onboarding('{"season_banner_dismissed": false}')->'row'->>'season_banner_dismissed_at') is null);

select pg_temp.ok('non-boolean season_banner_dismissed is refused',
  (public.update_onboarding('{"season_banner_dismissed": "later"}')->>'status') = 'invalid');

select pg_temp.ok('season_banner, season_created, and season_written log',
  pg_temp.err($$select public.log_onboarding_event('season_banner', '{"action": "tapped"}')$$) is null
  and pg_temp.err($$select public.log_onboarding_event('season_created', '{"goals": 2}')$$) is null
  and pg_temp.err($$select public.log_onboarding_event('season_written', '{"goals": 2, "opening_note": false, "characters": 10}')$$) is null);

select set_config('request.jwt.claims', '{"sub":"440421a2-aa8b-4990-875e-f1433dd8be01","role":"authenticated"}', true);
select pg_temp.ok('the owner''s row is as it was', (select to_jsonb(o)::text from public.onboarding o) = pg_temp.get('owner_row'));

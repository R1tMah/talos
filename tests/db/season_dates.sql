-- Long Term: starting seasons from the app, with optional dates
-- (supabase/migrations/20261208120000_season_dates.sql).

select pg_temp.put('before_top', coalesce((select max(position) from public.seasons), 0)::text);

-- 1. A new season, with dates, becomes the newest (current) one, and Undo can take it back.
select pg_temp.put('s1', public.add_season('zz Spring 2099', '', '2099-01-12', '2099-05-09')->'row'->>'id');
select pg_temp.ok('1 add_season saves the dates',
  (select starts_on = '2099-01-12' and ends_on = '2099-05-09' from public.seasons where id = pg_temp.get('s1')::uuid));
select pg_temp.ok('1 the new season is the newest',
  (select position from public.seasons where id = pg_temp.get('s1')::uuid) = pg_temp.get('before_top')::int + 1);
select pg_temp.ok('1 it logged an undoable action',
  exists (select 1 from public.actions where table_name = 'seasons' and row_id = pg_temp.get('s1')::uuid and before is null));

-- 2. Dates are optional; a name isn't; the end can't come before the start.
select pg_temp.put('s2', public.add_season('zz Summer 2099', 'a plan')->'row'->>'id');
select pg_temp.ok('2 a season without dates',
  (select starts_on is null and ends_on is null and plan = 'a plan' from public.seasons where id = pg_temp.get('s2')::uuid));
select pg_temp.ok('2 a blank name is refused', public.add_season('  ', '')->>'status' = 'invalid');
select pg_temp.ok('2 an end before the start is refused by add_season',
  public.add_season('zz Backwards', '', '2099-05-09', '2099-01-12')->>'status' = 'invalid');
select pg_temp.ok('2 and by the table itself',
  pg_temp.err($$ update public.seasons set starts_on = '2099-05-09', ends_on = '2099-01-12' where name = 'zz Summer 2099' $$) = '23514');

-- 3. set_season_dates changes them as one undoable action; the same dates write nothing.
select pg_temp.put('d', public.set_season_dates(pg_temp.get('s2')::uuid, '2099-06-01', null)::text);
select pg_temp.ok('3 dates saved',
  (select starts_on = '2099-06-01' and ends_on is null from public.seasons where id = pg_temp.get('s2')::uuid));
select pg_temp.ok('3 with an action id', (pg_temp.get('d')::jsonb->>'action_id') is not null);
select pg_temp.ok('3 the same dates again write nothing',
  public.set_season_dates(pg_temp.get('s2')::uuid, '2099-06-01', null)->'action_id' = 'null'::jsonb);
select pg_temp.ok('3 an end before the start is refused',
  public.set_season_dates(pg_temp.get('s2')::uuid, '2099-06-01', '2099-05-01')->>'status' = 'invalid');
select pg_temp.ok('3 an unknown season is not_found',
  public.set_season_dates(gen_random_uuid(), null, null)->>'status' = 'not_found');

select public.undo_action((pg_temp.get('d')::jsonb->>'action_id')::uuid);
select pg_temp.ok('3 Undo puts the old dates back',
  (select starts_on is null and ends_on is null from public.seasons where id = pg_temp.get('s2')::uuid));

-- 4. A closing review on a past season: updates aren't limited to the current one.
select pg_temp.ok('4 a review on an older season',
  public.add_season_note(pg_temp.get('s1')::uuid, '2099-05-09', 'Review', 'It went well.')->>'status' = 'saved');
select pg_temp.ok('4 saved with its label',
  exists (select 1 from public.season_notes where season_id = pg_temp.get('s1')::uuid and label = 'Review' and body = 'It went well.'));

-- 5. Nobody else can call the writes.
select pg_temp.ok('5 anon can''t start a season',
  not has_function_privilege('anon', 'public.add_season(text, text, date, date, text)', 'execute'));
select pg_temp.ok('5 anon can''t set dates',
  not has_function_privilege('anon', 'public.set_season_dates(uuid, date, date, text)', 'execute'));

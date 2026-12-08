-- Application statuses, Recommendations categories and the spending window
-- (20261208180000_statuses_categories_window). Category checks are deferred to commit;
-- pg_temp.at_commit runs a statement and then fires them, returning the SQLSTATE if either
-- fails (and undoing both), else null.

create function pg_temp.at_commit(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  set constraints all immediate;
  set constraints all deferred;
  return null;
exception when others then
  return sqlstate;
end $$;

-- ==== Application statuses ====
select pg_temp.ok('the 5 starting statuses are there, by key',
  (select count(*) from public.application_statuses
   where deleted_at is null and key in ('applied', 'oa', 'interview', 'offer', 'rejected')) = 5);
select pg_temp.ok('every live application''s status is in the list (any case)',
  not exists (select 1 from public.applications a where a.deleted_at is null and a.status = btrim(a.status) and a.status <> ''
              and char_length(a.status) <= 40
              and not exists (select 1 from public.application_statuses s where lower(s.name) = lower(a.status))));

select pg_temp.put('ghosted', public.add_application_status('  ZZ Ghosted  ')::text);
select pg_temp.put('ghosted_id', pg_temp.get('ghosted')::jsonb->'row'->>'id');
select pg_temp.ok('a new status is added trimmed, last in the list',
  (select name = 'ZZ Ghosted' and position = (select max(position) from public.application_statuses where deleted_at is null)
   from public.application_statuses where id = pg_temp.get('ghosted_id')::uuid));
select pg_temp.ok('adding one logs an action', pg_temp.get('ghosted')::jsonb->>'action_id' is not null);
select pg_temp.ok('the same status in any case is a conflict', public.add_application_status('zz GHOSTED')->>'status' = 'conflict');
select pg_temp.ok('a blank status is invalid', public.add_application_status(' ')->>'status' = 'invalid');

select pg_temp.put('app', public.save_application('ZZ Status Co', 'SWE', '2099-06-01', 'ZZ Ghosted', null)->'row'->>'id');
select pg_temp.put('app_gone', public.save_application('ZZ Status Co', 'PM', '2099-06-01', 'ZZ Ghosted', null)->'row'->>'id');
select public.delete_application(pg_temp.get('app_gone')::uuid);

select pg_temp.put('ren', public.rename_application_status(pg_temp.get('ghosted_id')::uuid, 'ZZ Silent')::text);
select pg_temp.ok('rename saves', pg_temp.get('ren')::jsonb->>'status' = 'saved');
select pg_temp.ok('rename moves live applications along',
  (select status from public.applications where id = pg_temp.get('app')::uuid) = 'ZZ Silent');
select pg_temp.ok('rename leaves deleted applications as they were',
  (select status from public.applications where id = pg_temp.get('app_gone')::uuid) = 'ZZ Ghosted');
select pg_temp.ok('rename lists the status action first, then one per application moved',
  jsonb_array_length(pg_temp.get('ren')::jsonb->'action_ids') = 2
  and pg_temp.get('ren')::jsonb->'action_ids'->>0 = pg_temp.get('ren')::jsonb->>'action_id');

select pg_temp.put('undo', public.undo_actions(
  array(select (e #>> '{}')::uuid from jsonb_array_elements(pg_temp.get('ren')::jsonb->'action_ids') e),
  (pg_temp.get('ren')::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('one Undo takes the rename back, status and applications',
  pg_temp.get('undo')::jsonb->>'status' = 'done'
  and (select name from public.application_statuses where id = pg_temp.get('ghosted_id')::uuid) = 'ZZ Ghosted'
  and (select status from public.applications where id = pg_temp.get('app')::uuid) = 'ZZ Ghosted');

-- A starting status written by its old name follows a rename.
select pg_temp.put('applied', (select id::text from public.application_statuses where key = 'applied'));
select public.rename_application_status(pg_temp.get('applied')::uuid, 'ZZ Submitted');
select pg_temp.ok('a new application saved as Applied gets the renamed status',
  (public.save_application('ZZ Status Co', 'Data', '2099-06-02', 'Applied', null)->'row'->>'status') = 'ZZ Submitted');
select pg_temp.ok('a status the list doesn''t have is kept as written',
  (public.save_application('ZZ Status Co', 'ML', '2099-06-02', 'ZZ Whatever', null)->'row'->>'status') = 'ZZ Whatever');
select pg_temp.ok('an update keeps the status it is given (Undo replays updates)',
  (public.update_application(pg_temp.get('app')::uuid, 'ZZ Status Co', 'SWE', '2099-06-01', 'Applied', null)->'row'->>'status') = 'Applied');
select pg_temp.ok('Applied cannot be removed', public.remove_application_status(pg_temp.get('applied')::uuid)->>'status' = 'protected');

select pg_temp.put('rm', public.remove_application_status(pg_temp.get('ghosted_id')::uuid)->>'action_id');
select pg_temp.ok('remove hides the status and keeps its applications',
  (select deleted_at is not null from public.application_statuses where id = pg_temp.get('ghosted_id')::uuid)
  and (select status from public.applications where id = pg_temp.get('app')::uuid) = 'Applied');
select pg_temp.ok('adding its name again brings the same one back',
  (public.add_application_status('zz ghosted')->'row'->>'id') = pg_temp.get('ghosted_id'));

select pg_temp.put('before', (select position::text from public.application_statuses where id = pg_temp.get('ghosted_id')::uuid));
select pg_temp.put('mv', public.move_application_status(pg_temp.get('ghosted_id')::uuid, -1)::text);
select pg_temp.ok('moving up swaps it with the one before',
  (select position from public.application_statuses where id = pg_temp.get('ghosted_id')::uuid) < pg_temp.get('before')::int
  and jsonb_array_length(pg_temp.get('mv')::jsonb->'action_ids') = 2);
select pg_temp.ok('statuses are undoable', public.undoable_table('application_statuses'));

-- ==== Recommendations categories ====
select pg_temp.ok('the 10 starting categories are there',
  (select count(*) from public.experience_categories where deleted_at is null) >= 10);

select pg_temp.put('games', public.add_experience_category('ZZ Games')::text);
select pg_temp.put('games_id', pg_temp.get('games')::jsonb->'row'->>'id');
select pg_temp.ok('a new category is added', pg_temp.get('games')::jsonb->>'status' = 'saved');
select pg_temp.put('item', public.add_experience('ZZ Outer Wilds', 'ZZ Games', 'Sam')->'row'->>'id');
select pg_temp.ok('a recommendation can use a new category', pg_temp.get('item') is not null);
select pg_temp.ok('a recommendation under a made-up category is refused',
  pg_temp.at_commit($$select public.add_experience('ZZ Junk', 'ZZ Not a category')$$) = '23514');

select pg_temp.put('eren', public.rename_experience_category(pg_temp.get('games_id')::uuid, 'ZZ Video games')::text);
select pg_temp.ok('rename moves recommendations along',
  (select category from public.life_experiences where id = pg_temp.get('item')::uuid) = 'ZZ Video games'
  and jsonb_array_length(pg_temp.get('eren')::jsonb->'action_ids') = 2);
select pg_temp.ok('...and passes the check at commit', pg_temp.at_commit('select 1') is null);
select pg_temp.ok('undoing a rename without its items is refused',
  pg_temp.at_commit(format('select public.undo_action(%L::uuid)', pg_temp.get('eren')::jsonb->>'action_id')) = '23514');

select public.remove_experience_category(pg_temp.get('games_id')::uuid);
select pg_temp.ok('an item under a removed category can still be edited',
  public.update_experience(pg_temp.get('item')::uuid, 'ZZ Outer Wilds 2', 'ZZ Video games', 'Sam', null, null)->>'status' = 'saved'
  and pg_temp.at_commit('select 1') is null);

-- The last live category stays.
update public.experience_categories set deleted_at = now() where deleted_at is null
  and id <> (select id from public.experience_categories where deleted_at is null order by position limit 1);
select pg_temp.ok('the last live category cannot be removed',
  public.remove_experience_category((select id from public.experience_categories where deleted_at is null))->>'status' = 'protected');
select pg_temp.ok('categories are undoable', public.undoable_table('experience_categories'));

-- ==== Spending window ====
select pg_temp.ok('the column defaults are the old values',
  (select column_default like '%2026-10-25%' from information_schema.columns where table_name = 'settings' and column_name = 'spending_since')
  and (select column_default = '30' from information_schema.columns where table_name = 'settings' and column_name = 'spending_rolling_days'));
select pg_temp.ok('set_spending_window saves', public.set_spending_window('2026-01-01', 7)->>'status' = 'saved');
select pg_temp.ok('...both values', (select spending_since = '2026-01-01' and spending_rolling_days = 7 from public.settings where id = 1));
select pg_temp.ok('the same values are unchanged', public.set_spending_window('2026-01-01', 7)->>'status' = 'unchanged');
select pg_temp.ok('0 days is invalid', public.set_spending_window('2026-01-01', 0)->>'status' = 'invalid');
select pg_temp.ok('no start day is invalid', public.set_spending_window(null, 30)->>'status' = 'invalid');
select pg_temp.ok('the column refuses a window over a year',
  pg_temp.at_commit('update public.settings set spending_rolling_days = 400 where id = 1') = '23514');

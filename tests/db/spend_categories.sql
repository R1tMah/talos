-- Spending categories (20261208160000_spend_categories): the owner's own list, every write
-- undoable; rename moves entries along, remove keeps them, and junk names are rejected.
-- Category checks are deferred to commit. This file never commits, so pg_temp.at_commit runs
-- a statement and then fires the checks, returning the SQLSTATE if either fails (and
-- undoing both), else null.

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

select pg_temp.ok('the 8 starting categories are there, by key',
  (select count(*) from public.spend_categories
   where deleted_at is null and key in ('food', 'groceries', 'transport', 'shopping', 'entertainment', 'school', 'health', 'other')) = 8);

-- ---- Add ----
select pg_temp.put('coffee', public.add_spend_category('  ZZ Coffee  ')::text);
select pg_temp.put('coffee_id', pg_temp.get('coffee')::jsonb->'row'->>'id');
select pg_temp.ok('a new category is added trimmed, last in the list',
  (select name = 'ZZ Coffee' and position = (select max(position) from public.spend_categories where deleted_at is null)
   from public.spend_categories where id = pg_temp.get('coffee_id')::uuid));
select pg_temp.ok('adding one logs an action', pg_temp.get('coffee')::jsonb->>'action_id' is not null);
select pg_temp.ok('the same name in any case is a conflict', public.add_spend_category('zz COFFEE')->>'status' = 'conflict');
select pg_temp.ok('a blank name is invalid', public.add_spend_category('   ')->>'status' = 'invalid');
select pg_temp.ok('an over-long name is invalid', public.add_spend_category(repeat('z', 41))->>'status' = 'invalid');

-- ---- Entries must name a category ----
select pg_temp.put('s', public.log_spending('2099-11-01', 4.50, 'zz latte', 'ZZ Coffee')->'row'->>'id');
select pg_temp.ok('spending can use a new category', pg_temp.get('s') is not null);
select pg_temp.ok('spending under a made-up category is refused',
  pg_temp.at_commit($$select public.log_spending('2099-11-01', 4.50, 'zz latte', 'ZZ Not a category')$$) = '23514');
select pg_temp.ok('a saved spending under a made-up category is refused',
  pg_temp.at_commit($$select public.save_saved_spend('ZZ Junk saved', '{}', 3, 'ZZ Not a category')$$) = '23514');
select pg_temp.put('saved', public.save_saved_spend('ZZ Saved latte', '{}', 4.5, 'ZZ Coffee')->'row'->>'id');
select pg_temp.ok('a saved spending can use a new category', pg_temp.get('saved') is not null);
select pg_temp.put('gone', public.log_spending('2099-11-02', 3, 'zz old latte', 'ZZ Coffee')->'row'->>'id');
select public.delete_spending(pg_temp.get('gone')::uuid);

-- ---- Rename ----
select pg_temp.put('ren', public.rename_spend_category(pg_temp.get('coffee_id')::uuid, 'ZZ Cafe')::text);
select pg_temp.ok('rename saves', pg_temp.get('ren')::jsonb->>'status' = 'saved');
select pg_temp.ok('rename moves the spending along',
  (select category from public.spending where id = pg_temp.get('s')::uuid) = 'ZZ Cafe');
select pg_temp.ok('rename moves the saved spending along',
  (select category from public.saved_spends where id = pg_temp.get('saved')::uuid) = 'ZZ Cafe');
select pg_temp.ok('rename leaves deleted entries as they were',
  (select category from public.spending where id = pg_temp.get('gone')::uuid) = 'ZZ Coffee');
select pg_temp.ok('rename lists the category action first, then one per entry moved',
  jsonb_array_length(pg_temp.get('ren')::jsonb->'action_ids') = 3
  and pg_temp.get('ren')::jsonb->'action_ids'->>0 = pg_temp.get('ren')::jsonb->>'action_id');
select pg_temp.ok('renaming to another live name (any case) is a conflict',
  public.rename_spend_category(pg_temp.get('coffee_id')::uuid, 'groceries')->>'status' = 'conflict');
select pg_temp.ok('renaming to its own name is unchanged',
  public.rename_spend_category(pg_temp.get('coffee_id')::uuid, 'ZZ Cafe')->>'status' = 'unchanged');

-- Undo as the app runs it: the category first, then the entries newest first.
select pg_temp.put('ids', (select jsonb_agg(x order by o)::text from (
  select (pg_temp.get('ren')::jsonb->'action_ids'->>0)::uuid as x, 0 as o
  union all
  select (e #>> '{}')::uuid, 1000 - n from jsonb_array_elements(pg_temp.get('ren')::jsonb->'action_ids') with ordinality t(e, n) where n > 1) q));
select pg_temp.put('undo', public.undo_actions(array(select (jsonb_array_elements_text(pg_temp.get('ids')::jsonb))::uuid),
  (pg_temp.get('ren')::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('one Undo takes the rename back', pg_temp.get('undo')::jsonb->>'status' = 'done');
select pg_temp.ok('...the category, the spending and the saved spending',
  (select name from public.spend_categories where id = pg_temp.get('coffee_id')::uuid) = 'ZZ Coffee'
  and (select category from public.spending where id = pg_temp.get('s')::uuid) = 'ZZ Coffee'
  and (select category from public.saved_spends where id = pg_temp.get('saved')::uuid) = 'ZZ Coffee');

-- Redo as the app runs it: the reverse order, so the entries move before the category does.
-- The check waits for commit, so the order doesn't matter.
select pg_temp.put('redo', public.undo_actions(
  array(select (e #>> '{}')::uuid from jsonb_array_elements(pg_temp.get('undo')::jsonb->'redo_ids') with ordinality t(e, n) order by n desc),
  (select (e #>> '{}')::uuid from jsonb_array_elements(pg_temp.get('undo')::jsonb->'redo_ids') with ordinality t(e, n) order by n limit 1))::text);
select pg_temp.ok('Redo puts the rename back', pg_temp.get('redo')::jsonb->>'status' = 'done'
  and (select category from public.spending where id = pg_temp.get('s')::uuid) = 'ZZ Cafe');
select pg_temp.ok('...and every entry still names a category at commit', pg_temp.at_commit('select 1') is null);

-- Undoing only the category's rename would leave its entries naming nothing: refused.
select pg_temp.put('ren2', public.rename_spend_category(pg_temp.get('coffee_id')::uuid, 'ZZ Espresso')::text);
select pg_temp.ok('undoing a rename without its entries is refused',
  pg_temp.at_commit(format('select public.undo_action(%L::uuid)', pg_temp.get('ren2')::jsonb->>'action_id')) = '23514');
select pg_temp.ok('...and changes nothing', (select name from public.spend_categories where id = pg_temp.get('coffee_id')::uuid) = 'ZZ Espresso');

-- ---- Remove ----
select pg_temp.put('rm', public.remove_spend_category(pg_temp.get('coffee_id')::uuid)->>'action_id');
select pg_temp.ok('remove hides the category',
  (select deleted_at is not null from public.spend_categories where id = pg_temp.get('coffee_id')::uuid));
select pg_temp.ok('remove keeps its entries under it',
  (select category from public.spending where id = pg_temp.get('s')::uuid) = 'ZZ Espresso'
  and (select category from public.saved_spends where id = pg_temp.get('saved')::uuid) = 'ZZ Espresso');
select pg_temp.ok('an entry under a removed category can still be edited',
  public.update_spending(pg_temp.get('s')::uuid, '2099-11-01', 5, 'zz latte', 'ZZ Espresso', null)->>'status' = 'saved');
select public.undo_action(pg_temp.get('rm')::uuid);
select pg_temp.ok('undo brings it back', (select deleted_at is null from public.spend_categories where id = pg_temp.get('coffee_id')::uuid));
select public.remove_spend_category(pg_temp.get('coffee_id')::uuid);
select pg_temp.ok('adding its name again brings the same one back, named as stored',
  (public.add_spend_category('zz espresso')->'row'->>'id') = pg_temp.get('coffee_id')
  and (select name from public.spend_categories where id = pg_temp.get('coffee_id')::uuid) = 'ZZ Espresso');

-- ---- Other ----
select pg_temp.put('other', (select id::text from public.spend_categories where key = 'other'));
select pg_temp.ok('Other cannot be renamed', public.rename_spend_category(pg_temp.get('other')::uuid, 'ZZ Misc')->>'status' = 'protected');
select pg_temp.ok('Other cannot be removed', public.remove_spend_category(pg_temp.get('other')::uuid)->>'status' = 'protected');

-- ---- Reorder ----
select pg_temp.put('before', (select position::text from public.spend_categories where id = pg_temp.get('coffee_id')::uuid));
select pg_temp.put('mv', public.move_spend_category(pg_temp.get('coffee_id')::uuid, -1)::text);
select pg_temp.ok('moving up swaps it with the one before',
  (select position from public.spend_categories where id = pg_temp.get('coffee_id')::uuid) < pg_temp.get('before')::int
  and jsonb_array_length(pg_temp.get('mv')::jsonb->'action_ids') = 2);
select pg_temp.ok('moving the last one down is unchanged',
  public.move_spend_category((select id from public.spend_categories where deleted_at is null order by position desc, id desc limit 1), 1)->>'status' = 'unchanged');

-- ---- A priced meal's spending follows the food category ----
select pg_temp.put('food', (select id::text from public.spend_categories where key = 'food'));
select public.rename_spend_category(pg_temp.get('food')::uuid, 'ZZ Eats');
select pg_temp.ok('the food category is found by key after a rename', public.spend_category_for('food') = 'ZZ Eats');
insert into public.saved_meals (name, portion_unit, calories, protein_g, price) values ('ZZ Priced bowl', 'bowl', 600, 40, 12)
returning pg_temp.put('meal', id::text);
select pg_temp.ok('a priced meal logs its spending under the renamed food category',
  (public.log_saved_meal('2099-11-03', pg_temp.get('meal')::uuid)->'spending'->>'category') = 'ZZ Eats');
select public.remove_spend_category(pg_temp.get('food')::uuid);
select pg_temp.ok('...and is Other once removed', public.spend_category_for('food') = 'Other');

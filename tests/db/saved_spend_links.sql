-- Saved meals linked to saved spendings (20261201100000_saved_spend_links): logging either
-- logs both, one Undo takes both back, one live link per meal, the link replaces the
-- meal's price, and deleting either side (then Undo) keeps the link.

select pg_temp.put('meal', public.save_meal('ZZ Link bowl', '{}', 'bowl', 900, 50, null, null, 'manual', 12)->'row'->>'id');
select pg_temp.put('chip', public.save_saved_spend('ZZ Link chipotle', '{}', 14.5, 'Food & drink', 'manual', pg_temp.get('meal')::uuid)->'row'->>'id');
select pg_temp.ok('a saved spending saves linked to a meal',
  (select meal_id from public.saved_spends where id = pg_temp.get('chip')::uuid) = pg_temp.get('meal')::uuid);

-- Logging the saved spending logs the meal too.
select pg_temp.put('log', public.log_saved_spend('2099-04-04', pg_temp.get('chip')::uuid, 2)::text);
select pg_temp.ok('logging the saved spending also logs the meal, count = portions',
  exists (select 1 from public.food_log where id = (pg_temp.get('log')::jsonb->'food'->>'id')::uuid
          and saved_meal_name = 'ZZ Link bowl' and amount = 2 and calories = 1800 and logical_date = '2099-04-04'));
select pg_temp.ok('its spending is linked to that food entry, amount × count',
  exists (select 1 from public.spending where id = (pg_temp.get('log')::jsonb->'row'->>'id')::uuid
          and food_log_id = (pg_temp.get('log')::jsonb->'food'->>'id')::uuid and amount = 29 and what = 'ZZ Link chipotle'));
select pg_temp.ok('action_id is the food entry''s',
  pg_temp.get('log')::jsonb->>'action_id' = pg_temp.get('log')::jsonb->>'food_action_id');
select pg_temp.ok('the meal logged no spending of its own (no price entry)',
  (select count(*) from public.spending where food_log_id = (pg_temp.get('log')::jsonb->'food'->>'id')::uuid) = 1);
select public.undo_action((pg_temp.get('log')::jsonb->>'action_id')::uuid);
select pg_temp.ok('one Undo removes the food entry and the spending',
  (select deleted_at is not null from public.food_log where id = (pg_temp.get('log')::jsonb->'food'->>'id')::uuid)
  and (select deleted_at is not null from public.spending where id = (pg_temp.get('log')::jsonb->'row'->>'id')::uuid));

-- Logging the meal logs the saved spending, in place of the price.
select pg_temp.put('meal_log', public.log_saved_meal('2099-04-04', pg_temp.get('meal')::uuid, 1)::text);
select pg_temp.ok('logging the meal logs the linked saved spending, not the price',
  (pg_temp.get('meal_log')::jsonb->'spending'->>'amount')::numeric = 14.5
  and pg_temp.get('meal_log')::jsonb->'spending'->>'what' = 'ZZ Link chipotle'
  and (pg_temp.get('meal_log')::jsonb->'spending'->>'food_log_id') = (pg_temp.get('meal_log')::jsonb->'row'->>'id'));
select public.undo_action((pg_temp.get('meal_log')::jsonb->>'action_id')::uuid);
select pg_temp.ok('and its Undo removes both',
  (select deleted_at is not null from public.spending where id = (pg_temp.get('meal_log')::jsonb->'spending'->>'id')::uuid));
select pg_temp.ok('p_spend false still logs no spending',
  public.log_saved_meal('2099-04-04', pg_temp.get('meal')::uuid, 1, 'manual', '[]', false)->'spending' = 'null'::jsonb);

-- A linked saved spending with no amount.
select pg_temp.put('meal2', public.save_meal('ZZ Link smoothie', '{}', 'cup', 300, 20)->'row'->>'id');
select pg_temp.put('bar', public.save_saved_spend('ZZ Link smoothie bar', '{}', null, 'Food & drink', 'manual', pg_temp.get('meal2')::uuid)->'row'->>'id');
select pg_temp.ok('the meal with no amount given logs the food alone and says so',
  (select r->'spending' = 'null'::jsonb and r->'spend_missing'->>'name' = 'ZZ Link smoothie bar'
   from (select public.log_saved_meal('2099-04-04', pg_temp.get('meal2')::uuid, 1) r) x));
select pg_temp.ok('with p_spend_amount it logs amount × portions',
  (public.log_saved_meal('2099-04-04', pg_temp.get('meal2')::uuid, 2, 'manual', '[]', true, 6.5)->'spending'->>'amount')::numeric = 13);
select pg_temp.ok('the saved spending side asks first and logs nothing',
  public.log_saved_spend('2099-04-04', pg_temp.get('bar')::uuid)->>'status' = 'missing_amount');

-- One live link per meal: linking takes it from the other, as one more action.
select pg_temp.put('steal', public.update_saved_spend(pg_temp.get('bar')::uuid, 'ZZ Link smoothie bar', '{}', null, 'Food & drink', 'manual',
  pg_temp.get('meal')::uuid, true)::text);
select pg_temp.ok('linking a taken meal moves the link',
  (select meal_id from public.saved_spends where id = pg_temp.get('bar')::uuid) = pg_temp.get('meal')::uuid
  and (select meal_id from public.saved_spends where id = pg_temp.get('chip')::uuid) is null
  and jsonb_array_length(pg_temp.get('steal')::jsonb->'action_ids') = 2);
select public.undo_action((pg_temp.get('steal')::jsonb->'action_ids'->>1)::uuid);
select public.undo_action((pg_temp.get('steal')::jsonb->'action_ids'->>0)::uuid);
select pg_temp.ok('undoing both actions puts both links back',
  (select meal_id from public.saved_spends where id = pg_temp.get('bar')::uuid) = pg_temp.get('meal2')::uuid
  and (select meal_id from public.saved_spends where id = pg_temp.get('chip')::uuid) = pg_temp.get('meal')::uuid);
select pg_temp.ok('update_saved_spend without p_set_meal keeps the link',
  public.update_saved_spend(pg_temp.get('chip')::uuid, 'ZZ Link chipotle', '{}', 15, 'Food & drink')->'row'->>'meal_id' = pg_temp.get('meal'));

-- From the meal's side.
select pg_temp.ok('set_meal_spend with the current one is unchanged',
  public.set_meal_spend(pg_temp.get('meal')::uuid, pg_temp.get('chip')::uuid)->>'status' = 'unchanged');
select pg_temp.put('unlink', public.set_meal_spend(pg_temp.get('meal')::uuid, null)->>'action_id');
select pg_temp.ok('null unlinks it, and the price applies again',
  (select meal_id from public.saved_spends where id = pg_temp.get('chip')::uuid) is null
  and (public.log_saved_meal('2099-04-04', pg_temp.get('meal')::uuid, 1)->'spending'->>'amount')::numeric = 12);
select public.undo_action(pg_temp.get('unlink')::uuid);
select pg_temp.ok('Undo links it again',
  (select meal_id from public.saved_spends where id = pg_temp.get('chip')::uuid) = pg_temp.get('meal')::uuid);

-- Deleting either side.
select pg_temp.put('del_meal', public.delete_meal(pg_temp.get('meal')::uuid)->>'action_id');
select pg_temp.ok('with its meal deleted, the saved spending logs spending alone',
  (select r->'food' = 'null'::jsonb and (r->'row'->>'food_log_id') is null
   from (select public.log_saved_spend('2099-04-04', pg_temp.get('chip')::uuid) r) x));
select public.undo_action(pg_temp.get('del_meal')::uuid);
select pg_temp.ok('undoing the meal''s delete brings the link back',
  public.log_saved_spend('2099-04-04', pg_temp.get('chip')::uuid)->'food' <> 'null'::jsonb);

select pg_temp.put('del_spend', public.delete_saved_spend(pg_temp.get('chip')::uuid)->>'action_id');
select pg_temp.ok('with its saved spending deleted, the meal logs its price again',
  (public.log_saved_meal('2099-04-04', pg_temp.get('meal')::uuid, 1)->'spending'->>'amount')::numeric = 12);
select public.undo_action(pg_temp.get('del_spend')::uuid);
select pg_temp.ok('undoing the delete brings the link back',
  (public.log_saved_meal('2099-04-04', pg_temp.get('meal')::uuid, 1)->'spending'->>'what') = 'ZZ Link chipotle');

-- A deleted saved spending can't come back onto a meal another one has taken since.
select pg_temp.put('del_spend2', public.delete_saved_spend(pg_temp.get('chip')::uuid)->>'action_id');
select public.update_saved_spend(pg_temp.get('bar')::uuid, 'ZZ Link smoothie bar', '{}', null, 'Food & drink', 'manual', pg_temp.get('meal')::uuid, true);
select pg_temp.ok('its Undo then reports a conflict rather than two links',
  public.undo_action(pg_temp.get('del_spend2')::uuid)->>'status' = 'conflict');

-- One Undo for several actions: all or none.
select pg_temp.put('meal3', public.save_meal('ZZ Link wrap', '{}', 'wrap', 500, 30, null, null, 'manual', 9)->'row'->>'id');
select pg_temp.put('wrapspot', public.save_saved_spend('ZZ Link wrap spot', '{}', null, 'Food & drink')->'row'->>'id');
select pg_temp.put('offer', public.set_meal_spend(pg_temp.get('meal3')::uuid, pg_temp.get('wrapspot')::uuid, 'manual', 9)::text);
select pg_temp.ok('set_meal_spend with p_amount_if_blank fills a blank amount and links it',
  (select amount = 9 and meal_id = pg_temp.get('meal3')::uuid from public.saved_spends where id = pg_temp.get('wrapspot')::uuid));
select pg_temp.ok('the meal reports its spending as from the link',
  public.log_saved_meal('2099-04-04', pg_temp.get('meal3')::uuid, 1)->>'spend_source' = 'link');
select pg_temp.put('steal2', public.update_saved_spend(pg_temp.get('bar')::uuid, 'ZZ Link smoothie bar', '{}', null, 'Food & drink', 'manual',
  pg_temp.get('meal3')::uuid, true)::text);
select pg_temp.put('grp', public.undo_actions(
  array[(pg_temp.get('steal2')::jsonb->'action_ids'->>1)::uuid, (pg_temp.get('steal2')::jsonb->'action_ids'->>0)::uuid],
  (pg_temp.get('steal2')::jsonb->'action_ids'->>1)::uuid)::text);
select pg_temp.ok('undo_actions reverts the whole move and returns its redo ids',
  pg_temp.get('grp')::jsonb->>'status' = 'done' and jsonb_array_length(pg_temp.get('grp')::jsonb->'redo_ids') = 2
  and (select meal_id from public.saved_spends where id = pg_temp.get('wrapspot')::uuid) = pg_temp.get('meal3')::uuid);
select public.undo_actions(array[(pg_temp.get('grp')::jsonb->'redo_ids'->>1)::uuid, (pg_temp.get('grp')::jsonb->'redo_ids'->>0)::uuid],
  (pg_temp.get('grp')::jsonb->'redo_ids'->>0)::uuid);
select pg_temp.ok('and redoing them in reverse moves it again',
  (select meal_id from public.saved_spends where id = pg_temp.get('bar')::uuid) = pg_temp.get('meal3')::uuid
  and (select meal_id from public.saved_spends where id = pg_temp.get('wrapspot')::uuid) is null);
select pg_temp.ok('a group with an action that can''t be undone undoes none of it',
  public.undo_actions(array[(pg_temp.get('steal2')::jsonb->'action_ids'->>1)::uuid, gen_random_uuid()], gen_random_uuid())->>'status' in ('failed', 'conflict')
  and (select meal_id from public.saved_spends where id = pg_temp.get('bar')::uuid) = pg_temp.get('meal3')::uuid);

-- The app's callers ask first: nothing is written when the linked amount is missing.
select pg_temp.put('before_n', (select count(*) from public.food_log where saved_meal_name = 'ZZ Link wrap')::text);
update public.saved_spends set amount = null where id = pg_temp.get('wrapspot')::uuid;
select public.set_meal_spend(pg_temp.get('meal3')::uuid, pg_temp.get('wrapspot')::uuid);
select pg_temp.ok('p_require_amount returns missing_amount and writes nothing',
  public.log_saved_meal('2099-04-04', pg_temp.get('meal3')::uuid, 1, 'manual', '[]', true, null, true)->>'status' = 'missing_amount'
  and (select count(*) from public.food_log where saved_meal_name = 'ZZ Link wrap')::text = pg_temp.get('before_n'));
select pg_temp.ok('undo_actions refuses a null id',
  public.undo_actions(array[null::uuid], null)->>'status' = 'failed');
select pg_temp.ok('an amount typed for one saved spending is not applied once the meal links to another',
  public.log_saved_meal('2099-04-04', pg_temp.get('meal3')::uuid, 1, 'manual', '[]', true, 7, true, pg_temp.get('bar')::uuid)->>'status' = 'link_changed'
  and (select count(*) from public.food_log where saved_meal_name = 'ZZ Link wrap')::text = pg_temp.get('before_n'));
select pg_temp.ok('and is applied while the link is still that one',
  (public.log_saved_meal('2099-04-04', pg_temp.get('meal3')::uuid, 1, 'manual', '[]', true, 7, true, pg_temp.get('wrapspot')::uuid)->'spending'->>'amount')::numeric = 7);

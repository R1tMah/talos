-- Undo and Redo never remove a saved food a live saved meal uses (20261201100000_undo_food_in_meal).

select pg_temp.put('food', public.save_food('ZZ undo food', 1, 'serving', 100, 5)::text);
select pg_temp.put('food_id', (pg_temp.get('food'))::jsonb->'row'->>'id');
select pg_temp.put('meal', public.save_meal('ZZ undo meal', '{}', 'bowl', 500, 30)->'row'->>'id');
select public.set_meal_items(pg_temp.get('meal')::uuid, jsonb_build_array(jsonb_build_object('food_id', pg_temp.get('food_id'), 'servings', 1)));

-- Undo of the food's add while the meal lists it: refused, with the meal named.
select pg_temp.put('undo', public.undo_action(((pg_temp.get('food'))::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('undo of a food a live meal uses returns conflict, food_in_meal',
  (pg_temp.get('undo'))::jsonb->>'status' = 'conflict' and (pg_temp.get('undo'))::jsonb->>'detail' = 'food_in_meal',
  pg_temp.get('undo'));
select pg_temp.ok('the conflict names the meal',
  (pg_temp.get('undo'))::jsonb->'meals' = '["ZZ undo meal"]'::jsonb, pg_temp.get('undo'));
select pg_temp.ok('the food is still live',
  (select deleted_at is null from public.foods where id = pg_temp.get('food_id')::uuid));
select pg_temp.ok('the refused undo wrote no action and left the add undoable',
  (select undone_at is null from public.actions where id = ((pg_temp.get('food'))::jsonb->>'action_id')::uuid)
  and not exists (select 1 from public.actions where reverts = ((pg_temp.get('food'))::jsonb->>'action_id')::uuid));

-- Redo of a delete_food (undo the undo) after the food went into a meal: refused the same way.
select pg_temp.put('food2', public.save_food('ZZ undo food two', 1, 'serving', 50, 2)->'row'->>'id');
select pg_temp.put('del2', public.delete_food(pg_temp.get('food2')::uuid)->>'action_id');
select pg_temp.put('undo_del2', public.undo_action(pg_temp.get('del2')::uuid)->>'redo_id');
select public.set_meal_items(pg_temp.get('meal')::uuid, jsonb_build_array(
  jsonb_build_object('food_id', pg_temp.get('food_id'), 'servings', 1),
  jsonb_build_object('food_id', pg_temp.get('food2'), 'servings', 1)));
select pg_temp.ok('redo of a delete onto a food a live meal uses returns food_in_meal',
  public.undo_action(pg_temp.get('undo_del2')::uuid)->>'detail' = 'food_in_meal');
select pg_temp.ok('that food is still live',
  (select deleted_at is null from public.foods where id = pg_temp.get('food2')::uuid));

-- Undo of an edit that leaves the food live is unaffected.
select pg_temp.put('food3', public.save_food('ZZ undo food three', 1, 'serving', 80, 3)->'row'->>'id');
select public.set_meal_items(pg_temp.get('meal')::uuid, jsonb_build_array(jsonb_build_object('food_id', pg_temp.get('food3'), 'servings', 1)));
select pg_temp.put('upd3', public.update_food(pg_temp.get('food3')::uuid, 'ZZ undo food three', 1, 'serving', 90, 3, '{}')->>'action_id');
select pg_temp.ok('undo of an edit to a food a meal uses still works',
  public.undo_action(pg_temp.get('upd3')::uuid)->>'status' = 'done');

-- Once the meal is deleted, nothing live uses the first food: its Undo goes through.
select public.delete_meal(pg_temp.get('meal')::uuid);
select pg_temp.put('undo_free', public.undo_action(((pg_temp.get('food'))::jsonb->>'action_id')::uuid)::text);
select pg_temp.ok('undo of a food no live meal uses still works', (pg_temp.get('undo_free'))::jsonb->>'status' = 'done', pg_temp.get('undo_free'));
-- A separate statement, so it sees what the undo wrote.
select pg_temp.ok('that food is now deleted',
  (select deleted_at is not null from public.foods where id = pg_temp.get('food_id')::uuid));

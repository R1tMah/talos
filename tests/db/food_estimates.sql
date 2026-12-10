-- Food estimates (20261130130000_food_estimates): the estimate columns, log_food_estimate,
-- the spending link on log_spending, and Undo across both. Runs only once the migration
-- is applied.

-- Other writes leave the estimate columns at their defaults.
select pg_temp.put('typed', public.log_food(p_date => '2099-09-01', p_description => 'zz typed', p_calories => 500, p_protein_g => 40)->'row'->>'id');
select pg_temp.ok('a typed entry is not an estimate and has no range',
  exists (select 1 from public.food_log where id = pg_temp.get('typed')::uuid and not is_estimate
          and calories_low is null and calories_high is null and protein_low is null and protein_high is null));

-- A confirmed estimate: midpoint shown, range kept, its own action.
select pg_temp.put('est', public.log_food_estimate('2099-09-01', '  zz pasta  ', 700, 950, 25, 36, 'mcp:log_food')::text);
select pg_temp.put('est_id', pg_temp.get('est')::jsonb->'row'->>'id');
select pg_temp.ok('an estimate saves the midpoint with the range and is_estimate',
  exists (select 1 from public.food_log where id = pg_temp.get('est_id')::uuid and is_estimate and source = 'photo_estimate'
          and description = 'zz pasta' and calories = 825 and protein_g = 30.5
          and calories_low = 700 and calories_high = 950 and protein_low = 25 and protein_high = 36),
  (select format('%s cal %s p', calories, protein_g) from public.food_log where id = pg_temp.get('est_id')::uuid));
select pg_temp.ok('the estimate logs an actions row with the caller''s tool name',
  exists (select 1 from public.actions where id = (pg_temp.get('est')::jsonb->>'action_id')::uuid
          and tool = 'mcp:log_food' and table_name = 'food_log' and row_id = pg_temp.get('est_id')::uuid and before is null));
select pg_temp.ok('the estimate counts in daily totals at its midpoint',
  exists (select 1 from public.daily_totals where logical_date = '2099-09-01' and calories = 1325 and protein_g = 70.5 and entries = 2));

-- Bad ranges are refused by the database too.
select pg_temp.ok('a range with low above high is refused',
  pg_temp.err($$select public.log_food_estimate('2099-09-01', 'x', 900, 700, 25, 36)$$) = '23514');
select pg_temp.ok('a negative or missing range end is refused',
  pg_temp.err($$select public.log_food_estimate('2099-09-01', 'x', -10, 700, 25, 36)$$) = '23514'
  and pg_temp.err($$select public.log_food_estimate('2099-09-01', 'x', null, 700, 25, 36)$$) is not null);
select pg_temp.ok('an estimate with no description is refused',
  pg_temp.err($$select public.log_food_estimate('2099-09-01', '  ', 100, 200, 5, 10)$$) is not null);
select pg_temp.ok('a range without is_estimate is refused',
  pg_temp.err(format($$update public.food_log set calories_low = 1, calories_high = 2, protein_low = 1, protein_high = 2 where id = %L$$, pg_temp.get('typed'))) = '23514');

-- Undo of the estimate soft-deletes it; redo brings it back.
select pg_temp.put('est_undo', public.undo_action((pg_temp.get('est')::jsonb->>'action_id')::uuid)->>'redo_id');
select pg_temp.ok('undoing the estimate soft-deletes it',
  exists (select 1 from public.food_log where id = pg_temp.get('est_id')::uuid and deleted_at is not null));
select public.undo_action(pg_temp.get('est_undo')::uuid);
select pg_temp.ok('redoing it brings it back with its range',
  exists (select 1 from public.food_log where id = pg_temp.get('est_id')::uuid and deleted_at is null and calories_low = 700));

-- log_spending: unchanged without p_food_log_id, linked with it.
select pg_temp.put('plain', public.log_spending('2099-09-01', 3, 'zz gum', 'Other')::text);
select pg_temp.ok('log_spending without a food entry is unlinked, as before',
  (select food_log_id from public.spending where id = (pg_temp.get('plain')::jsonb->'row'->>'id')::uuid) is null);
select pg_temp.put('food', public.log_food(p_date => '2099-09-02', p_description => 'zz ramen', p_calories => 900, p_protein_g => 35, p_tool => 'mcp:log_food')::text);
select pg_temp.put('spend', public.log_spending(p_date => '2099-09-02', p_amount => 16.50, p_what => 'zz ramen', p_category => 'Food & drink',
  p_tool => 'mcp:log_food', p_food_log_id => (pg_temp.get('food')::jsonb->'row'->>'id')::uuid)::text);
select pg_temp.ok('a price logged with p_food_log_id is linked to the food entry',
  exists (select 1 from public.spending where id = (pg_temp.get('spend')::jsonb->'row'->>'id')::uuid
          and food_log_id = (pg_temp.get('food')::jsonb->'row'->>'id')::uuid and amount = 16.50));

-- Undo on the food row's action also removes the linked price (food_log_sync_spending).
select pg_temp.put('food_undo', public.undo_action((pg_temp.get('food')::jsonb->>'action_id')::uuid)->>'redo_id');
select pg_temp.ok('undoing the food entry removes its linked spending',
  exists (select 1 from public.spending where id = (pg_temp.get('spend')::jsonb->'row'->>'id')::uuid and deleted_at is not null));
select public.undo_action(pg_temp.get('food_undo')::uuid);
select pg_temp.ok('redoing it brings the spending back',
  exists (select 1 from public.spending where id = (pg_temp.get('spend')::jsonb->'row'->>'id')::uuid and deleted_at is null));

-- Linked spending only goes on a live food entry, on that entry's own day.
select pg_temp.put('moved', public.log_food(p_date => '2099-09-03', p_description => 'zz moved', p_calories => 100, p_protein_g => 5)->'row'->>'id');
select public.update_food_entry(pg_temp.get('moved')::uuid, '2099-09-04', 'zz moved', 100, 5, null, null);
select pg_temp.ok('a linked price takes the food entry''s day, not the one passed',
  (public.log_spending(p_date => '2099-09-03', p_amount => 5, p_what => 'zz moved', p_food_log_id => pg_temp.get('moved')::uuid)->'row'->>'logical_date') = '2099-09-04');
select public.delete_food_entry(pg_temp.get('moved')::uuid);
select pg_temp.ok('a price for a deleted food entry is not logged',
  (public.log_spending(p_date => '2099-09-04', p_amount => 5, p_what => 'zz moved', p_food_log_id => pg_temp.get('moved')::uuid)->>'status') = 'not_found'
  and (select count(*) from public.spending where food_log_id = pg_temp.get('moved')::uuid and deleted_at is null) = 0);

-- Older food actions still undo: their logged rows were given all five new keys.
select pg_temp.ok('no food action is missing any of the estimate keys',
  not exists (select 1 from public.actions where table_name = 'food_log'
              and ((before is not null and not before ?& array['is_estimate', 'calories_low', 'calories_high', 'protein_low', 'protein_high'])
                or (after is not null and not after ?& array['is_estimate', 'calories_low', 'calories_high', 'protein_low', 'protein_high']))));
-- And an action logged before the migration, as the backfill left it, still undoes:
-- the oldest food insert whose row is unchanged since compares equal to the live row. user_id
-- is left out: rows gained it in 20261211100000, older snapshots lack it, and Undo ignores it.
select pg_temp.ok('an older, unchanged food entry''s action matches its live row (so Undo is no conflict)',
  not exists (
    select 1 from public.actions a join public.food_log f on f.id = a.row_id
    where a.table_name = 'food_log' and a.before is null and a.undone_at is null
      and a.created_at < (select min(created_at) from public.actions where tool = 'mcp:log_food')
      and f.deleted_at is null
      and not exists (select 1 from public.actions b where b.row_id = a.row_id and b.created_at > a.created_at)
      and (to_jsonb(f) - 'user_id') is distinct from (a.after - 'user_id')));

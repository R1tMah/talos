-- Undo and Redo keep one live weight per day (20261130150000_undo_weight_day).

-- Log 164, Undo it, log 166 on the same day: Redo of 164 is refused, and 166 stays the only live weight.
select pg_temp.put('a', public.save_weight('2099-09-01', 164.0)::text);
select pg_temp.put('undo_a', public.undo_action(((pg_temp.get('a'))::jsonb->>'action_id')::uuid)->>'redo_id');
select public.save_weight('2099-09-01', 166.0);
select pg_temp.put('redo', public.undo_action(pg_temp.get('undo_a')::uuid)::text);
select pg_temp.ok('redo onto a day that has another weight returns conflict, day_taken',
  (pg_temp.get('redo'))::jsonb->>'status' = 'conflict' and (pg_temp.get('redo'))::jsonb->>'detail' = 'day_taken',
  pg_temp.get('redo'));
select pg_temp.ok('the day still has one live weight, 166',
  (select count(*) = 1 and min(weight_lb) = 166.0 from public.weights where logical_date = '2099-09-01' and deleted_at is null));
select pg_temp.ok('the refused redo wrote no action and left the undo in place',
  (select undone_at is null from public.actions where id = pg_temp.get('undo_a')::uuid));

-- Undo of a delete onto a day that has another weight is refused the same way.
select pg_temp.put('b', public.save_weight('2099-09-02', 170.0)->'row'->>'id');
select pg_temp.put('del_b', public.delete_weight(pg_temp.get('b')::uuid)->>'action_id');
select public.save_weight('2099-09-02', 171.0);
select pg_temp.ok('undo of a delete onto a taken day returns conflict, day_taken',
  public.undo_action(pg_temp.get('del_b')::uuid)->>'detail' = 'day_taken');

-- The ordinary cases still work: Redo when the day is free brings the weight back.
select pg_temp.put('c', public.save_weight('2099-09-03', 180.0)::text);
select pg_temp.put('undo_c', public.undo_action(((pg_temp.get('c'))::jsonb->>'action_id')::uuid)->>'redo_id');
-- Written first: a statement doesn't see what a function it calls wrote.
select pg_temp.put('redo_c', public.undo_action(pg_temp.get('undo_c')::uuid)->>'status');
select pg_temp.ok('redo onto a free day still restores the weight',
  pg_temp.get('redo_c') = 'done'
  and (select deleted_at is null from public.weights where id = ((pg_temp.get('c'))::jsonb->'row'->>'id')::uuid));

-- And Undo of an edit on the same row is unaffected (the row itself isn't "another" weight).
select pg_temp.put('d', public.save_weight('2099-09-04', 190.0)->'row'->>'id');
select pg_temp.put('upd_d', public.update_weight(pg_temp.get('d')::uuid, '2099-09-04', 191.0, null)->>'action_id');
select pg_temp.ok('undo of an edit to the day''s only weight still works',
  public.undo_action(pg_temp.get('upd_d')::uuid)->>'status' = 'done');

-- Backfill for 20261221110000_food_log_saved_meal_id. Apply right after it, in the same push.
--
-- This updates existing rows directly, bypassing the actions log, so Undo can't reverse it.
-- It only ever sets saved_meal_id (and the matching key inside actions): no other column of
-- any row, deleted or live, changes. Running it again changes nothing.

-- 1. Undo compares a live row with its action's logged row as a whole. food_log actions logged
-- before the column existed lack the key, so without this every one of them would come back
-- as 'conflict'. Null is what those rows now hold.
update public.actions
set before = case when before is not null and not before ? 'saved_meal_id' then before || '{"saved_meal_id": null}'::jsonb else before end,
    after = case when after is not null and not after ? 'saved_meal_id' then after || '{"saved_meal_id": null}'::jsonb else after end
where table_name = 'food_log'
  and ((before is not null and not before ? 'saved_meal_id') or (after is not null and not after ? 'saved_meal_id'));

-- 2. Rows logged from a saved meal get its id where the name they kept names exactly one live
-- saved meal of the same user: by exact name first, else ignoring case, and only when that one
-- match is unique. Ambiguous or unmatched rows stay null, and Recent keeps matching those by
-- name. saved_meals_name_unique (user_id, lower(name), live meals) means no name is ambiguous
-- today; the check is for the index's sake, not for data known to exist. Soft-deleted rows are matched too, so an Undo that brings one back brings its link.
-- Every action of a matched row gets the same id in its logged rows (the link never changes for
-- a row), so Undo and Redo of those rows still compare equal and restore it.
with candidates as (
  select l.id,
         (select array_agg(m.id) from public.saved_meals m
          where m.user_id = l.user_id and m.deleted_at is null and m.name = l.saved_meal_name) as exact,
         (select array_agg(m.id) from public.saved_meals m
          where m.user_id = l.user_id and m.deleted_at is null and lower(m.name) = lower(l.saved_meal_name)) as loose
  from public.food_log l
  where l.saved_meal_id is null and l.saved_meal_name is not null
),
matched as (
  select id, case when cardinality(exact) = 1 then exact[1]
                  when exact is null and cardinality(loose) = 1 then loose[1] end as meal_id
  from candidates
),
set_rows as (
  update public.food_log l set saved_meal_id = m.meal_id
  from matched m
  where l.id = m.id and m.meal_id is not null
  returning l.id, l.saved_meal_id
)
update public.actions a
set before = case when a.before is not null then jsonb_set(a.before, '{saved_meal_id}', to_jsonb(s.saved_meal_id)) end,
    after = case when a.after is not null then jsonb_set(a.after, '{saved_meal_id}', to_jsonb(s.saved_meal_id)) end
from set_rows s
where a.table_name = 'food_log' and a.row_id = s.id;

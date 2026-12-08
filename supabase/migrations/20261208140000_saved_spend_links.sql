-- Saved spendings can be linked to a saved meal, both ways: logging either one logs both,
-- as one Undo.
--
-- The link lives on saved_spends.meal_id. A meal has at most one live saved spending
-- linked to it (saved_spends_meal_idx). Logging the saved spending also logs the meal
-- (count = portions); logging the meal also logs the saved spending's amount × portions,
-- under the saved spending's name and category. Either way the spending row carries
-- food_log_id, so food_log_sync_spending (20261106130000_meal_price) keeps the two in
-- step, and undoing the food entry's insert removes both. Each logging function returns
-- that food action as its action_id: the one Undo for the pair.
--
-- While a meal is linked, its own price is ignored (the linked spending is its price).
-- The price itself is left as it was, so unlinking brings it back.
--
-- Deleting either side (soft delete) leaves meal_id as it is: the link just goes quiet
-- (a deleted meal is skipped when the saved spending is logged, and a deleted saved
-- spending is not looked at when the meal is logged), and Undo of the delete brings the
-- link back with the row. Linking a meal to a saved spending clears meal_id on deleted
-- saved spendings that still point at it, so a later Undo of their delete reports
-- "changed since" instead of breaking the one-link-per-meal rule.
--
-- Built on: save/update/delete/log_saved_spend (20261113153000_saved_spends),
-- log_saved_meal (20261106130000_meal_price), log_spending (20261130130000_food_estimates).

alter table public.saved_spends add column meal_id uuid references public.saved_meals(id);
create unique index saved_spends_meal_idx on public.saved_spends (meal_id) where deleted_at is null and meal_id is not null;

-- Undo compares the live row with the action's logged row as a whole. Rows logged before
-- meal_id existed lack the key, so without this every older saved-spending action would
-- come back as 'conflict'. Null is what those rows now hold.
update public.actions
set before = case when before is not null and not before ? 'meal_id' then before || '{"meal_id": null}'::jsonb else before end,
    after = case when after is not null and not after ? 'meal_id' then after || '{"meal_id": null}'::jsonb else after end
where table_name = 'saved_spends'
  and ((before is not null and not before ? 'meal_id') or (after is not null and not after ? 'meal_id'));

-- ---- Linking -------------------------------------------------------------------------

-- Clears the meal's link from every saved spending but p_except: a live one is logged as
-- an edit (its action id is returned, null when there was none); deleted ones are just
-- cleared (see the header). The caller has locked the meal row.
create function public.unlink_meal_spends(p_meal_id uuid, p_except uuid, p_tool text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_before public.saved_spends;
  v_row public.saved_spends;
  v_action uuid;
begin
  update public.saved_spends set meal_id = null
  where meal_id = p_meal_id and deleted_at is not null and id is distinct from p_except;

  select * into v_before from public.saved_spends
  where meal_id = p_meal_id and deleted_at is null and id is distinct from p_except for update;
  if not found then
    return null;
  end if;
  update public.saved_spends set meal_id = null where id = v_before.id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'saved_spends', v_row.id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return v_action;
end;
$$;

-- p_meal_id links the new saved spending to that meal, taking the link from any other
-- saved spending. Result adds action_ids: every action written, the main one last, so
-- one Undo can revert them all.
drop function public.save_saved_spend(text, text[], numeric, text, text);

create function public.save_saved_spend(
  p_name text, p_aliases text[], p_amount numeric, p_category text, p_tool text default 'manual',
  p_meal_id uuid default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.saved_spends;
  v_row public.saved_spends;
  v_action uuid;
  v_unlinked uuid;
begin
  select * into v_existing from public.saved_spends where lower(name) = lower(btrim(p_name)) and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;
  if p_meal_id is not null then
    perform 1 from public.saved_meals where id = p_meal_id and deleted_at is null for update;
    if not found then
      return jsonb_build_object('status', 'not_found', 'detail', 'meal');
    end if;
    v_unlinked := public.unlink_meal_spends(p_meal_id, null, p_tool);
  end if;
  insert into public.saved_spends (name, aliases, amount, category, meal_id)
  values (btrim(p_name), coalesce(p_aliases, '{}'), p_amount, coalesce(p_category, 'Other'), p_meal_id)
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'saved_spends', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', to_jsonb(array_remove(array[v_unlinked, v_action], null)));
end;
$$;

-- p_set_meal false (the default) keeps the link as it is, so callers that don't deal in
-- links never change one. True sets it to p_meal_id (null unlinks), taking the link
-- from any other saved spending. Result adds action_ids, as save_saved_spend.
drop function public.update_saved_spend(uuid, text, text[], numeric, text, text);

create function public.update_saved_spend(
  p_id uuid, p_name text, p_aliases text[], p_amount numeric, p_category text, p_tool text default 'manual',
  p_meal_id uuid default null, p_set_meal boolean default false
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.saved_spends;
  v_existing public.saved_spends;
  v_row public.saved_spends;
  v_action uuid;
  v_unlinked uuid;
  v_meal uuid;
begin
  select * into v_before from public.saved_spends where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  select * into v_existing from public.saved_spends where lower(name) = lower(btrim(p_name)) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;
  v_meal := case when coalesce(p_set_meal, false) then p_meal_id else v_before.meal_id end;
  if v_meal is not null and v_meal is distinct from v_before.meal_id then
    perform 1 from public.saved_meals where id = v_meal and deleted_at is null for update;
    if not found then
      return jsonb_build_object('status', 'not_found', 'detail', 'meal');
    end if;
    v_unlinked := public.unlink_meal_spends(v_meal, p_id, p_tool);
  end if;
  update public.saved_spends
  set name = btrim(p_name), aliases = coalesce(p_aliases, '{}'), amount = p_amount, category = coalesce(p_category, 'Other'),
      meal_id = v_meal
  where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'saved_spends', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', to_jsonb(array_remove(array[v_unlinked, v_action], null)));
end;
$$;

-- From the meal's side: makes p_spend_id the meal's one linked saved spending (null
-- unlinks it). Returns the saved spending that now holds the link (or the one that lost
-- it, when unlinking) as row; 'unchanged' with no action when nothing moves.
-- p_amount_if_blank: the meal's price, which the owner chose to use as the saved
-- spending's amount; set only while that amount is still blank, and nothing else changes.
create function public.set_meal_spend(p_meal_id uuid, p_spend_id uuid, p_tool text default 'manual', p_amount_if_blank numeric default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_current public.saved_spends;
  v_before public.saved_spends;
  v_row public.saved_spends;
  v_unlinked uuid;
  v_action uuid;
begin
  perform 1 from public.saved_meals where id = p_meal_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'meal');
  end if;
  select * into v_current from public.saved_spends where meal_id = p_meal_id and deleted_at is null;
  if p_spend_id is not distinct from v_current.id then
    return jsonb_build_object('status', 'unchanged', 'row', case when v_current.id is null then null else to_jsonb(v_current) end);
  end if;

  if p_spend_id is null then
    v_unlinked := public.unlink_meal_spends(p_meal_id, null, p_tool);
    select * into v_row from public.saved_spends where id = v_current.id;
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_unlinked,
                              'action_ids', jsonb_build_array(v_unlinked));
  end if;

  select * into v_before from public.saved_spends where id = p_spend_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found', 'detail', 'spend');
  end if;
  if p_amount_if_blank is not null and p_amount_if_blank <= 0 then
    raise exception 'p_amount_if_blank must be more than 0';
  end if;
  v_unlinked := public.unlink_meal_spends(p_meal_id, p_spend_id, p_tool);
  update public.saved_spends set meal_id = p_meal_id, amount = coalesce(amount, p_amount_if_blank)
  where id = p_spend_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'saved_spends', p_spend_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', to_jsonb(array_remove(array[v_unlinked, v_action], null)));
end;
$$;

-- ---- Logging -------------------------------------------------------------------------

-- Same as 20261106130000_meal_price, plus the link: when a live saved spending is linked
-- to the meal, it is the meal's spending (its name, category, and amount × portions, or
-- p_spend_amount × portions when given) and the meal's price is ignored. A linked saved
-- spending with no amount and no p_spend_amount logs the food alone and returns it as
-- spend_missing, so a caller that didn't ask first can say so. p_spend false still logs
-- no spending (chat: the owner typed an amount, which log_spending records instead).
drop function public.log_saved_meal(date, uuid, numeric, text, jsonb, boolean);

create function public.log_saved_meal(
  p_date date, p_meal_id uuid, p_portions numeric default 1, p_tool text default 'manual',
  p_minus jsonb default '[]', p_spend boolean default true, p_spend_amount numeric default null,
  p_require_amount boolean default false, p_spend_for uuid default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_meal public.saved_meals;
  v_link public.saved_spends;
  v_row public.food_log;
  v_action uuid;
  v_spend public.spending;
  v_spend_action uuid;
  v_each numeric;
  v_missing boolean := false;
  v_cal numeric := 0;
  v_p numeric := 0;
  v_c numeric := 0;
  v_f numeric := 0;
  v_desc text;
  v_left text;
begin
  select * into v_meal from public.saved_meals where id = p_meal_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_spend_amount is not null and p_spend_amount <= 0 then
    raise exception 'p_spend_amount must be more than 0';
  end if;

  -- The linked saved spending, when there is one, is the meal's spending in place of the
  -- price. The app's own callers pass p_require_amount: then a linked saved spending with no
  -- amount (and none given) returns 'missing_amount' before anything is written, so they
  -- can ask. Other callers (the connector) get the food alone and spend_missing.
  select * into v_link from public.saved_spends where meal_id = p_meal_id and deleted_at is null;
  -- p_spend_for: the saved spending p_spend_amount was typed for. If the link has moved
  -- (or gone) since, nothing is written and 'link_changed' comes back, so the amount is
  -- never applied to a different saved spending or to the meal's price.
  if p_spend_for is not null and p_spend_amount is not null and v_link.id is distinct from p_spend_for then
    return jsonb_build_object('status', 'link_changed');
  end if;
  if coalesce(p_require_amount, false) and coalesce(p_spend, true) and v_link.id is not null
     and p_spend_amount is null and v_link.amount is null then
    return jsonb_build_object('status', 'missing_amount', 'saved', to_jsonb(v_link));
  end if;

  if jsonb_typeof(coalesce(p_minus, '[]')) <> 'array' then
    raise exception 'p_minus must be a json array';
  end if;

  if exists (
    select 1 from jsonb_array_elements(coalesce(p_minus, '[]')) e
    left join public.saved_meal_items i
      on i.saved_meal_id = p_meal_id and i.deleted_at is null and i.food_id = (e->>'food_id')::uuid
    where i.id is null or (e->>'servings')::numeric is null
       or (e->>'servings')::numeric <= 0 or (e->>'servings')::numeric > i.servings
  ) then
    raise exception 'p_minus can only remove servings of this meal''s ingredients';
  end if;

  select coalesce(sum(f.calories * m.s), 0), coalesce(sum(f.protein_g * m.s), 0),
         coalesce(sum(coalesce(f.carbs_g, 0) * m.s), 0), coalesce(sum(coalesce(f.fat_g, 0) * m.s), 0),
         string_agg(case when m.s = i.servings then f.name else format('%s of %s %s', m.s, i.servings, f.name) end, ', ' order by i.created_at)
  into v_cal, v_p, v_c, v_f, v_left
  from (select (e->>'food_id')::uuid as food_id, (e->>'servings')::numeric as s from jsonb_array_elements(coalesce(p_minus, '[]')) e) m
  join public.saved_meal_items i on i.saved_meal_id = p_meal_id and i.deleted_at is null and i.food_id = m.food_id
  join public.foods f on f.id = m.food_id;

  v_desc := case when v_left is null then v_meal.name else v_meal.name || ' without ' || v_left end;

  insert into public.food_log (logical_date, description, saved_meal_name, amount, unit, calories, protein_g, carbs_g, fat_g, source)
  values (
    p_date, v_desc, v_meal.name, p_portions, v_meal.portion_unit,
    greatest(round((v_meal.calories - v_cal) * p_portions), 0)::int,
    greatest(round((v_meal.protein_g - v_p) * p_portions, 1), 0),
    greatest(round((v_meal.carbs_g - v_c) * p_portions, 1), 0),
    greatest(round((v_meal.fat_g - v_f) * p_portions, 1), 0),
    'saved_meal'
  )
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'food_log', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  if coalesce(p_spend, true) then
    if v_link.id is not null then
      v_each := coalesce(p_spend_amount, v_link.amount);
      if v_each is null then
        v_missing := true;
      else
        insert into public.spending (logical_date, amount, what, category, food_log_id)
        values (p_date, greatest(round(v_each * p_portions, 2), 0.01), v_link.name, v_link.category, v_row.id)
        returning * into v_spend;
      end if;
    elsif v_meal.price is not null then
      insert into public.spending (logical_date, amount, what, category, food_log_id)
      values (p_date, greatest(round(coalesce(p_spend_amount, v_meal.price) * p_portions, 2), 0.01), v_meal.name, 'Food & drink', v_row.id)
      returning * into v_spend;
    end if;

    if v_spend.id is not null then
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'spending', v_spend.id, null, to_jsonb(v_spend))
      returning id into v_spend_action;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
    'spending', case when v_spend.id is null then null else to_jsonb(v_spend) end,
    'spending_action_id', v_spend_action,
    'spend_missing', case when v_missing then to_jsonb(v_link) else null end,
    -- Where the spending came from: 'link' (the linked saved spending) or 'price'.
    'spend_source', case when v_spend.id is null then null when v_link.id is not null then 'link' else 'price' end
  );
end;
$$;

-- Same as 20261113153000_saved_spends, plus the link: a saved spending linked to a live
-- meal also logs that meal (p_count portions, no spending of its own), and the spending
-- row is linked to that food entry. action_id is then the food entry's action, whose
-- Undo removes both; spending_action_id, food and food_action_id are added. With no
-- live meal linked, it's as before (action_id is the spending's).
create or replace function public.log_saved_spend(
  p_date date, p_id uuid, p_count numeric default 1, p_amount numeric default null, p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_saved public.saved_spends;
  v_amount numeric;
  v_food jsonb;
  v_food_id uuid;
  v_food_action uuid;
  v_row public.spending;
  v_action uuid;
begin
  select * into v_saved from public.saved_spends where id = p_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  v_amount := coalesce(p_amount, v_saved.amount);
  if v_amount is null then
    return jsonb_build_object('status', 'missing_amount', 'saved', to_jsonb(v_saved));
  end if;
  if coalesce(p_count, 1) <= 0 or v_amount <= 0 then
    raise exception 'count and amount must be more than 0';
  end if;

  if v_saved.meal_id is not null and exists (select 1 from public.saved_meals where id = v_saved.meal_id and deleted_at is null) then
    v_food := public.log_saved_meal(p_date, v_saved.meal_id, coalesce(p_count, 1), p_tool, '[]'::jsonb, false);
    if v_food->>'status' <> 'saved' then
      raise exception 'log_saved_spend: the linked meal was not logged';
    end if;
    v_food_id := (v_food->'row'->>'id')::uuid;
    v_food_action := (v_food->>'action_id')::uuid;
  end if;

  insert into public.spending (logical_date, amount, what, category, food_log_id)
  values (p_date, greatest(round(v_amount * coalesce(p_count, 1), 2), 0.01), v_saved.name, v_saved.category, v_food_id)
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'spending', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object(
    'status', 'saved', 'row', to_jsonb(v_row), 'action_id', coalesce(v_food_action, v_action),
    'spending_action_id', v_action,
    'food', v_food->'row', 'food_action_id', v_food_action
  );
end;
$$;

-- ---- Undo of a write that changed several rows ----------------------------------------

-- Reverts the given actions in order, all or none: if any one can't be reverted, nothing
-- is, and 'conflict' (or 'failed') names which. Used where one form save wrote several
-- actions (a link moved between saved spendings, a meal saved with its link), so Undo and
-- Redo never stop halfway. Returns the redo ids in the same order, and what was reverted
-- for p_main, in undo_action's shape.
create function public.undo_actions(p_ids uuid[], p_main uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_out jsonb;
  v_main jsonb;
  v_redo jsonb := '[]'::jsonb;
begin
  if p_ids is null or array_position(p_ids, null) is not null then
    raise exception 'undo_actions needs explicit action ids';
  end if;
  foreach v_id in array p_ids loop
    v_out := public.undo_action(v_id);
    if v_out->>'status' <> 'done' then
      raise exception using errcode = 'P0001', message = 'undo_actions: ' || coalesce(v_out->>'status', 'failed'), detail = v_id::text;
    end if;
    if v_out->>'redo_id' is not null then
      v_redo := v_redo || to_jsonb(v_out->>'redo_id');
    end if;
    if v_id = p_main then
      v_main := v_out;
    end if;
  end loop;
  return jsonb_build_object('status', 'done', 'kind', v_main->>'kind', 'action', v_main->'action', 'redo_ids', v_redo);
exception
  when raise_exception then
    -- Everything above is rolled back with the exception.
    return jsonb_build_object('status', case when sqlerrm like '%conflict%' then 'conflict' else 'failed' end);
end;
$$;

-- ---- Access --------------------------------------------------------------------------
revoke execute on function
  public.undo_actions(uuid[], uuid),
  public.unlink_meal_spends(uuid, uuid, text),
  public.save_saved_spend(text, text[], numeric, text, text, uuid),
  public.update_saved_spend(uuid, text, text[], numeric, text, text, uuid, boolean),
  public.set_meal_spend(uuid, uuid, text, numeric),
  public.log_saved_meal(date, uuid, numeric, text, jsonb, boolean, numeric, boolean, uuid)
from public, anon;
grant execute on function
  public.undo_actions(uuid[], uuid),
  public.unlink_meal_spends(uuid, uuid, text),
  public.save_saved_spend(text, text[], numeric, text, text, uuid),
  public.update_saved_spend(uuid, text, text[], numeric, text, text, uuid, boolean),
  public.set_meal_spend(uuid, uuid, text, numeric),
  public.log_saved_meal(date, uuid, numeric, text, jsonb, boolean, numeric, boolean, uuid)
to authenticated;

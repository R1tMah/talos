-- Extend food logging with optional carbs and fat. Existing callers can omit them.

drop function public.save_food(text, numeric, text, int, numeric, text[], text);

create function public.save_food(
  p_name text, p_serving_amount numeric, p_serving_unit text, p_calories int, p_protein_g numeric,
  p_aliases text[] default '{}', p_tool text default 'manual', p_macros jsonb default '{}'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.foods;
  v_row public.foods;
  v_action uuid;
begin
  select * into v_existing from public.foods where lower(name) = lower(p_name) and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  insert into public.foods (name, aliases, serving_amount, serving_unit, calories, protein_g, carbs_g, fat_g, source)
  values (p_name, coalesce(p_aliases, '{}'), p_serving_amount, p_serving_unit, p_calories, p_protein_g, (p_macros->>'carbs')::numeric, (p_macros->>'fat')::numeric, 'typed')
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'foods', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.save_food(text, numeric, text, int, numeric, text[], text, jsonb) from public, anon;

grant execute on function public.save_food(text, numeric, text, int, numeric, text[], text, jsonb) to authenticated;

drop function public.update_food(uuid, text, numeric, text, int, numeric, text[], text);

create function public.update_food(
  p_id uuid, p_name text, p_serving_amount numeric, p_serving_unit text, p_calories int, p_protein_g numeric,
  p_aliases text[], p_tool text default 'manual', p_macros jsonb default '{}'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.foods;
  v_existing public.foods;
  v_row public.foods;
  v_action uuid;
begin
  select * into v_before from public.foods where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_existing from public.foods where lower(name) = lower(p_name) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  update public.foods
  set name = p_name, aliases = coalesce(p_aliases, '{}'), serving_amount = p_serving_amount,
      serving_unit = p_serving_unit, calories = p_calories, protein_g = p_protein_g,
      carbs_g = case when p_macros ? 'carbs' then (p_macros->>'carbs')::numeric else v_before.carbs_g end,
      fat_g = case when p_macros ? 'fat' then (p_macros->>'fat')::numeric else v_before.fat_g end
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'foods', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.update_food(uuid, text, numeric, text, int, numeric, text[], text, jsonb) from public, anon;

grant execute on function public.update_food(uuid, text, numeric, text, int, numeric, text[], text, jsonb) to authenticated;

drop function public.log_food_estimate(date, text, numeric, numeric, numeric, numeric, text);

create function public.log_food_estimate(
  p_date date, p_description text,
  p_calories_low numeric, p_calories_high numeric, p_protein_low numeric, p_protein_high numeric,
  p_tool text default 'manual', p_macros jsonb default '{}'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_row public.food_log;
  v_action uuid;
begin
  if p_description is null or btrim(p_description) = '' then
    raise exception 'log_food_estimate needs a description';
  end if;

  -- The range itself is checked by food_log_estimate_range.
  insert into public.food_log (
    logical_date, description, calories, protein_g, carbs_g, fat_g, source,
    is_estimate, calories_low, calories_high, protein_low, protein_high
  )
  values (
    p_date, btrim(p_description),
    round((p_calories_low + p_calories_high) / 2)::int,
    round((p_protein_low + p_protein_high) / 2, 1),
    (p_macros->>'carbs')::numeric, (p_macros->>'fat')::numeric, 'photo_estimate',
    true, p_calories_low, p_calories_high, p_protein_low, p_protein_high
  )
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'food_log', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.log_food_estimate(date, text, numeric, numeric, numeric, numeric, text, jsonb) from public, anon;

grant execute on function public.log_food_estimate(date, text, numeric, numeric, numeric, numeric, text, jsonb) to authenticated;

create or replace function public.log_saved_meal(
  p_date date, p_meal_id uuid, p_portions numeric default 1, p_tool text default 'manual',
  p_minus jsonb default '[]', p_spend boolean default true, p_spend_amount numeric default null,
  p_require_amount boolean default false, p_spend_for uuid default null, p_extras jsonb default '[]'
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
  v_x jsonb;
  v_extra jsonb;
  v_extras jsonb := '[]'::jsonb;
  v_ids jsonb;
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

  -- extras, checked before anything is written. A food deleted since the screen loaded
  -- comes back as extra_not_found, so the caller can say nothing was logged.
  if jsonb_typeof(coalesce(p_extras, '[]')) <> 'array' then
    raise exception 'p_extras must be a json array';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_extras, '[]')) e
    where (e->>'servings')::numeric is null or (e->>'servings')::numeric <= 0
  ) then
    raise exception 'p_extras servings must be more than 0';
  end if;
  select e into v_x from jsonb_array_elements(coalesce(p_extras, '[]')) e
  where not exists (select 1 from public.foods f where f.id = (e->>'food_id')::uuid and f.deleted_at is null)
  limit 1;
  if v_x is not null then
    return jsonb_build_object('status', 'extra_not_found', 'food_id', v_x->>'food_id');
  end if;

  select coalesce(sum(f.calories * m.s), 0), coalesce(sum(f.protein_g * m.s), 0),
         case when count(f.carbs_g) = count(*) then coalesce(sum(f.carbs_g * m.s), 0) end, case when count(f.fat_g) = count(*) then coalesce(sum(f.fat_g * m.s), 0) end,
         string_agg(case when m.s = i.servings then f.name else format('%s of %s %s', m.s, i.servings, f.name) end, ', ' order by i.created_at)
  into v_cal, v_p, v_c, v_f, v_left
  from (select (e->>'food_id')::uuid as food_id, (e->>'servings')::numeric as s from jsonb_array_elements(coalesce(p_minus, '[]')) e) m
  join public.saved_meal_items i on i.saved_meal_id = p_meal_id and i.deleted_at is null and i.food_id = m.food_id
  join public.foods f on f.id = m.food_id;

  v_desc := case when v_left is null then v_meal.name else v_meal.name || ' without ' || v_left end;

  -- New: saved_meal_id, the meal this entry came from, so a rename keeps it linked.
  insert into public.food_log (logical_date, description, saved_meal_name, saved_meal_id, amount, unit, calories, protein_g, carbs_g, fat_g, source)
  values (
    p_date, v_desc, v_meal.name, v_meal.id, p_portions, v_meal.portion_unit,
    greatest(round((v_meal.calories - v_cal) * p_portions), 0)::int,
    greatest(round((v_meal.protein_g - v_p) * p_portions, 1), 0),
    case when v_meal.carbs_g is not null and v_c is not null
      then greatest(round((v_meal.carbs_g - v_c) * p_portions, 1), 0) end,
    case when v_meal.fat_g is not null and v_f is not null
      then greatest(round((v_meal.fat_g - v_f) * p_portions, 1), 0) end,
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
      values (p_date, greatest(round(coalesce(p_spend_amount, v_meal.price) * p_portions, 2), 0.01), v_meal.name,
              public.spend_category_for('food'), v_row.id)
      returning * into v_spend;
    end if;

    if v_spend.id is not null then
      insert into public.actions (tool, table_name, row_id, before, after)
      values (p_tool, 'spending', v_spend.id, null, to_jsonb(v_spend))
      returning id into v_spend_action;
    end if;
  end if;

  -- each extra is its own entry, as log_food_item writes it, in this same transaction.
  -- A failure here raises, so the meal is never left logged without its extras.
  for v_x in select e from jsonb_array_elements(coalesce(p_extras, '[]')) e loop
    v_extra := public.log_food_item(p_date, (v_x->>'food_id')::uuid, (v_x->>'servings')::numeric, p_tool);
    if v_extra->>'status' is distinct from 'saved' then
      raise exception 'log_saved_meal: an extra was not logged (%)', coalesce(v_extra->>'status', 'failed');
    end if;
    v_extras := v_extras || jsonb_build_array(v_extra);
  end loop;
  select jsonb_agg(x->'action_id') into v_ids from jsonb_array_elements(v_extras) x;

  return jsonb_build_object(
    'status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
    'spending', case when v_spend.id is null then null else to_jsonb(v_spend) end,
    'spending_action_id', v_spend_action,
    'spend_missing', case when v_missing then to_jsonb(v_link) else null end,
    -- Where the spending came from: 'link' (the linked saved spending) or 'price'.
    'spend_source', case when v_spend.id is null then null when v_link.id is not null then 'link' else 'price' end,
    -- the extras' rows, and every food action of this call (the meal's first) for
    -- undo_actions. The spending action is left out: the meal's Undo takes it back already.
    'extras', (select coalesce(jsonb_agg(x->'row'), '[]'::jsonb) from jsonb_array_elements(v_extras) x),
    'action_ids', jsonb_build_array(v_action) || coalesce(v_ids, '[]'::jsonb)
  );
end;
$$;

-- Chat's meal edit supplies null for macros it didn't edit. Manual forms can clear them.
create or replace function public.update_meal(
  p_id uuid, p_name text, p_aliases text[], p_portion_unit text, p_calories int, p_protein_g numeric,
  p_carbs_g numeric, p_fat_g numeric, p_tool text default 'manual', p_price numeric default 'NaN'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.saved_meals;
  v_existing public.saved_meals;
  v_row public.saved_meals;
  v_action uuid;
begin
  select * into v_before from public.saved_meals where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_existing from public.saved_meals where lower(name) = lower(p_name) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  update public.saved_meals
  set name = p_name, aliases = coalesce(p_aliases, '{}'), portion_unit = coalesce(p_portion_unit, 'serving'),
      calories = p_calories, protein_g = p_protein_g, carbs_g = case when p_tool = 'save_meal' and p_carbs_g is null then v_before.carbs_g else p_carbs_g end,
      fat_g = case when p_tool = 'save_meal' and p_fat_g is null then v_before.fat_g else p_fat_g end,
      price = case when p_price = 'NaN' then v_before.price else p_price end
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'saved_meals', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

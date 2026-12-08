-- Spending categories are the owner's own list, no longer fixed in code: added (also
-- right from the category picker), renamed, removed and reordered from Finances > Spending.
--
-- spend_categories holds them, seeded with the 8 that used to be fixed. spending.category
-- and saved_spends.category still store the name, so everything that reads them is
-- unchanged. In place of the old check constraints, a deferred constraint trigger requires
-- a new or changed category to name a spend_categories row, live or removed: junk is
-- rejected, while entries under a removed category keep it (and can still be edited or
-- undone). Deferred, so a multi-row Undo or Redo of a rename can run in either order and is
-- checked once, at commit.
--
-- key marks the 8 seeded ones ('food', 'groceries', ...): code that maps to a category
-- (bank imports, the connector's guesses, a priced meal's Food & drink spending) finds it
-- by key, so it follows a rename. 'other' is the fallback for anything unknown, so it can
-- be neither renamed nor removed.
--
-- Rename moves every spending and saved spending with that name along, all logged, and
-- returns every action id (the category's first) so one Undo reverts them all. Remove is a
-- soft delete: it leaves the pickers; entries that use it keep it.

create table public.spend_categories (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (name = btrim(name) and name <> '' and char_length(name) <= 40),
  key text unique,
  position int not null,
  deleted_at timestamptz
);

create unique index spend_categories_name_idx on public.spend_categories (lower(name)) where deleted_at is null;

alter table public.spend_categories enable row level security;
grant select, insert, update on public.spend_categories to authenticated;
create policy owner_all on public.spend_categories for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

insert into public.spend_categories (name, key, position) values
  ('Food & drink', 'food', 1), ('Groceries', 'groceries', 2), ('Transport', 'transport', 3),
  ('Shopping', 'shopping', 4), ('Entertainment', 'entertainment', 5), ('School', 'school', 6),
  ('Health', 'health', 7), ('Other', 'other', 8);

-- ---- Entries must name a category ----------------------------------------------------

alter table public.spending drop constraint spending_category_check;
alter table public.saved_spends drop constraint saved_spends_category_check;

create function public.spend_category_known()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_category text;
begin
  -- The row as it is now, at commit: a later write in the same transaction (the rest of
  -- an Undo or Redo) may have changed it since this event. A deleted row is let be.
  execute format('select category from public.%I where id = $1 and deleted_at is null', tg_table_name) into v_category using new.id;
  if v_category is not null and not exists (select 1 from public.spend_categories where name = v_category) then
    raise exception using errcode = '23514', message = format('"%s" is not a spending category', v_category);
  end if;
  return null;
end;
$$;

create constraint trigger spending_category_known after insert on public.spending
  deferrable initially deferred for each row execute function public.spend_category_known();
-- Only when it changes: Undo rewrites every column, and an entry under a category since
-- renamed away must still be undoable in its other fields.
create constraint trigger spending_category_changed after update of category on public.spending
  deferrable initially deferred for each row when (old.category is distinct from new.category)
  execute function public.spend_category_known();
create constraint trigger saved_spends_category_known after insert on public.saved_spends
  deferrable initially deferred for each row execute function public.spend_category_known();
create constraint trigger saved_spends_category_changed after update of category on public.saved_spends
  deferrable initially deferred for each row when (old.category is distinct from new.category)
  execute function public.spend_category_known();

-- A category's name can't change while live entries still carry the old one and no other
-- category has it: Undo of a rename's category row alone, without its entries, fails.
create function public.spend_category_still_named()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.spend_categories where name = old.name)
     and (exists (select 1 from public.spending where category = old.name and deleted_at is null)
          or exists (select 1 from public.saved_spends where category = old.name and deleted_at is null)) then
    raise exception using errcode = '23514', message = format('spending still uses "%s"', old.name);
  end if;
  return null;
end;
$$;

create constraint trigger spend_categories_still_named after update of name on public.spend_categories
  deferrable initially deferred for each row when (old.name is distinct from new.name)
  execute function public.spend_category_still_named();

-- The live category with this key, else Other (it was removed).
create function public.spend_category_for(p_key text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select name from public.spend_categories where key = p_key and deleted_at is null), 'Other')
$$;

-- ---- Writes --------------------------------------------------------------------------
-- Each returns jsonb { status, row, action_id }. Names are trimmed; a blank or over-long one
-- is 'invalid', and one a live category already has (any case) is 'conflict' with existing.

-- Adding a name a removed category has brings that one back, at the end of the list, with
-- its name as stored (its entries carry that exact name).
create function public.add_spend_category(p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_existing public.spend_categories;
  v_before public.spend_categories;
  v_row public.spend_categories;
  v_next int;
  v_action uuid;
begin
  if v_name = '' or char_length(v_name) > 40 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.spend_categories in share row exclusive mode;
  select * into v_existing from public.spend_categories where lower(name) = lower(v_name) and deleted_at is null;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;
  select coalesce(max(position), 0) + 1 into v_next from public.spend_categories where deleted_at is null;

  select * into v_before from public.spend_categories where lower(name) = lower(v_name) and deleted_at is not null
  order by deleted_at desc limit 1 for update;
  if found then
    update public.spend_categories set position = v_next, deleted_at = null
    where id = v_before.id returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'spend_categories', v_row.id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  else
    insert into public.spend_categories (name, position) values (v_name, v_next) returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'spend_categories', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  end if;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Moves every live spending and saved spending under the old name to the new one, each
-- logged. action_ids: the category's action first, then the entries'. 'unchanged' when
-- the name is the same; 'protected' for Other.
create function public.rename_spend_category(p_id uuid, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_before public.spend_categories;
  v_existing public.spend_categories;
  v_row public.spend_categories;
  v_action uuid;
  v_ids uuid[];
  v_spend_ids uuid[];
  v_saved_ids uuid[];
begin
  if v_name = '' or char_length(v_name) > 40 then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.spend_categories in share row exclusive mode;
  select * into v_before from public.spend_categories where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.key = 'other' then
    return jsonb_build_object('status', 'protected');
  end if;
  if v_name = v_before.name then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;
  select * into v_existing from public.spend_categories where lower(name) = lower(v_name) and deleted_at is null and id <> p_id;
  if found then
    return jsonb_build_object('status', 'conflict', 'existing', to_jsonb(v_existing));
  end if;

  update public.spend_categories set name = v_name where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'spend_categories', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  v_ids := array[v_action];

  -- One actions row per entry moved, from the rows as they were and are.
  with moved as (
    update public.spending s set category = v_name
    from public.spending b
    where b.id = s.id and s.category = v_before.name and s.deleted_at is null
    returning s.id, to_jsonb(b) as before, to_jsonb(s) as after
  ), logged as (
    insert into public.actions (tool, table_name, row_id, before, after)
    select p_tool, 'spending', id, before, after from moved
    returning id
  )
  select array_agg(id) into v_spend_ids from logged;

  with moved as (
    update public.saved_spends s set category = v_name
    from public.saved_spends b
    where b.id = s.id and s.category = v_before.name and s.deleted_at is null
    returning s.id, to_jsonb(b) as before, to_jsonb(s) as after
  ), logged as (
    insert into public.actions (tool, table_name, row_id, before, after)
    select p_tool, 'saved_spends', id, before, after from moved
    returning id
  )
  select array_agg(id) into v_saved_ids from logged;

  v_ids := v_ids || coalesce(v_spend_ids, '{}') || coalesce(v_saved_ids, '{}');
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action, 'action_ids', to_jsonb(v_ids),
                            'moved', coalesce(array_length(v_spend_ids, 1), 0) + coalesce(array_length(v_saved_ids, 1), 0));
end;
$$;

-- Soft delete: it leaves the pickers, and entries that use it keep it. 'protected' for Other.
create function public.remove_spend_category(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.spend_categories;
  v_row public.spend_categories;
  v_action uuid;
begin
  select * into v_before from public.spend_categories where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.key = 'other' then
    return jsonb_build_object('status', 'protected');
  end if;
  update public.spend_categories set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'spend_categories', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Swaps it with the live one just before (p_by -1) or after (p_by 1). 'unchanged' at
-- either end. Both rows are logged; the moved one's action is action_id.
create function public.move_spend_category(p_id uuid, p_by int, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.spend_categories;
  v_other public.spend_categories;
  v_row public.spend_categories;
  v_other_row public.spend_categories;
  v_action uuid;
  v_other_action uuid;
begin
  if p_by is null or p_by not in (-1, 1) then
    return jsonb_build_object('status', 'invalid');
  end if;
  lock table public.spend_categories in share row exclusive mode;
  select * into v_before from public.spend_categories where id = p_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_by < 0 then
    select * into v_other from public.spend_categories
    where deleted_at is null and (position, id) < (v_before.position, v_before.id) order by position desc, id desc limit 1;
  else
    select * into v_other from public.spend_categories
    where deleted_at is null and (position, id) > (v_before.position, v_before.id) order by position, id limit 1;
  end if;
  if not found then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;

  -- Distinct positions even if two were equal, so the swap always changes the order.
  update public.spend_categories
  set position = case when v_before.position = v_other.position then v_other.position + p_by else v_other.position end
  where id = p_id returning * into v_row;
  update public.spend_categories set position = v_before.position where id = v_other.id returning * into v_other_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'spend_categories', v_other.id, to_jsonb(v_other), to_jsonb(v_other_row)) returning id into v_other_action;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'spend_categories', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
                            'action_ids', jsonb_build_array(v_other_action, v_action));
end;
$$;

-- ---- A priced meal's spending follows the Food & drink category -----------------------
-- Same as 20261208140000_saved_spend_links, apart from the category of a priced meal's
-- spending (marked below): the 'food' category by key, so a renamed Food & drink still
-- gets it, and Other once it's removed.
create or replace function public.log_saved_meal(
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
      -- Changed: the food category by key, in place of 'Food & drink'.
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

-- Undo covers spending categories. Full list: start from the latest definition when
-- changing it (20261208150000_job_attachments).
create or replace function public.undoable_table(p_table text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_table = any (array['weights', 'breaks', 'food_log', 'saved_meals', 'leetcode_log', 'callbacks', 'notes',
                              'applications', 'foods', 'workouts', 'sets', 'exercises', 'application_reminders', 'runs',
                              'reminders', 'finance_transactions', 'checking_balances', 'vanguard_holdings', 'subscriptions',
                              'seasons', 'season_notes', 'phases', 'spending', 'life_experiences', 'eod_answers',
                              'callback_updates', 'chess_notes', 'saved_spends', 'application_resumes', 'resume_templates',
                              'resume_entries', 'resume_bullets', 'resume_skill_lines', 'job_attachments', 'spend_categories'])
$$;

-- ---- Access --------------------------------------------------------------------------
revoke execute on function
  public.spend_category_known(),
  public.spend_category_still_named(),
  public.spend_category_for(text),
  public.add_spend_category(text, text),
  public.rename_spend_category(uuid, text, text),
  public.remove_spend_category(uuid, text),
  public.move_spend_category(uuid, int, text)
from public, anon;
grant execute on function
  public.spend_category_for(text),
  public.add_spend_category(text, text),
  public.rename_spend_category(uuid, text, text),
  public.remove_spend_category(uuid, text),
  public.move_spend_category(uuid, int, text)
to authenticated;

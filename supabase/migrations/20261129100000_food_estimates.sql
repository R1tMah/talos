-- Food estimates, for the Claude connector's photo path (tmp/builders/connector-spec.md, section 4).
--
-- A photo estimate is saved only after the owner confirms the range. The entry's
-- calories and protein are the midpoint of the range, so totals work as before; the
-- range itself is kept beside it, and is_estimate marks the row. Only
-- log_food_estimate sets these columns. Every other write leaves them at their
-- defaults (false and null), so chat's and the Nutrition tab's entries are unchanged.
--
-- Also: log_spending can link the spending it logs to a food_log row (food_log_id),
-- the way log_saved_meal links a priced meal's spending. The trigger
-- food_log_sync_spending (20261106130000_meal_price) then keeps the two in step, so
-- undoing the food entry also removes the price logged with it.

alter table public.food_log
  add column is_estimate boolean not null default false,
  add column calories_low numeric,
  add column calories_high numeric,
  add column protein_low numeric,
  add column protein_high numeric,
  add constraint food_log_estimate_range check (
    case when is_estimate
      then calories_low is not null and calories_high is not null and protein_low is not null and protein_high is not null
           and calories_low >= 0 and calories_low <= calories_high and protein_low >= 0 and protein_low <= protein_high
      else calories_low is null and calories_high is null and protein_low is null and protein_high is null
    end
  );

-- Undo compares the live row with the action's logged row as a whole. Rows logged
-- before these columns existed lack the five keys, so without this every older food
-- action would come back as 'conflict'. The defaults are what those rows now hold.
update public.actions
set before = case when before is not null and not before ? 'is_estimate'
                  then before || '{"is_estimate": false, "calories_low": null, "calories_high": null, "protein_low": null, "protein_high": null}'::jsonb
                  else before end,
    after = case when after is not null and not after ? 'is_estimate'
                 then after || '{"is_estimate": false, "calories_low": null, "calories_high": null, "protein_low": null, "protein_high": null}'::jsonb
                 else after end
where table_name = 'food_log'
  and ((before is not null and not before ? 'is_estimate') or (after is not null and not after ? 'is_estimate'));

-- ---- Logging a confirmed estimate ------------------------------------------------------

-- A photo estimate the owner confirmed: calories and protein are the midpoint of each
-- range (calories to a whole number, protein to one decimal, as elsewhere), source is
-- 'photo_estimate', and the range is kept. Same result shape as log_food. log_food
-- itself is unchanged, so chat's and the Nutrition tab's calls to it work as before.
create function public.log_food_estimate(
  p_date date, p_description text,
  p_calories_low numeric, p_calories_high numeric, p_protein_low numeric, p_protein_high numeric,
  p_tool text default 'manual'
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
    logical_date, description, calories, protein_g, source,
    is_estimate, calories_low, calories_high, protein_low, protein_high
  )
  values (
    p_date, btrim(p_description),
    round((p_calories_low + p_calories_high) / 2)::int,
    round((p_protein_low + p_protein_high) / 2, 1),
    'photo_estimate',
    true, p_calories_low, p_calories_high, p_protein_low, p_protein_high
  )
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'food_log', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- log_spending can link to a food entry ---------------------------------------------

-- Same as 20261025200000_spending, plus p_food_log_id (default null: unlinked, as
-- before). Every existing caller passes its arguments by name or the first four by
-- position, so they all still match: chat's log_spending tool (lib/agent/tools.ts),
-- the Spending tab (lib/spendingData.ts) and tests/db/spending.sql.
--
-- Linked spending is only ever logged against a live food entry, on that entry's day:
-- the entry is locked first, so a delete or a day change made at the same time either
-- happens before (and this returns not_found, or takes the new day) or waits, and then
-- food_log_sync_spending carries it over to the spending.
drop function public.log_spending(date, numeric, text, text, text, text);

create function public.log_spending(
  p_date date, p_amount numeric, p_what text, p_category text default 'Other', p_note text default null,
  p_tool text default 'manual', p_food_log_id uuid default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_row public.spending;
  v_action uuid;
  v_date date := p_date;
begin
  if p_food_log_id is not null then
    select logical_date into v_date from public.food_log where id = p_food_log_id and deleted_at is null for update;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  insert into public.spending (logical_date, amount, what, category, note, food_log_id)
  values (v_date, p_amount, btrim(p_what), coalesce(p_category, 'Other'), nullif(btrim(p_note), ''), p_food_log_id)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'spending', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Access ----------------------------------------------------------------------------
revoke execute on function
  public.log_food_estimate(date, text, numeric, numeric, numeric, numeric, text),
  public.log_spending(date, numeric, text, text, text, text, uuid)
from public, anon;

grant execute on function
  public.log_food_estimate(date, text, numeric, numeric, numeric, numeric, text),
  public.log_spending(date, numeric, text, text, text, text, uuid)
to authenticated;

alter table public.journals add column icon text;
alter table public.journals add column dashboard_pinned boolean;

create function public.update_journal_category(p_id uuid, p_icon text default null, p_pinned boolean default null, p_before uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.journals;
  v_row public.journals;
  v_target public.journals;
  v_shifted public.journals;
  v_shift_action uuid;
  v_action uuid;
begin
  if p_icon is not null and p_icon not in (
    'grid', 'scale', 'dumbbell', 'utensils', 'run', 'briefcase', 'book', 'star', 'chess', 'cap',
    'calendar', 'bell', 'mail', 'globe', 'code', 'nodes', 'sparkles', 'wallet', 'list', 'home'
  ) then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.journals
  where id in (p_id, p_before) and user_id = (select auth.uid()) and deleted_at is null
  order by id for update;
  select * into v_before from public.journals
  where id = p_id and user_id = (select auth.uid()) and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_before is not null then
    select * into v_target from public.journals
    where id = p_before and user_id = (select auth.uid()) and deleted_at is null;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    if v_target.id <> v_before.id then
      update public.journals set position = v_before.position
      where id = v_target.id returning * into v_shifted;
      insert into public.actions (tool, table_name, row_id, before, after)
      values ('manual', 'journals', v_target.id, to_jsonb(v_target), to_jsonb(v_shifted))
      returning id into v_shift_action;
    end if;
  end if;

  update public.journals
  set icon = coalesce(p_icon, icon), dashboard_pinned = coalesce(p_pinned, dashboard_pinned),
      position = coalesce(v_target.position, position)
  where id = p_id returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'journals', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action,
    'action_ids', array_remove(array[v_action, v_shift_action], null));
end;
$$;
revoke execute on function public.update_journal_category(uuid, text, boolean, uuid) from public, anon;
grant execute on function public.update_journal_category(uuid, text, boolean, uuid) to authenticated;

create or replace function public.undo_action(p_action_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_act public.actions;
  v_cur jsonb;
  v_target jsonb;
  v_new jsonb;
  v_cols text;
  v_tool text;
  v_id uuid;
  v_meals jsonb;
begin
  if p_action_id is null then
    select * into v_act from public.actions
    where user_id = (select public.default_user_id()) and undone_at is null and tool not in ('undo', 'redo') and row_id is not null
    order by created_at desc limit 1
    for update;
    if not found then
      return jsonb_build_object('status', 'nothing');
    end if;
  else
    select * into v_act from public.actions
    where id = p_action_id and user_id = (select public.default_user_id()) and undone_at is null for update;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  if not public.undoable_table(v_act.table_name) or v_act.row_id is null then
    return jsonb_build_object('status', 'unsupported');
  end if;

  execute format('select to_jsonb(t) from public.%I t where id = $1 for update', v_act.table_name) into v_cur using v_act.row_id;
  -- user_id is left out: actions logged before rows had one don't list it.
  -- Snapshots written before titles existed omitted the field.
  if v_act.table_name = 'notes' and not (v_act.after ? 'title') then
    v_act.after := v_act.after || '{"title":null}'::jsonb;
  end if;
  if v_act.table_name = 'notes' and v_cur ? 'body_format' and not (v_act.after ? 'body_format') then
    v_act.after := v_act.after || '{"body_format":null}'::jsonb;
  end if;
  if v_act.table_name = 'journals' then
    v_act.after := '{"icon":null,"dashboard_pinned":null}'::jsonb || v_act.after;
  end if;
  if (v_cur - 'user_id') is distinct from (v_act.after - 'user_id') then
    return jsonb_build_object('status', 'conflict', 'action', to_jsonb(v_act));
  end if;

  -- Insert: soft delete. Update/delete: back to the row as it was.
  v_target := case when v_act.before is null then v_cur || jsonb_build_object('deleted_at', now()) else v_act.before end;

  -- New: one live weight per day, as save_weight keeps it.
  if v_act.table_name = 'weights' and v_target->>'deleted_at' is null
     and exists (select 1 from public.weights w
                 where w.user_id = v_act.user_id and w.logical_date = (v_target->>'logical_date')::date
                   and w.deleted_at is null and w.id <> v_act.row_id) then
    return jsonb_build_object('status', 'conflict', 'detail', 'day_taken', 'action', to_jsonb(v_act));
  end if;

  -- New: a food a live saved meal lists as an ingredient stays live, as delete_food keeps it.
  if v_act.table_name = 'foods' and v_target->>'deleted_at' is not null then
    select jsonb_agg(distinct m.name) into v_meals
    from public.saved_meal_items i
    join public.saved_meals m on m.id = i.saved_meal_id and m.deleted_at is null
    where i.user_id = v_act.user_id and i.food_id = v_act.row_id and i.deleted_at is null;
    if v_meals is not null then
      return jsonb_build_object('status', 'conflict', 'detail', 'food_in_meal', 'meals', v_meals, 'action', to_jsonb(v_act));
    end if;
  end if;

  -- Redo may follow new logging into a restored category.
  if v_act.table_name = 'journals' and v_target->>'deleted_at' is not null
     and exists (select 1 from public.notes
                 where user_id = v_act.user_id and journal_id = v_act.row_id and deleted_at is null) then
    return jsonb_build_object('status', 'conflict', 'detail', 'journal_has_entries', 'action', to_jsonb(v_act));
  end if;

  -- One live custom journal per name (case-insensitive), as add_journal and rename_journal keep it.
  if v_act.table_name = 'journals' and v_target->>'deleted_at' is null
     and exists (select 1 from public.journals j
                 where j.user_id = v_act.user_id and lower(j.name) = lower(v_target->>'name')
                   and j.deleted_at is null and j.id <> v_act.row_id) then
    return jsonb_build_object('status', 'conflict', 'detail', 'name_taken', 'action', to_jsonb(v_act));
  end if;

  select string_agg(format('%I = r.%I', column_name, column_name), ', ') into v_cols
  from information_schema.columns
  -- A row never changes hands, and a snapshot from before rows had a user_id would set it null.
  where table_schema = 'public' and table_name = v_act.table_name and column_name not in ('id', 'user_id');

  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2 returning to_jsonb(t)',
                 v_act.table_name, v_cols, v_act.table_name)
    into v_new using v_target, v_act.row_id;

  -- Undoing an undo is a redo: the original becomes undoable again.
  v_tool := case when v_act.tool = 'undo' then 'redo' else 'undo' end;
  if v_tool = 'redo' then
    update public.actions set undone_at = null where id = v_act.reverts;
  end if;
  update public.actions set undone_at = now() where id = v_act.id;

  insert into public.actions (tool, table_name, row_id, before, after, reverts)
  values (v_tool, v_act.table_name, v_act.row_id, v_cur, v_new, v_act.id)
  returning id into v_id;

  return jsonb_build_object(
    'status', 'done',
    'kind', v_tool,
    -- What was reverted, described from the original action for the app's message.
    'action', (select to_jsonb(a) from public.actions a where a.id = coalesce(case when v_tool = 'redo' then v_act.reverts end, v_act.id)),
    'redo_id', case when v_tool = 'undo' then v_id end
  );
end;
$$;

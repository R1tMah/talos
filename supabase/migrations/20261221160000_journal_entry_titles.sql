alter table public.notes add column title text;

create function public.add_journal_entry(p_kind text, p_date date, p_body text, p_title text, p_journal_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_result jsonb;
  v_row public.notes;
begin
  if p_kind not in ('personal', 'journal', 'content', 'custom')
    or (p_kind in ('journal', 'content') and not public.is_owner()) then
    return jsonb_build_object('status', 'not_found');
  end if;

  v_result := public.add_note(p_kind, p_date, p_body, 'manual', p_journal_id);
  if v_result->>'status' <> 'saved' or nullif(btrim(p_title), '') is null then
    return v_result;
  end if;

  update public.notes set title = nullif(btrim(p_title), '')
  where id = (v_result->'row'->>'id')::uuid returning * into v_row;

  update public.actions set after = to_jsonb(v_row)
  where id = (v_result->>'action_id')::uuid;

  return jsonb_set(v_result, '{row}', to_jsonb(v_row));
end;
$$;

create function public.set_journal_entry(p_id uuid, p_body text, p_title text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.notes;
  v_row public.notes;
  v_action uuid;
  v_title text := nullif(btrim(p_title), '');
begin
  select * into v_before from public.notes
  where id = p_id and deleted_at is null
    and (kind in ('personal', 'custom') or (kind in ('journal', 'content') and public.is_owner()))
  for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.body = p_body and v_before.title is not distinct from v_title then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.notes set body = p_body, title = v_title where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'notes', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.add_journal_entry(text, date, text, text, uuid),
  public.set_journal_entry(uuid, text, text) from public, anon;
grant execute on function public.add_journal_entry(text, date, text, text, uuid),
  public.set_journal_entry(uuid, text, text) to authenticated;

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

  execute format('select to_jsonb(t) from public.%I t where id = $1', v_act.table_name) into v_cur using v_act.row_id;
  -- user_id is left out: actions logged before rows had one don't list it.
  -- Snapshots written before titles existed omitted the field.
  if v_act.table_name = 'notes' and not (v_act.after ? 'title') then
    v_act.after := v_act.after || '{"title":null}'::jsonb;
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


-- Undo and Redo keep one live weight per day.
--
-- save_weight refuses a second live weight on a day (it returns 'conflict'), but
-- undo_action restores rows without that check. So: log 164, Undo, log 166, Redo
-- brought 164 back beside 166, and the day had two live weights. The same could happen
-- undoing a delete, or undoing an edit that moved a weight to another day.
--
-- Now, when a revert would leave a weight live on a day that already has another live
-- weight, nothing is written and 'conflict' comes back with detail 'day_taken'.
--
-- Same as 20261011183217_agent.sql apart from that check (marked below). Start from
-- this definition when changing it.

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
begin
  if p_action_id is null then
    select * into v_act from public.actions
    where undone_at is null and tool not in ('undo', 'redo') and row_id is not null
    order by created_at desc limit 1
    for update;
    if not found then
      return jsonb_build_object('status', 'nothing');
    end if;
  else
    select * into v_act from public.actions where id = p_action_id and undone_at is null for update;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  if not public.undoable_table(v_act.table_name) or v_act.row_id is null then
    return jsonb_build_object('status', 'unsupported');
  end if;

  execute format('select to_jsonb(t) from public.%I t where id = $1', v_act.table_name) into v_cur using v_act.row_id;
  if v_cur is distinct from v_act.after then
    return jsonb_build_object('status', 'conflict', 'action', to_jsonb(v_act));
  end if;

  -- Insert: soft delete. Update/delete: back to the row as it was.
  v_target := case when v_act.before is null then v_cur || jsonb_build_object('deleted_at', now()) else v_act.before end;

  -- New: one live weight per day, as save_weight keeps it.
  if v_act.table_name = 'weights' and v_target->>'deleted_at' is null
     and exists (select 1 from public.weights w
                 where w.logical_date = (v_target->>'logical_date')::date
                   and w.deleted_at is null and w.id <> v_act.row_id) then
    return jsonb_build_object('status', 'conflict', 'detail', 'day_taken', 'action', to_jsonb(v_act));
  end if;

  select string_agg(format('%I = r.%I', column_name, column_name), ', ') into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = v_act.table_name and column_name <> 'id';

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

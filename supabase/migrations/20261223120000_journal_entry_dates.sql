-- A four-argument overload, so prod's current code keeps calling the three-argument one while ship runs.
create function public.set_journal_entry(p_id uuid, p_body text, p_title text, p_date date)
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
  if v_before.body = p_body and v_before.title is not distinct from v_title and v_before.logical_date = p_date then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.notes set body = p_body, title = v_title, logical_date = p_date where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'notes', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.set_journal_entry(uuid, text, text, date) from public, anon;
grant execute on function public.set_journal_entry(uuid, text, text, date) to authenticated;

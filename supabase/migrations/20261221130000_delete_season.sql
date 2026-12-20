create function public.delete_season(p_id uuid, p_tool text default 'manual')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_before public.seasons; v_row public.seasons; v_action uuid;
begin
  select * into v_before from public.seasons where id = p_id and deleted_at is null for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  update public.seasons set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'seasons', p_id, to_jsonb(v_before), to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end; $$;

revoke execute on function public.delete_season(uuid, text) from public, anon;
grant execute on function public.delete_season(uuid, text) to authenticated;

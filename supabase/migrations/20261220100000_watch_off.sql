-- Watch gets a per-user off switch (Settings > Watch). Off hides Watch and stops its scheduled
-- refresh for that user; it never touches watch_sources, so turning Watch back on brings back
-- everything they had added, hidden ones still hidden.
--
-- Safe for prod's current code: a new nullable column nothing reads yet (null = on, so every
-- existing user stays as they are, no backfill) and a new function. No shared function, RLS,
-- tick function, provisioning or owner gate changes. watch_tick() isn't changed: the refresh
-- route (lib/watch/withoutWatchOff.ts) skips users with Watch off.

alter table public.settings add column watch_off_at timestamptz;

create function public.set_watch_on(p_on boolean, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_before timestamptz;
  v_after timestamptz;
begin
  if p_on is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Say on or off.');
  end if;

  select watch_off_at into v_before from public.settings where user_id = (select public.default_user_id()) for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (v_before is null) = p_on then
    return jsonb_build_object('status', 'unchanged', 'on', p_on);
  end if;

  update public.settings
  set watch_off_at = case when p_on then null else now() end
  where user_id = (select public.default_user_id())
  returning watch_off_at into v_after;

  -- Settings changes are logged (row_id null) but not picked up by Undo, as set_tab_archived's are.
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, jsonb_build_object('watch_off_at', v_before), jsonb_build_object('watch_off_at', v_after));

  return jsonb_build_object('status', 'saved', 'on', p_on);
end;
$function$;

revoke execute on function public.set_watch_on(boolean, text) from public, anon;
grant execute on function public.set_watch_on(boolean, text) to authenticated;

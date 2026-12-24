-- Users turn their own AI off and on (Settings > AI). Until now only the owner could, through
-- set_user_ai (20261213170000_no_ai_mode), which stays as it is. Both write the same
-- account_access.ai_enabled, so Settings > Talos > Users shows the user's own choice.
--
-- Security definer, like set_feature: account_access also holds disabled_at and
-- tokens_revoked_at, so sessions keep no write grant on it. The function takes no user and
-- writes only the caller's row.
--
-- Logged as settings writes are (row_id null, so undo_action leaves it alone: it rewrites whole
-- rows as the session, which would need that write grant). The screen's Undo calls this again.
create function public.set_my_ai(p_on boolean, p_tool text default 'manual')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_before boolean;
begin
  if v_user is null then
    raise exception 'set_my_ai: no user' using errcode = '42501';
  end if;
  if p_on is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Say on or off.');
  end if;
  -- The trigger account_access_not_owner would raise; say it plainly instead.
  if public.is_owner_user(v_user) then
    return jsonb_build_object('status', 'refused', 'detail', 'The owner''s AI stays on.');
  end if;

  select a.ai_enabled into v_before from public.account_access a where a.user_id = v_user for update;
  v_before := coalesce(v_before, true);
  if v_before = p_on then
    return jsonb_build_object('status', 'unchanged', 'on', p_on);
  end if;

  insert into public.account_access (user_id, ai_enabled)
  values (v_user, p_on)
  on conflict (user_id) do update set ai_enabled = excluded.ai_enabled, updated_at = now();

  insert into public.actions (user_id, tool, table_name, row_id, before, after)
  values (v_user, coalesce(p_tool, 'manual'), 'account_access', null,
          jsonb_build_object('ai_enabled', v_before), jsonb_build_object('ai_enabled', p_on));

  return jsonb_build_object('status', 'saved', 'on', p_on);
end;
$$;

revoke execute on function public.set_my_ai(boolean, text) from public, anon;
grant execute on function public.set_my_ai(boolean, text) to authenticated;

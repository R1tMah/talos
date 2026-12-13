-- Learning and Behavioral Mocks become the owner's alone for now: both are model-heavy and
-- unfinished for beta users (lib/ownerOnlyTabs.ts). The app hides every way in and their API
-- routes answer 403; this makes it hold in the database, as 20261213150000_talos_owner_only
-- did for Talos Improvements:
--
--   * A non-owner's settings.archived_tabs always contains 'talos', 'learning' and 'behavioral'.
--     The talos trigger is replaced by one that adds all three, on every insert and update,
--     whoever writes, so new users (provision_user's settings insert) start with them archived.
--   * set_tab_archived answers 'refused' when a non-owner asks to unarchive any of the three.
--   * No non-owner starts a new curriculum or mock: a trigger refuses the insert. Modules,
--     questions and answers hang off one of those, so they need no trigger of their own.
--     Existing rows stay as they are (soft delete only), just out of sight.
--
-- The triggers are security definer because they ask is_owner_user(), which no session may
-- call; they read only the row being written. undoable_table() is unchanged.

drop trigger settings_talos_owner_only on public.settings;
drop function public.settings_talos_owner_only();

create function public.settings_owner_only_tabs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner_user(new.user_id) and not (new.archived_tabs @> array['talos', 'learning', 'behavioral']) then
    new.archived_tabs := array(select distinct t from unnest(new.archived_tabs || array['talos', 'learning', 'behavioral']) as t order by t);
  end if;
  return new;
end;
$$;

revoke execute on function public.settings_owner_only_tabs() from public, anon, authenticated;

create trigger settings_owner_only_tabs before insert or update of archived_tabs on public.settings
for each row execute function public.settings_owner_only_tabs();

create function public.owner_only_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner_user(new.user_id) then
    raise exception '% is only for the owner', tg_argv[0] using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.owner_only_insert() from public, anon, authenticated;

create trigger curriculums_owner_only before insert on public.curriculums
for each row execute function public.owner_only_insert('Learning');

create trigger mock_sessions_owner_only before insert on public.mock_sessions
for each row execute function public.owner_only_insert('Behavioral Mocks');

-- Latest definition: 20261213150000_talos_owner_only. The 'refused' answer now covers every
-- owner-only tab: after the update, an unarchive that left the tab archived was the trigger above.
create or replace function public.set_tab_archived(p_tab text, p_archived boolean, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_before public.settings;
  v_row public.settings;
begin
  if p_tab is null or p_tab not in ('leetcode', 'runs', 'applications', 'callbacks', 'content', 'journal', 'personal', 'talos', 'sysdesign', 'longterm', 'aiassisted', 'learning', 'behavioral', 'experiences') then
    return jsonb_build_object('status', 'invalid', 'detail', 'That tab can''t be archived.');
  end if;

  select * into v_before from public.settings where user_id = (select public.default_user_id()) for update;

  update public.settings
  set archived_tabs = case
    when p_archived then array(select distinct t from unnest(archived_tabs || p_tab) as t order by t)
    else array_remove(archived_tabs, p_tab)
  end
  where user_id = (select public.default_user_id())
  returning * into v_row;

  if not p_archived and p_tab in ('talos', 'learning', 'behavioral') and p_tab = any (v_row.archived_tabs) then
    return jsonb_build_object('status', 'refused', 'detail', case p_tab
      when 'talos' then 'Talos Improvements is only for the owner.'
      when 'learning' then 'Learning is only for the owner.'
      else 'Behavioral Mocks is only for the owner.' end);
  end if;

  if v_row.archived_tabs = v_before.archived_tabs then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_row), 'action_id', null);
  end if;

  -- Settings changes are logged (row_id null) but not picked up by Undo.
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, jsonb_build_object('archived_tabs', v_before.archived_tabs),
          jsonb_build_object('archived_tabs', v_row.archived_tabs));

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
end;
$function$;

-- Everyone but the owner gets both archived. Not logged in public.actions: it's the account's
-- rules changing, not something the user did. The update fires the trigger, which adds them.
update public.settings
set archived_tabs = array(select distinct t from unnest(archived_tabs || array['talos', 'learning', 'behavioral']) as t order by t)
where not public.is_owner_user(user_id) and not (archived_tabs @> array['talos', 'learning', 'behavioral']);

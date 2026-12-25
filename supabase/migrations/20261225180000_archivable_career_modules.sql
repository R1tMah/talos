-- Preparation, Contacts and Resume (Documents inside it) get archive switches of their own. Their
-- cards used to show exactly while Applications did. Only widens the allow-lists, so prod's current
-- code, which never sends these keys, keeps working. No backfill: every account starts with all
-- three on, which is what it sees today.

alter table public.settings drop constraint settings_archived_tabs_check;
alter table public.settings add constraint settings_archived_tabs_check
  check (archived_tabs <@ array[
    'weight', 'nutrition', 'lifts', 'leetcode', 'runs', 'applications', 'callbacks',
    'content', 'journal', 'personal', 'talos', 'sysdesign', 'aiassisted',
    'learning', 'behavioral', 'experiences', 'chess', 'prep', 'contacts', 'resume'
  ]);

-- Latest definition: 20261218100000_archivable_lifts. Adds 'prep', 'contacts' and 'resume'.
create or replace function public.set_tab_archived(p_tab text, p_archived boolean, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_before public.settings;
  v_row public.settings;
begin
  if p_tab is null or p_tab not in (
    'weight', 'nutrition', 'lifts', 'leetcode', 'runs', 'applications', 'callbacks',
    'content', 'journal', 'personal', 'talos', 'sysdesign', 'aiassisted',
    'learning', 'behavioral', 'experiences', 'chess', 'prep', 'contacts', 'resume'
  ) then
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

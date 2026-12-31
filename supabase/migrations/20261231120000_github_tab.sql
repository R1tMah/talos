-- GitHub, the owner's own commits, becomes a tab that can be archived, for the owner alone
-- (lib/ownerOnlyTabs.ts). Nothing from GitHub is stored, so there is no table.
--
-- The allow-lists only widen, so prod's current code, which never sends 'github', keeps working.
-- No backfill: the app hides an owner-only tab from everyone else whatever their row says, and the
-- trigger adds 'github' to a non-owner's archived_tabs the next time it's written.

alter table public.settings drop constraint settings_archived_tabs_check;
alter table public.settings add constraint settings_archived_tabs_check
  check (archived_tabs <@ array[
    'weight', 'nutrition', 'lifts', 'leetcode', 'runs', 'applications', 'callbacks',
    'content', 'journal', 'personal', 'talos', 'sysdesign', 'aiassisted',
    'learning', 'behavioral', 'experiences', 'chess', 'prep', 'contacts', 'resume', 'github'
  ]);

-- Latest definition: 20261225180000_archivable_career_modules. Adds 'github'.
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
    'learning', 'behavioral', 'experiences', 'chess', 'prep', 'contacts', 'resume', 'github'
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

  if not p_archived and p_tab in ('talos', 'learning', 'behavioral', 'github') and p_tab = any (v_row.archived_tabs) then
    return jsonb_build_object('status', 'refused', 'detail', case p_tab
      when 'talos' then 'Talos Improvements is only for the owner.'
      when 'learning' then 'Learning is only for the owner.'
      when 'github' then 'GitHub is only for the owner.'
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

-- Latest definition: 20261213160000_learning_behavioral_owner_only. Adds 'github'. The trigger and
-- the revoked execute stay as they are.
create or replace function public.settings_owner_only_tabs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner_user(new.user_id) and not (new.archived_tabs @> array['talos', 'learning', 'behavioral', 'github']) then
    new.archived_tabs := array(select distinct t from unnest(new.archived_tabs || array['talos', 'learning', 'behavioral', 'github']) as t order by t);
  end if;
  return new;
end;
$$;

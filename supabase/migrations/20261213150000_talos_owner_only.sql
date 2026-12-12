-- Talos Improvements (the 'talos' tab, notes.kind = 'talos') becomes the owner's alone: it's
-- their checklist of ideas for the app. Beta users send ideas through Settings > Help > Send
-- feedback instead. The app hides every way in for them; this makes it hold in the database:
--
--   * A non-owner's settings.archived_tabs always contains 'talos'. A trigger adds it on every
--     insert and update, whoever writes. That covers new users too: provision_user inserts
--     their settings row, and the trigger archives 'talos' in it, so provision_user isn't
--     redefined here (watch-no-defaults redefines it in 20261213130000; two branches each
--     copying it would make one silently drop the other's change).
--   * set_tab_archived answers 'refused' when a non-owner asks to unarchive 'talos', rather
--     than 'unchanged', so the app can tell them it didn't happen.
--   * No non-owner gets a new talos note: a trigger refuses the insert (or a change of kind to
--     'talos'), whatever path writes it. add_note itself has no archived check, so relying on
--     the archived tab wouldn't be enough. Their existing talos notes, if any, stay as they are
--     (soft delete only), just out of sight.
--
-- Both triggers are security definer because they ask is_owner_user(), which no session may
-- call, and the writes they guard come from sessions (set_tab_archived and add_note are
-- security invoker). They read only the row being written.

create function public.settings_talos_owner_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner_user(new.user_id) and not ('talos' = any (new.archived_tabs)) then
    new.archived_tabs := array(select distinct t from unnest(new.archived_tabs || 'talos'::text) as t order by t);
  end if;
  return new;
end;
$$;

revoke execute on function public.settings_talos_owner_only() from public, anon, authenticated;

create trigger settings_talos_owner_only before insert or update of archived_tabs on public.settings
for each row execute function public.settings_talos_owner_only();

create function public.notes_talos_owner_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'talos' and (tg_op = 'INSERT' or old.kind is distinct from 'talos') and not public.is_owner_user(new.user_id) then
    raise exception 'Talos Improvements is only for the owner' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.notes_talos_owner_only() from public, anon, authenticated;

create trigger notes_talos_owner_only before insert or update of kind on public.notes
for each row execute function public.notes_talos_owner_only();

-- Latest definition: 20261211100100_user_scoped_functions. Adds the 'refused' answer: after the
-- update, an unarchive of 'talos' that left it archived was the trigger above keeping it.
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

  if not p_archived and p_tab = 'talos' and 'talos' = any (v_row.archived_tabs) then
    return jsonb_build_object('status', 'refused', 'detail', 'Talos Improvements is only for the owner.');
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

-- Everyone but the owner who has Talos Improvements on gets it archived. Not logged in
-- public.actions: it's the account's rules changing, not something the user did.
update public.settings
set archived_tabs = array(select distinct t from unnest(archived_tabs || 'talos'::text) as t order by t)
where not public.is_owner_user(user_id) and not ('talos' = any (archived_tabs));

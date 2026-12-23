create function public.refile_deleted_journal(p_id uuid, p_kind text, p_journal_id uuid default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_category public.journals;
  v_removed public.journals;
  v_before public.notes;
  v_row public.notes;
  v_action uuid;
  v_actions uuid[] := '{}';
begin
  if p_kind is null or p_kind not in ('uncategorized', 'personal', 'journal', 'content', 'custom')
    or (p_kind in ('journal', 'content') and not public.is_owner())
    or ((p_kind = 'custom') <> (p_journal_id is not null)) or p_journal_id = p_id then
    return jsonb_build_object('status', 'invalid');
  end if;

  -- Order category locks consistently when two operations use the same categories.
  perform 1 from public.journals
  where id in (p_id, p_journal_id) and user_id = (select auth.uid()) and deleted_at is null
  order by id for update;
  select * into v_category from public.journals
  where id = p_id and user_id = (select auth.uid()) and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_kind = 'custom' and not exists (
    select 1 from public.journals
    where id = p_journal_id and user_id = (select auth.uid()) and deleted_at is null
  ) then
    return jsonb_build_object('status', 'invalid');
  end if;

  for v_before in select * from public.notes
    where user_id = (select auth.uid()) and journal_id = p_id and deleted_at is null
    order by id for update
  loop
    update public.notes set kind = p_kind, journal_id = p_journal_id
    where id = v_before.id returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values ('manual', 'notes', v_row.id, to_jsonb(v_before), to_jsonb(v_row))
    returning id into v_action;
    v_actions := array_append(v_actions, v_action);
  end loop;

  update public.journals set deleted_at = now() where id = p_id returning * into v_removed;
  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'journals', p_id, to_jsonb(v_category), to_jsonb(v_removed))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'action_id', v_action, 'action_ids', array_prepend(v_action, v_actions));
end;
$$;

revoke execute on function public.refile_deleted_journal(uuid, text, uuid) from public, anon;
grant execute on function public.refile_deleted_journal(uuid, text, uuid) to authenticated;

create or replace function public.notes_journal_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.journal_id is not null then
    perform 1 from public.journals
    where id = new.journal_id and user_id = new.user_id and deleted_at is null
    for share;
    if not found then
      raise exception 'journal is unavailable' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

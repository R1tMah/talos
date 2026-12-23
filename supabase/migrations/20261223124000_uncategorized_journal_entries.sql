alter table public.notes drop constraint notes_kind_check;
alter table public.notes add constraint notes_kind_check
  check (kind in ('content', 'journal', 'weight', 'personal', 'talos', 'sysdesign', 'aiassisted', 'custom', 'uncategorized'));

create or replace function public.update_journal_entry(p_id uuid, p_body text, p_title text, p_date date, p_kind text, p_journal_id uuid, p_body_format text)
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
  if (p_body_format is not null and p_body_format <> 'markdown') or p_date is null or p_kind is null or p_kind not in ('personal', 'journal', 'content', 'custom', 'uncategorized')
    or (p_kind in ('journal', 'content') and not public.is_owner())
    or (p_kind <> 'custom' and p_journal_id is not null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_kind = 'custom' then
    perform 1 from public.journals
    where id = p_journal_id and user_id = (select auth.uid()) and deleted_at is null
    for share;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  select * into v_before from public.notes
  where id = p_id and deleted_at is null
    and (kind in ('personal', 'custom', 'uncategorized') or (kind in ('journal', 'content') and public.is_owner()))
  for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.body = p_body and v_before.title is not distinct from v_title
    and v_before.body_format is not distinct from p_body_format
    and v_before.logical_date = p_date and v_before.kind = p_kind
    and v_before.journal_id is not distinct from p_journal_id then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.notes set body = p_body, title = v_title, body_format = p_body_format, logical_date = p_date, kind = p_kind,
    journal_id = p_journal_id where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'notes', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.update_journal_entry(uuid, text, text, date, text, uuid, text) from public, anon;
grant execute on function public.update_journal_entry(uuid, text, text, date, text, uuid, text) to authenticated;

create or replace function public.capture_journal_entry(p_id uuid, p_kind text, p_date date, p_body text, p_title text, p_journal_id uuid, p_body_format text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_row public.notes;
  v_action uuid;
begin
  if (p_body_format is not null and p_body_format <> 'markdown')
    or p_kind is null or p_kind not in ('personal', 'journal', 'content', 'custom', 'uncategorized')
    or (p_kind in ('journal', 'content') and not public.is_owner())
    or (p_kind <> 'custom' and p_journal_id is not null) then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_kind = 'custom' then
    perform 1 from public.journals
    where id = p_journal_id and user_id = (select auth.uid()) and deleted_at is null
    for share;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  insert into public.notes (id, kind, logical_date, body, title, journal_id, body_format)
  values (p_id, p_kind, p_date, p_body, nullif(btrim(p_title), ''), p_journal_id, p_body_format)
  on conflict (id) do nothing
  returning * into v_row;

  if not found then
    return public.update_journal_entry(p_id, p_body, p_title, p_date, p_kind, p_journal_id, p_body_format);
  end if;

  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'notes', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.capture_journal_entry(uuid, text, date, text, text, uuid, text) from public, anon;
grant execute on function public.capture_journal_entry(uuid, text, date, text, text, uuid, text) to authenticated;
create or replace function public.can_access_journal_photo(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select split_part(p_name, '/', 1) = (select auth.uid())::text
    and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$'
    and exists (
      select 1 from public.notes
      where id::text = split_part(p_name, '/', 2) and user_id = (select auth.uid())
        and deleted_at is null
        and (kind in ('personal', 'custom', 'uncategorized') or (kind in ('journal', 'content') and public.is_owner()))
        and (kind <> 'custom' or exists (
          select 1 from public.journals
          where id = notes.journal_id and user_id = (select auth.uid()) and deleted_at is null
        ))
    )
$$;

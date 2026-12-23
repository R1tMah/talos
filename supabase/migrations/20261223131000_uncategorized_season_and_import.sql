alter table public.season_journals drop constraint season_journals_kind_check;
alter table public.season_journals add constraint season_journals_kind_check
  check (kind in ('personal', 'journal', 'content', 'custom', 'uncategorized'));

create or replace function public.set_season_journal(p_season_id uuid, p_kind text, p_journal_id uuid, p_on boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.season_journals;
  v_row public.season_journals;
  v_action uuid;
begin
  if p_kind is null or p_kind not in ('personal', 'journal', 'content', 'custom', 'uncategorized')
     or (p_kind = 'custom') <> (p_journal_id is not null) or p_on is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if (p_kind in ('journal', 'content') and not public.is_owner())
     or not exists (select 1 from public.seasons where id = p_season_id and deleted_at is null)
     or (p_kind = 'custom' and not exists (select 1 from public.journals where id = p_journal_id and deleted_at is null)) then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_before from public.season_journals
  where season_id = p_season_id and kind = p_kind and journal_id is not distinct from p_journal_id
  for update;

  if not found then
    if not p_on then
      return jsonb_build_object('status', 'saved', 'row', null, 'action_id', null);
    end if;
    insert into public.season_journals (season_id, kind, journal_id)
    values (p_season_id, p_kind, p_journal_id)
    returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values ('manual', 'season_journals', v_row.id, null, to_jsonb(v_row))
    returning id into v_action;
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
  end if;

  if (v_before.deleted_at is null) = p_on then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.season_journals set deleted_at = case when p_on then null else now() end
  where id = v_before.id
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values ('manual', 'season_journals', v_row.id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.set_season_journal(uuid, text, uuid, boolean) from public, anon;
grant execute on function public.set_season_journal(uuid, text, uuid, boolean) to authenticated;

create or replace function public.import_journal_entries(p_kind text, p_journal_id uuid, p_entries jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_total int;
  v_ids uuid[];
begin
  if p_kind is null or p_kind not in ('personal', 'journal', 'content', 'custom', 'uncategorized')
     or (p_kind = 'custom') <> (p_journal_id is not null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick a journal.');
  end if;
  if (p_kind in ('journal', 'content') and not public.is_owner())
     or (p_kind = 'custom' and not exists (select 1 from public.journals where id = p_journal_id and deleted_at is null)) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) = 0 then
    return jsonb_build_object('status', 'invalid', 'detail', 'No entries to import.');
  end if;
  v_total := jsonb_array_length(p_entries);
  if v_total > 5000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Import at most 5,000 entries at a time.');
  end if;
  if exists (select 1 from jsonb_array_elements(p_entries) e
             where jsonb_typeof(e->'body') is distinct from 'string' or jsonb_typeof(e->'date') is distinct from 'string') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Every entry needs a date and a body.');
  end if;

  with given as (
    select e.ord, (e.v->>'date')::date as date, nullif(btrim(e.v->>'title'), '') as title, e.v->>'body' as body,
           (e.v->>'created_at')::timestamptz as created_at
    from jsonb_array_elements(p_entries) with ordinality as e(v, ord)
  ),
  first_of_each as (
    select distinct on (date, title, body) * from given order by date, title, body, ord
  ),
  fresh as (
    select f.* from first_of_each f
    where not exists (
      select 1 from public.notes n
      where n.deleted_at is null and n.kind = p_kind and n.journal_id is not distinct from p_journal_id
        and n.logical_date = f.date and n.title is not distinct from f.title and n.body = f.body
    )
  ),
  inserted as (
    insert into public.notes (kind, journal_id, logical_date, title, body, created_at)
    select p_kind, p_journal_id, date, title, body, coalesce(created_at, now()) from fresh order by ord
    returning *
  ),
  logged as (
    insert into public.actions (tool, table_name, row_id, before, after)
    select 'import', 'notes', i.id, null, to_jsonb(i) from inserted i
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_ids from logged;

  return jsonb_build_object('status', 'saved', 'inserted', cardinality(v_ids), 'skipped', v_total - cardinality(v_ids),
                            'action_ids', to_jsonb(v_ids));
end;
$$;

revoke execute on function public.import_journal_entries(text, uuid, jsonb) from public, anon;
grant execute on function public.import_journal_entries(text, uuid, jsonb) to authenticated;

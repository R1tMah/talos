-- Journal archive import: entries a user kept elsewhere, brought into one journal they picked.
-- Each entry is stored as given: the body byte for byte, its date as the logical date, and its
-- timestamp as created_at when the archive has one (otherwise the time of the import).
--
-- Duplicates: an entry is skipped when the same journal already has a live entry with the same
-- date, title and body (or when it repeats an earlier entry in the same file). created_at isn't
-- part of the key, because an archive with dates only gets the import time, which differs on
-- every run, and re-importing the same file must add nothing.
--
-- Every inserted entry logs its own actions row, and the ids come back together, so the app's
-- Undo reverts the whole import at once through undo_actions (all or none).
--
-- p_entries: [{ date: 'YYYY-MM-DD', title: text | null, body: text, created_at: timestamptz | null }]
-- Returns { status: 'saved', inserted, skipped, action_ids } | { status: 'not_found' } | { status: 'invalid', detail }.
create function public.import_journal_entries(p_kind text, p_journal_id uuid, p_entries jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_total int;
  v_ids uuid[];
begin
  if p_kind is null or p_kind not in ('personal', 'journal', 'content', 'custom')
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

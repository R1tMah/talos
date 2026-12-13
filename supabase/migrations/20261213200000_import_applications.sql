-- Import applications from a CSV (Settings > Data, and the Applications tab).
--
-- applications.source is 'import' for a row an import added (null otherwise), and import_id
-- names the import call that last wrote the row: an insert, or a replace of an existing one.
--
-- import_applications(p_rows, p_duplicates): every row in one call, one actions row per row it
-- writes, all ids returned so the app's one Undo reverts the import through undo_actions. The
-- client has already dropped rows it can't use, so a bad row here is a bug or a tampered call:
-- the whole call is refused rather than importing part of it.
--
-- A row whose company and position (any case) match a live application is a duplicate: 'skip'
-- leaves it, 'replace' sets its applied date and status, and its link only when the row gives
-- one. A replace that changes nothing writes nothing.

alter table public.applications
  add column source text check (source = 'import'),
  add column import_id uuid;

-- undo_action refuses when the row no longer equals the action's after, and a row read now has
-- the two new keys, which actions logged before this migration don't. Without this, Undo of any
-- earlier applications write would say it changed since. Null is what those rows hold.
update public.actions
set after = after || '{"source": null, "import_id": null}'::jsonb
where table_name = 'applications' and after is not null and not after ? 'source';

-- A status as the user's live status of that name (any case), or p_default when blank.
-- import_applications has already refused a name that isn't one.
create function public.import_status(p_status text, p_default text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select name from public.application_statuses
     where user_id = (select public.default_user_id()) and deleted_at is null
       and lower(name) = lower(nullif(btrim(coalesce(p_status, '')), ''))
     limit 1),
    p_default)
$$;

create function public.import_applications(p_rows jsonb, p_duplicates text, p_tool text default 'import')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_import uuid := gen_random_uuid();
  v_applied text := public.application_status_name('Applied');
  v_n int;
  v_i int;
  v_at int;
  v_e jsonb;
  v_r record;
  v_company text;
  v_position text;
  v_date date;
  v_raw_date text;
  v_status text;
  v_url text;
  v_before public.applications;
  v_row public.applications;
  v_matched int[] := '{}';
  v_wrote int[] := '{}';
  v_action uuid;
  v_ids uuid[] := '{}';
  v_inserted int := 0;
  v_replaced int := 0;
  v_skipped int := 0;
begin
  if p_duplicates is null or p_duplicates not in ('skip', 'replace') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Duplicates must be skip or replace.');
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Rows must be a list.');
  end if;
  v_n := jsonb_array_length(p_rows);
  if v_n = 0 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Nothing to import.');
  end if;
  if v_n > 5000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'At most 5,000 rows at a time.');
  end if;

  -- Checked in full before anything is written. A bad date raises from the cast, so v_at (a
  -- variable, not rolled back) says which row.
  begin
    -- One pass over the elements: indexing p_rows by position detoasts all of it each time.
    for v_e, v_at in select e, n from jsonb_array_elements(p_rows) with ordinality as t(e, n) loop
      if jsonb_typeof(v_e) is distinct from 'object' then
        return jsonb_build_object('status', 'invalid', 'detail', format('Row %s is not an object.', v_at));
      end if;
      v_company := btrim(coalesce(v_e->>'company', ''));
      v_position := btrim(coalesce(v_e->>'position', ''));
      if v_company = '' or v_position = '' then
        return jsonb_build_object('status', 'invalid', 'detail', format('Row %s: company and position are required.', v_at));
      end if;
      v_raw_date := v_e->>'applied_date';
      if v_raw_date is null or v_raw_date !~ '^\d{4}-\d{2}-\d{2}$'
         or to_char(v_raw_date::date, 'YYYY-MM-DD') <> v_raw_date then
        return jsonb_build_object('status', 'invalid', 'detail', format('Row %s: the date must be YYYY-MM-DD.', v_at));
      end if;
      v_status := nullif(btrim(coalesce(v_e->>'status', '')), '');
      if v_status is not null and not exists (
        select 1 from public.application_statuses
        where user_id = (select public.default_user_id()) and deleted_at is null and lower(name) = lower(v_status)) then
        return jsonb_build_object('status', 'invalid', 'detail', format('Row %s: no status named %s.', v_at, v_status));
      end if;
      v_url := nullif(btrim(coalesce(v_e->>'link', '')), '');
      if v_url is not null and (length(v_url) > 2048 or v_url !~* '^https?://') then
        return jsonb_build_object('status', 'invalid', 'detail', format('Row %s: the link must start with http:// or https://.', v_at));
      end if;
    end loop;
  exception
    when invalid_datetime_format or datetime_field_overflow then
      return jsonb_build_object('status', 'invalid', 'detail', format('Row %s: the date must be YYYY-MM-DD.', v_at));
  end;

  select min(n) into v_i from (
    select n, row_number() over (partition by lower(btrim(e->>'company')), lower(btrim(e->>'position')) order by n) as k
    from jsonb_array_elements(p_rows) with ordinality as t(e, n)
  ) r where k > 1;
  if v_i is not null then
    return jsonb_build_object('status', 'invalid', 'detail', format('Row %s repeats an earlier row.', v_i));
  end if;

  -- Duplicates first, then new rows, each in one query. A lookup per row would scan the whole
  -- table each time: lower() isn't leakproof, so under RLS no index on it is used.
  for v_r in
    select t.n, t.e, a as app
    from jsonb_array_elements(p_rows) with ordinality as t(e, n)
    join public.applications a
      on a.deleted_at is null
     and lower(a.company) = lower(btrim(t.e->>'company')) and lower(a.position) = lower(btrim(t.e->>'position'))
    order by t.n, a.created_at
    for update of a
  loop
    v_before := v_r.app;
    v_date := (v_r.e->>'applied_date')::date;
    v_status := public.import_status(v_r.e->>'status', v_applied);
    v_url := nullif(btrim(coalesce(v_r.e->>'link', '')), '');
    v_matched := v_matched || v_r.n::int;
    if p_duplicates = 'skip'
       or (v_before.applied_date = v_date and v_before.status = v_status
           and v_before.posting_url is not distinct from coalesce(v_url, v_before.posting_url)) then
      continue;
    end if;
    update public.applications
    set applied_date = v_date, status = v_status, posting_url = coalesce(v_url, posting_url), import_id = v_import
    where id = v_before.id
    returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'applications', v_row.id, to_jsonb(v_before), to_jsonb(v_row))
    returning id into v_action;
    v_ids := v_ids || v_action;
    v_wrote := v_wrote || v_r.n::int;
  end loop;
  select count(distinct m) into v_skipped from unnest(v_matched) m where m <> all (v_wrote);
  select count(distinct m) into v_replaced from unnest(v_wrote) m;

  for v_e in
    select t.e
    from jsonb_array_elements(p_rows) with ordinality as t(e, n)
    where t.n <> all (v_matched)
    order by t.n
  loop
    insert into public.applications (company, position, applied_date, status, posting_url, source, import_id)
    values (btrim(v_e->>'company'), btrim(v_e->>'position'), (v_e->>'applied_date')::date,
            public.import_status(v_e->>'status', v_applied), nullif(btrim(coalesce(v_e->>'link', '')), ''), 'import', v_import)
    returning * into v_row;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'applications', v_row.id, null, to_jsonb(v_row))
    returning id into v_action;
    v_ids := v_ids || v_action;
    v_inserted := v_inserted + 1;
  end loop;

  return jsonb_build_object(
    'status', 'saved', 'import_id', v_import,
    'inserted', v_inserted, 'replaced', v_replaced, 'skipped', v_skipped,
    'action_ids', to_jsonb(v_ids)
  );
end;
$$;

revoke execute on function public.import_applications(jsonb, text, text), public.import_status(text, text) from public, anon;
grant execute on function public.import_applications(jsonb, text, text), public.import_status(text, text) to authenticated;

-- Resume Studio, slice 4 (extras): purging removed resume files.
--
-- Removing a resume (remove_resume_file, slice 1) soft-deletes its row and keeps the PDF,
-- so Undo works. "Purge removed files" in Settings > Resumes is the owner's explicit,
-- permanent step after that: it marks every removed row purged (pdf_purged_at) and the app
-- then deletes those PDFs, plus orphans (objects no row references, e.g. an upload whose
-- attach response was lost), through the Storage API. A purged row never lists, restores
-- or un-purges again.
--
-- Order matters: rows are marked first (begin_resume_purge), in one transaction with an
-- actions row, and only then are files deleted. Storage lets a file be deleted only once
-- its row is marked (policy below), so there is never a live row pointing at a deleted
-- file, and a failed or interrupted delete is simply retried by the next purge.
--
-- Same conventions as slice 1: functions are security invoker (owner-only RLS applies),
-- errors name ids and tables only, no DELETE grant on any table. This migration does not
-- touch public.undoable_table.

-- ---- The purged mark ------------------------------------------------------------------------
alter table public.application_resumes
  add column pdf_purged_at timestamptz,
  -- A purged row stays removed: nothing can bring back a row whose file is gone.
  add constraint purged_stays_removed check (pdf_purged_at is null or deleted_at is not null);

-- Undo compares the live row with the action's logged row as a whole. Rows logged before
-- this column existed lack the key, so without this every earlier application_resumes
-- action would come back as 'conflict'. Adding it as null matches what the column holds.
update public.actions
set before = case when before is not null and not before ? 'pdf_purged_at'
                  then before || '{"pdf_purged_at": null}'::jsonb else before end,
    after = case when after is not null and not after ? 'pdf_purged_at'
                 then after || '{"pdf_purged_at": null}'::jsonb else after end
where table_name = 'application_resumes' and row_id is not null
  and ((before is not null and not before ? 'pdf_purged_at') or (after is not null and not after ? 'pdf_purged_at'));

-- Purging is one-way. Undo of a remove whose file was purged already reports 'conflict'
-- (the live row now carries pdf_purged_at, which no earlier action logged), and the check
-- above keeps a purged row removed. This trigger closes the last gap: an Undo that read
-- the row just before a purge committed would otherwise write back the pre-purge row
-- (pdf_purged_at null, deleted_at null). Now that write fails instead.
create function public.keep_resume_purged()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.pdf_purged_at is not null and new.pdf_purged_at is distinct from old.pdf_purged_at then
    raise exception 'application_resumes %: a purged file cannot be restored', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger application_resumes_keep_purged
before update on public.application_resumes
for each row execute function public.keep_resume_purged();

-- ---- Download all resumes ------------------------------------------------------------------
-- Every resume PDF that isn't removed, oldest first, wherever it's attached (an application,
-- a to-apply item, or an application since deleted by Undo: the row itself isn't removed).
-- The app downloads each through Storage and zips them under pdf_name.
create function public.list_resume_pdfs()
returns setof public.application_resumes
language sql
stable
set search_path = ''
as $$
  select f.* from public.application_resumes f
  where f.deleted_at is null and f.pdf_path is not null
  order by f.created_at, f.id
$$;

-- ---- Retry of an attach whose response was lost ------------------------------------------------
-- Whether an uploaded path is already recorded: 'live', 'removed' (attached, then removed,
-- purged or not), or 'none'. The app re-uploads on a stale Retry only for 'none', so a lost
-- response never ends with the same PDF attached twice.
create function public.resume_path_state(p_path text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select case when f.deleted_at is null then 'live' else 'removed' end
                   from public.application_resumes f where f.pdf_path = p_path), 'none')
$$;

-- ---- What a purge would delete -------------------------------------------------------------
-- Orphans: objects in the bucket that no row references, named the way the app names
-- uploads ('<uuid>/<uuid>.pdf', the same shape the insert and delete policies take), and
-- over a day old. A day, not minutes: an upload whose attach response was lost is retried
-- from the page it was chosen on, so a stray file that old is never about to be attached.
-- The delete policy below uses this same rule.
create function public.resume_orphan_paths()
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'resumes'
    and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.application_resumes f where f.pdf_path = o.name)
  order by o.name
$$;

-- A resume row's version: how many actions rows it has. Every change to a row (attach,
-- remove, Undo, Redo, the move when applying) logs one, so the version moves on every
-- transition, including a Redo that writes back an earlier deleted_at. The confirm step
-- carries it, and a purge takes a row only at the version the owner saw.
create function public.resume_row_version(p_id uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select count(*)::int from public.actions a where a.table_name = 'application_resumes' and a.row_id = p_id
$$;

-- What the "Purge removed files (N)" button offers, so the confirm step names exactly what
-- will go: `rows`, the removed rows not yet purged (`removed` of them), each with its
-- version; `orphan_paths`, the stray uploads (`orphans`); `leftover`, purged rows whose
-- file is still stored (an earlier purge's delete failed; already confirmed, so retried
-- without asking again). `files` is how many PDFs a purge would delete.
create function public.resume_purge_status()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with removed as (
    select f.id, f.created_at, public.resume_row_version(f.id) as version,
           exists (select 1 from storage.objects o where o.bucket_id = 'resumes' and o.name = f.pdf_path) as stored
    from public.application_resumes f
    where f.deleted_at is not null and f.pdf_purged_at is null and f.pdf_path is not null
  ), leftover as (
    select f.pdf_path
    from public.application_resumes f
    join storage.objects o on o.bucket_id = 'resumes' and o.name = f.pdf_path
    where f.pdf_purged_at is not null
  ), orphans as (
    select p from public.resume_orphan_paths() p
  )
  select jsonb_build_object(
    'removed', (select count(*) from removed),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'version', r.version) order by r.created_at, r.id), '[]'::jsonb)
             from removed r),
    'leftover', (select count(*) from leftover),
    'orphans', (select count(*) from orphans),
    'orphan_paths', (select coalesce(jsonb_agg(o.p order by o.p), '[]'::jsonb) from orphans o),
    'files', (select count(*) from removed where stored) + (select count(*) from leftover) + (select count(*) from orphans)
  )
$$;

-- ---- Purge, step 1: mark the rows ------------------------------------------------------------
-- Purges what the owner confirmed and nothing more, by one rule: p_rows are the rows the
-- confirm step showed (resume_purge_status's `rows`, each id with its version) and
-- p_orphans its stray uploads; a row is purged only if it's still removed at that same
-- version, and an orphan only if it's still an orphan. Anything else (restored, restored
-- and removed again, Undo then Redo, already purged by another tab, an upload since
-- attached) is left alone and counted in `skipped`. Rows locked first, so a concurrent
-- change waits or is seen.
--
-- Records one actions row whenever it marks rows or releases files to delete: before and
-- after are the marked rows as arrays, and after also lists the orphan paths and every
-- path released (`paths`, which includes earlier purged rows whose file is still stored,
-- so a retry of a failed delete is logged too). row_id is null, so it's never undoable
-- (undo_action skips it when picking the latest, and refuses it by id), the same way
-- settings writes are logged. Nothing to mark or delete: 'unchanged', no actions row.
create function public.begin_resume_purge(p_rows jsonb, p_orphans text[], p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_orphans text[];
  v_paths text[];
  v_action uuid;
  v_asked int := 0;
  v_marked int;
  v_ids uuid[];
begin
  if p_rows is not null and jsonb_typeof(p_rows) = 'array' then
    v_asked := jsonb_array_length(p_rows);
  end if;

  -- One attach or purge at a time (attach_resume_pdf takes the same lock).
  perform pg_advisory_xact_lock(hashtext('public.application_resumes.pdf_name'));

  -- Lock the confirmed rows, then check them as they are now.
  perform 1 from public.application_resumes f
  where f.id in (select (x->>'id')::uuid from jsonb_array_elements(case when v_asked > 0 then p_rows else '[]'::jsonb end) x)
  for update;

  select coalesce(array_agg(f.id), '{}') into v_ids
  from public.application_resumes f
  join jsonb_to_recordset(case when v_asked > 0 then p_rows else '[]'::jsonb end) as c(id uuid, version int) on c.id = f.id
  where f.deleted_at is not null and f.pdf_purged_at is null and f.pdf_path is not null
    and public.resume_row_version(f.id) = c.version;

  with picked as (
    select f.* from public.application_resumes f where f.id = any (v_ids)
  ), marked as (
    update public.application_resumes t
    set pdf_purged_at = now()
    from picked p
    where t.id = p.id
    returning t.*
  )
  select (select jsonb_agg(to_jsonb(p) order by p.created_at, p.id) from picked p),
         (select jsonb_agg(to_jsonb(m) order by m.created_at, m.id) from marked m)
    into v_before, v_after;

  select coalesce(array_agg(p order by p), '{}') into v_orphans
  from public.resume_orphan_paths() p
  where p = any (coalesce(p_orphans, '{}'));

  select coalesce(array_agg(f.pdf_path order by f.pdf_path), '{}') into v_paths
  from public.application_resumes f
  join storage.objects o on o.bucket_id = 'resumes' and o.name = f.pdf_path
  where f.pdf_purged_at is not null;
  v_paths := v_paths || v_orphans;
  v_marked := coalesce(jsonb_array_length(v_after), 0);

  if v_marked = 0 and cardinality(v_paths) = 0 then
    return jsonb_build_object('status', 'unchanged', 'paths', '[]'::jsonb, 'marked', 0,
                              'skipped', v_asked + coalesce(cardinality(p_orphans), 0), 'action_id', null);
  end if;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_resumes', null,
          jsonb_build_object('purge', coalesce(v_before, '[]'::jsonb)),
          jsonb_build_object('purge', coalesce(v_after, '[]'::jsonb), 'orphans', to_jsonb(v_orphans), 'paths', to_jsonb(v_paths)))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'paths', to_jsonb(v_paths), 'marked', v_marked,
                            'skipped', (v_asked - v_marked) + (coalesce(cardinality(p_orphans), 0) - cardinality(v_orphans)),
                            'action_id', v_action);
end;
$$;

-- ---- Purge, step 2: Storage may delete only what step 1 released -----------------------------
-- The owner may delete a resume PDF only when its row is purged, or when no row references
-- it and it's an orphan as resume_orphan_paths defines one (over a day old). A live or
-- merely removed row's file can't be deleted at all, so Undo of a plain remove always
-- finds its file.
create policy resumes_owner_purge on storage.objects for delete to authenticated
  using (
    bucket_id = 'resumes' and (select public.is_owner())
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    and (
      exists (select 1 from public.application_resumes f where f.pdf_path = objects.name and f.pdf_purged_at is not null)
      or (
        objects.created_at < now() - interval '24 hours'
        and not exists (select 1 from public.application_resumes f where f.pdf_path = objects.name)
      )
    )
  );

-- ---- Execute rights ---------------------------------------------------------------------------
revoke execute on function
  public.keep_resume_purged(),
  public.resume_path_state(text),
  public.resume_row_version(uuid),
  public.list_resume_pdfs(),
  public.resume_orphan_paths(),
  public.resume_purge_status(),
  public.begin_resume_purge(jsonb, text[], text)
from public, anon;

grant execute on function
  public.list_resume_pdfs(),
  public.resume_path_state(text),
  public.resume_row_version(uuid),
  public.resume_orphan_paths(),
  public.resume_purge_status(),
  public.begin_resume_purge(jsonb, text[], text)
to authenticated;

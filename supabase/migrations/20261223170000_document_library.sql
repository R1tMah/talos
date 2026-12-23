-- Recruiting 9C: the document library. A user keeps their own career documents (resumes, CVs,
-- cover letters, portfolios, anything else) as named documents with versions, and an
-- application records exactly which version was intended or submitted. No LaTeX, AI or
-- extension involved. The contract is docs/recruiting/document-library-contract.md.
--
--   documents              a user-named library item; current_version_id is its working copy.
--   document_versions      one immutable version: a file in the private 'documents' bucket, or
--                          a link. Only its label, archived_at and deleted_at ever change.
--   opportunity_documents  an opportunity's reference to one version (contract §4: keyed by
--                          opportunity_id, so applying moves nothing), with a snapshot of what
--                          the user saw when linking, so later library changes never alter it.
--
-- Nothing existing changes: application_resumes and job_attachments keep their rows, paths and
-- buckets (contract §8: Undo compares rows exactly). Their files are listed read-only by
-- list_legacy_document_files, and copying one in makes a new version (source 'legacy_copy').
--
-- Same conventions as job_attachments: security-invoker writes returning
-- { status, row, action_id }, each logging public.actions; soft delete only; no DELETE grant.
-- A write that changes several rows also returns action_ids in the order written, and
-- action_id is the last of them: undo them newest first (undo_actions).
--
-- Privacy: these are the user's own documents. No chat tool, MCP tool, review packet, weekly
-- email or AI path reads them; errors name ids and tables only.

-- ==== Tables ================================================================================
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  kind text not null check (kind in ('resume', 'cv', 'cover_letter', 'portfolio', 'other')),
  name text not null check (name ~ '\S' and length(name) <= 200),
  -- The working copy: what a picker offers first. Null when the document has none.
  current_version_id uuid,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  document_id uuid not null references public.documents (id),
  format text not null check (format in ('file', 'link')),
  -- How it came to be. 'builder' is 9D's (advanced resume sources); nothing here writes it.
  source text not null check (source in ('upload', 'link', 'duplicate', 'legacy_copy', 'builder')),
  label text check (label ~ '\S' and length(label) <= 200),
  -- file: '{user_id}/{document_id it was first uploaded to}/{uuid}' in the 'documents' bucket.
  -- A duplicate shares its original's object, so its path may name another document.
  file_path text,
  file_name text,                      -- the file's own name when uploaded (its download name)
  file_type text,                      -- as Storage recorded it
  file_bytes int,                      -- as Storage recorded it
  url text,                            -- link: http(s), at most 2,048 characters
  duplicated_from_id uuid references public.document_versions (id),
  copied_from_table text check (copied_from_table in ('application_resumes', 'job_attachments')),
  copied_from_id uuid,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint format_shape check (
    (format = 'file' and file_path is not null and file_name is not null and file_type is not null
     and file_bytes > 0 and url is null)
    or (format = 'link' and url is not null and url ~* '^https?://\S+$' and length(url) <= 2048
        and file_path is null and file_name is null and file_type is null and file_bytes is null)
  ),
  -- Storage reads only the caller's folder; a row can't point anywhere else.
  constraint own_folder check (file_path is null or starts_with(file_path, user_id::text || '/')),
  constraint source_shape check (
    (source <> 'link' or format = 'link')
    and (source not in ('upload', 'legacy_copy') or format = 'file')
    and ((source = 'duplicate') = (duplicated_from_id is not null))
    and ((source = 'legacy_copy') = (copied_from_table is not null and copied_from_id is not null))
    and (copied_from_table is null) = (copied_from_id is null)
  ),
  constraint document_version_pair unique (document_id, id)
);

-- The working copy is a version of the same document. Documents and versions point at each
-- other, and account deletion and the demo reset delete table by table (each its own
-- transaction in the reset), so a hard-deleted version clears the pointer rather than block.
-- Nothing else hard-deletes.
alter table public.documents
  add constraint documents_current_version_fkey foreign key (id, current_version_id)
  references public.document_versions (document_id, id) on delete set null (current_version_id);

create index documents_user on public.documents (user_id, updated_at desc);
create index document_versions_document on public.document_versions (document_id, created_at desc);
-- One row per uploaded object (a retry finds its own); duplicates share their original's.
create unique index document_versions_file_path on public.document_versions (user_id, file_path)
  where file_path is not null and source <> 'duplicate';
create index document_versions_copied_from on public.document_versions (user_id, copied_from_id) where copied_from_id is not null;

create table public.opportunity_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  -- A to-apply or application id (contract §4), so no foreign key. Read back through
  -- opportunity_id(opportunity_id).
  opportunity_id uuid not null,
  version_id uuid not null references public.document_versions (id),
  document_id uuid not null references public.documents (id),
  use text not null check (use in ('intended', 'submitted')),
  submitted_at timestamptz,
  -- The snapshot: what the user saw when linking, set by the insert trigger from the version and
  -- its document. Never changes, whatever happens to them later.
  document_name text not null,
  document_kind text not null,
  version_label text,
  format text not null check (format in ('file', 'link')),
  file_path text,
  file_name text,
  file_type text,
  file_bytes int,
  url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint submitted_shape check ((use = 'submitted') = (submitted_at is not null)),
  constraint own_folder check (file_path is null or starts_with(file_path, user_id::text || '/'))
);

create index opportunity_documents_opportunity on public.opportunity_documents (user_id, opportunity_id);
create index opportunity_documents_version on public.opportunity_documents (version_id);

-- ==== Access: own rows only, no DELETE =======================================================
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.opportunity_documents enable row level security;
revoke all on public.documents, public.document_versions, public.opportunity_documents from anon, authenticated;
grant select, insert, update on public.documents, public.document_versions, public.opportunity_documents to authenticated;
create policy owner_all on public.documents for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.document_versions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_all on public.opportunity_documents for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ==== Integrity triggers ======================================================================
-- Foreign keys are checked without RLS, so a direct insert could name another user's document
-- or version. These run as the caller (security invoker), so RLS hides other users' rows and
-- the reference is refused. The service role sees every row; its writes name the user.

-- A version: its document must be the caller's (and the same user's). Content never changes
-- after insert: Undo rewrites the whole row with the same values, which passes.
create function public.document_version_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.documents d where d.id = new.document_id and d.user_id = new.user_id) then
      raise exception 'document_versions: document % not found', new.document_id using errcode = '23503';
    end if;
    if new.duplicated_from_id is not null
       and not exists (select 1 from public.document_versions v where v.id = new.duplicated_from_id and v.user_id = new.user_id) then
      raise exception 'document_versions: version % not found', new.duplicated_from_id using errcode = '23503';
    end if;
    return new;
  end if;
  if (new.document_id, new.format, new.source, new.file_path, new.file_name, new.file_type, new.file_bytes, new.url,
      new.duplicated_from_id, new.copied_from_table, new.copied_from_id, new.created_at, new.user_id)
     is distinct from
     (old.document_id, old.format, old.source, old.file_path, old.file_name, old.file_type, old.file_bytes, old.url,
      old.duplicated_from_id, old.copied_from_table, old.copied_from_id, old.created_at, old.user_id) then
    raise exception 'document_versions %: a version''s content can''t change', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger document_versions_guard
before insert or update on public.document_versions
for each row execute function public.document_version_guard();

-- A link: the opportunity must be the caller's, and the version too (its live document's). The
-- snapshot is taken here, from what the version and document are right now, whatever the
-- insert supplied. After that only use, submitted_at, updated_at and deleted_at change.
create function public.opportunity_document_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_version public.document_versions;
  v_doc public.documents;
begin
  if tg_op = 'INSERT' then
    if public.opportunity_id(new.opportunity_id) is null then
      raise exception 'opportunity_documents: opportunity % not found', new.opportunity_id using errcode = '23503';
    end if;
    select * into v_version from public.document_versions v where v.id = new.version_id and v.user_id = new.user_id;
    if not found then
      raise exception 'opportunity_documents: version % not found', new.version_id using errcode = '23503';
    end if;
    select * into v_doc from public.documents d where d.id = v_version.document_id;
    new.document_id := v_doc.id;
    new.document_name := v_doc.name;
    new.document_kind := v_doc.kind;
    new.version_label := v_version.label;
    new.format := v_version.format;
    new.file_path := v_version.file_path;
    new.file_name := v_version.file_name;
    new.file_type := v_version.file_type;
    new.file_bytes := v_version.file_bytes;
    new.url := v_version.url;
    return new;
  end if;
  if (new.opportunity_id, new.version_id, new.document_id, new.document_name, new.document_kind, new.version_label,
      new.format, new.file_path, new.file_name, new.file_type, new.file_bytes, new.url, new.created_at, new.user_id)
     is distinct from
     (old.opportunity_id, old.version_id, old.document_id, old.document_name, old.document_kind, old.version_label,
      old.format, old.file_path, old.file_name, old.file_type, old.file_bytes, old.url, old.created_at, old.user_id) then
    raise exception 'opportunity_documents %: a link''s version and snapshot can''t change', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger opportunity_documents_guard
before insert or update on public.opportunity_documents
for each row execute function public.opportunity_document_guard();

-- ==== Private file storage ====================================================================
-- Files at '{user_id}/{document_id}/{uuid}': no name the user chose, no public URL, the types
-- job attachments allow (job_attachment_types(), so there's one list) and 10 MB, enforced by
-- Storage, read through signed links. Insert and read only in the caller's own folder. No
-- update policy (a file is never replaced) and no delete policy: removing is soft, so Undo
-- always finds the file. Its own bucket, so the job-attachments purge (stray uploads over a
-- day old) never sees library files. account_storage_paths lists every object under
-- {user_id}/ in any bucket, so deleting an account takes these too.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, public.job_attachment_types())
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy documents_read on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy documents_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );

-- ==== Writes ==================================================================================
-- Every write: { status: 'saved', row, action_id[, action_ids] } (action_id null when nothing
-- changed) | { status: 'not_found' } (no such row the caller can see: also the cross-user
-- guard) | { status: 'invalid', detail }.

-- Adds a version to one of the caller's live documents, from exactly one of:
--   p_path (+ p_file_name)   a file the app uploaded to '{user}/{p_document_id}/{uuid}'; its type
--                            and size are read from Storage, never from the caller;
--   p_url                    a link (http(s), no spaces, at most 2,048 characters; the app
--                            normalizes a bare host first);
--   p_from_version_id        a duplicate of another live version of the caller's (any document):
--                            same content, the same stored object;
-- p_copied_from_table/_id (with p_path) record that it copies a legacy file (an
-- application_resumes or job_attachments row of the caller's), source 'legacy_copy'.
-- p_label is optional (blank: none). With p_make_current it also becomes the working copy
-- (a second action). A retry with the same p_path finds its own version: saved, no action.
create function public.add_document_version(
  p_document_id uuid,
  p_path text default null,
  p_file_name text default null,
  p_url text default null,
  p_from_version_id uuid default null,
  p_label text default null,
  p_make_current boolean default true,
  p_copied_from_table text default null,
  p_copied_from_id uuid default null,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_doc_after public.documents;
  v_from public.document_versions;
  v_row public.document_versions;
  v_label text := nullif(btrim(coalesce(p_label, ''), E' \t\r\n'), '');
  v_url text;
  v_size bigint;
  v_mime text;
  v_name text;
  v_action uuid;
  v_doc_action uuid;
begin
  if (p_path is not null)::int + (p_url is not null)::int + (p_from_version_id is not null)::int <> 1 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Give a file, a link or a version to copy.');
  end if;
  if (p_copied_from_table is null) <> (p_copied_from_id is null) or (p_copied_from_table is not null and p_path is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'A copied file needs its upload and its source.');
  end if;
  if length(v_label) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The label is over 200 characters.');
  end if;

  select * into v_doc from public.documents where id = p_document_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if p_path is not null then
    if (select auth.uid()) is null
       or p_path !~ ('^' || (select auth.uid())::text || '/' || p_document_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      return jsonb_build_object('status', 'invalid', 'detail', 'Bad file path.');
    end if;

    -- A retry after a lost response finds its own version.
    select * into v_row from public.document_versions where file_path = p_path and source <> 'duplicate';
    if found then
      if v_row.document_id = p_document_id and v_row.deleted_at is null then
        return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'document', to_jsonb(v_doc), 'action_id', null);
      end if;
      return jsonb_build_object('status', 'invalid', 'detail', 'That file is already in the library.');
    end if;

    select (o.metadata->>'size')::bigint, o.metadata->>'mimetype' into v_size, v_mime
    from storage.objects o
    where o.bucket_id = 'documents' and o.name = p_path;
    if not found then
      return jsonb_build_object('status', 'invalid', 'detail', 'The file was not uploaded.');
    end if;
    if v_mime is null or not (v_mime = any (public.job_attachment_types())) then
      return jsonb_build_object('status', 'invalid', 'detail', 'That type of file can''t be added.');
    end if;
    if v_size is null or v_size <= 0 or v_size > 10485760 then
      return jsonb_build_object('status', 'invalid', 'detail', 'The file must be at most 10 MB.');
    end if;
    v_name := left(btrim(regexp_replace(coalesce(p_file_name, ''), '[[:cntrl:]/\\]', '', 'g')), 200);
    if v_name = '' then
      v_name := 'file';
    end if;

    if p_copied_from_table = 'application_resumes' then
      perform 1 from public.application_resumes f
      where f.id = p_copied_from_id and f.pdf_path is not null and f.deleted_at is null and f.pdf_purged_at is null;
      if not found then
        return jsonb_build_object('status', 'not_found');
      end if;
    elsif p_copied_from_table = 'job_attachments' then
      perform 1 from public.job_attachments f
      where f.id = p_copied_from_id and f.kind = 'file' and f.deleted_at is null and f.file_purged_at is null;
      if not found then
        return jsonb_build_object('status', 'not_found');
      end if;
    elsif p_copied_from_table is not null then
      return jsonb_build_object('status', 'invalid', 'detail', 'Bad source table.');
    end if;

    insert into public.document_versions (document_id, format, source, label, file_path, file_name, file_type, file_bytes,
                                          copied_from_table, copied_from_id)
    values (p_document_id, 'file', case when p_copied_from_table is null then 'upload' else 'legacy_copy' end, v_label,
            p_path, v_name, v_mime, v_size::int, p_copied_from_table, p_copied_from_id)
    returning * into v_row;
  elsif p_url is not null then
    v_url := btrim(p_url, E' \t\r\n');
    if v_url !~* '^https?://\S+$' then
      return jsonb_build_object('status', 'invalid', 'detail', 'That isn''t a web link.');
    end if;
    if length(v_url) > 2048 then
      return jsonb_build_object('status', 'invalid', 'detail', 'The link is over 2,048 characters.');
    end if;
    insert into public.document_versions (document_id, format, source, label, url)
    values (p_document_id, 'link', 'link', v_label, v_url)
    returning * into v_row;
  else
    select v.* into v_from
    from public.document_versions v
    join public.documents d on d.id = v.document_id and d.deleted_at is null
    where v.id = p_from_version_id and v.deleted_at is null;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    insert into public.document_versions (document_id, format, source, label, file_path, file_name, file_type, file_bytes, url,
                                          duplicated_from_id)
    values (p_document_id, v_from.format, 'duplicate', coalesce(v_label, v_from.label), v_from.file_path, v_from.file_name,
            v_from.file_type, v_from.file_bytes, v_from.url, v_from.id)
    returning * into v_row;
  end if;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'document_versions', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  if not coalesce(p_make_current, false) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'document', to_jsonb(v_doc),
                              'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
  end if;

  update public.documents set current_version_id = v_row.id, updated_at = now()
  where id = p_document_id
  returning * into v_doc_after;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'documents', p_document_id, to_jsonb(v_doc), to_jsonb(v_doc_after))
  returning id into v_doc_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'document', to_jsonb(v_doc_after),
                            'action_id', v_doc_action, 'action_ids', jsonb_build_array(v_action, v_doc_action));
end;
$$;

-- A new document, optionally with its first version in the same call (the one-step upload):
-- give one of p_path, p_url, p_from_version_id as add_document_version takes them, and it
-- becomes the working copy. p_document_id is the id the app chose for the upload's folder
-- (required with p_path; generated otherwise). A retry with the same p_document_id finds the
-- document it made: saved, no action. row is the document; version is its first version.
create function public.create_document(
  p_kind text,
  p_name text,
  p_document_id uuid default null,
  p_path text default null,
  p_file_name text default null,
  p_url text default null,
  p_from_version_id uuid default null,
  p_label text default null,
  p_copied_from_table text default null,
  p_copied_from_id uuid default null,
  p_tool text default 'manual'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''), E' \t\r\n');
  v_doc public.documents;
  v_version public.document_versions;
  v_action uuid;
  v_out jsonb;
begin
  if p_kind is null or p_kind not in ('resume', 'cv', 'cover_letter', 'portfolio', 'other') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick a type of document.');
  end if;
  if v_name = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'A name is required.');
  end if;
  if length(v_name) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The name is over 200 characters.');
  end if;
  if (p_path is not null)::int + (p_url is not null)::int + (p_from_version_id is not null)::int > 1 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Give a file, a link or a version to copy.');
  end if;
  if p_path is not null and p_document_id is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Bad file path.');
  end if;
  if length(btrim(coalesce(p_label, ''), E' \t\r\n')) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The label is over 200 characters.');
  end if;

  if p_document_id is not null then
    select * into v_doc from public.documents where id = p_document_id;
    if found then
      if v_doc.deleted_at is null then
        select * into v_version from public.document_versions where id = v_doc.current_version_id;
        return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_doc),
                                  'version', case when v_version.id is null then null else to_jsonb(v_version) end, 'action_id', null);
      end if;
      return jsonb_build_object('status', 'invalid', 'detail', 'That document was removed.');
    end if;
  end if;

  begin
    insert into public.documents (id, kind, name)
    values (coalesce(p_document_id, gen_random_uuid()), p_kind, v_name)
    returning * into v_doc;
  exception when unique_violation then
    -- Another user's id: theirs is invisible, so say nothing about it.
    return jsonb_build_object('status', 'invalid', 'detail', 'Bad document id.');
  end;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'documents', v_doc.id, null, to_jsonb(v_doc))
  returning id into v_action;

  if p_path is null and p_url is null and p_from_version_id is null then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_doc), 'version', null,
                              'action_id', v_action, 'action_ids', jsonb_build_array(v_action));
  end if;

  v_out := public.add_document_version(v_doc.id, p_path, p_file_name, p_url, p_from_version_id, p_label, true,
                                       p_copied_from_table, p_copied_from_id, p_tool);
  if v_out->>'status' <> 'saved' then
    -- Nothing half-made: the document goes with the version that couldn't be added.
    raise exception using errcode = 'P0001', message = 'create_document: ' || (v_out::text);
  end if;
  return jsonb_build_object('status', 'saved', 'row', v_out->'document', 'version', v_out->'row',
                            'action_id', v_out->'action_id', 'action_ids', jsonb_build_array(v_action) || (v_out->'action_ids'));
exception
  when raise_exception then
    if sqlerrm like 'create_document: %' then
      return substr(sqlerrm, length('create_document: ') + 1)::jsonb;
    end if;
    raise;
end;
$$;

-- Renames a document and/or changes its kind. Null keeps that part. Unchanged: no action.
create function public.update_document(p_document_id uuid, p_name text default null, p_kind text default null,
                                       p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.documents;
  v_row public.documents;
  v_name text;
  v_kind text;
  v_action uuid;
begin
  select * into v_before from public.documents where id = p_document_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  v_name := coalesce(btrim(p_name, E' \t\r\n'), v_before.name);
  v_kind := coalesce(p_kind, v_before.kind);
  if v_name = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'A name is required.');
  end if;
  if length(v_name) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The name is over 200 characters.');
  end if;
  if v_kind not in ('resume', 'cv', 'cover_letter', 'portfolio', 'other') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick a type of document.');
  end if;
  if v_name = v_before.name and v_kind = v_before.kind then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.documents set name = v_name, kind = v_kind, updated_at = now()
  where id = p_document_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'documents', p_document_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Sets the working copy to one of the document's live, unarchived versions, or clears it (null).
create function public.set_document_working_copy(p_document_id uuid, p_version_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.documents;
  v_row public.documents;
  v_version public.document_versions;
  v_action uuid;
begin
  select * into v_before from public.documents where id = p_document_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_version_id is not null then
    select * into v_version from public.document_versions
    where id = p_version_id and document_id = p_document_id and deleted_at is null;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    if v_version.archived_at is not null then
      return jsonb_build_object('status', 'invalid', 'detail', 'Unarchive that version first.');
    end if;
  end if;
  if v_before.current_version_id is not distinct from p_version_id then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.documents set current_version_id = p_version_id, updated_at = now()
  where id = p_document_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'documents', p_document_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- A version's label (blank clears it). Archived versions can be relabelled; removed ones can't.
create function public.set_document_version_label(p_version_id uuid, p_label text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.document_versions;
  v_row public.document_versions;
  v_label text := nullif(btrim(coalesce(p_label, ''), E' \t\r\n'), '');
  v_action uuid;
begin
  select v.* into v_before from public.document_versions v
  join public.documents d on d.id = v.document_id and d.deleted_at is null
  where v.id = p_version_id and v.deleted_at is null
  for update of v;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if length(v_label) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The label is over 200 characters.');
  end if;
  if v_label is not distinct from v_before.label then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.document_versions set label = v_label, updated_at = now()
  where id = p_version_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'document_versions', p_version_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Archives (p_archived true) or unarchives a document. Its versions and every application's
-- links are untouched. Unchanged: no action.
create function public.archive_document(p_document_id uuid, p_archived boolean default true, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.documents;
  v_row public.documents;
  v_action uuid;
begin
  select * into v_before from public.documents where id = p_document_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (v_before.archived_at is not null) = coalesce(p_archived, true) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;
  update public.documents
  set archived_at = case when coalesce(p_archived, true) then now() end, updated_at = now()
  where id = p_document_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'documents', p_document_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Soft delete of a document. Its versions stay as they are (hidden with it), its files stay,
-- and applications that link one of its versions keep their snapshot and file.
create function public.remove_document(p_document_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.documents;
  v_row public.documents;
  v_action uuid;
begin
  select * into v_before from public.documents where id = p_document_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.documents set deleted_at = now(), updated_at = now()
  where id = p_document_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'documents', p_document_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Archives, unarchives or removes (soft) one version: what changes p_change is ('archive',
-- 'unarchive', 'remove'). Archiving or removing the working copy also clears it (a first
-- action on the document). Applications that link the version keep their snapshot and file.
create function public.change_document_version(p_version_id uuid, p_change text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.document_versions;
  v_row public.document_versions;
  v_doc public.documents;
  v_doc_after public.documents;
  v_ids jsonb := '[]'::jsonb;
  v_action uuid;
begin
  if p_change is null or p_change not in ('archive', 'unarchive', 'remove') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Archive, unarchive or remove.');
  end if;
  select v.* into v_before from public.document_versions v
  join public.documents d on d.id = v.document_id and d.deleted_at is null
  where v.id = p_version_id and v.deleted_at is null
  for update of v;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (p_change = 'archive' and v_before.archived_at is not null) or (p_change = 'unarchive' and v_before.archived_at is null) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  select * into v_doc from public.documents where id = v_before.document_id for update;
  if p_change <> 'unarchive' and v_doc.current_version_id = p_version_id then
    update public.documents set current_version_id = null, updated_at = now()
    where id = v_doc.id returning * into v_doc_after;
    insert into public.actions (tool, table_name, row_id, before, after)
    values (p_tool, 'documents', v_doc.id, to_jsonb(v_doc), to_jsonb(v_doc_after))
    returning id into v_action;
    v_ids := v_ids || to_jsonb(v_action);
  end if;

  update public.document_versions
  set archived_at = case p_change when 'archive' then now() when 'unarchive' then null else archived_at end,
      deleted_at = case when p_change = 'remove' then now() end,
      updated_at = now()
  where id = p_version_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'document_versions', p_version_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  v_ids := v_ids || to_jsonb(v_action);

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'document', to_jsonb(coalesce(v_doc_after, v_doc)),
                            'action_id', v_action, 'action_ids', v_ids);
end;
$$;

-- Links one version to an opportunity (any application or to-apply id of it), as intended
-- (the default) or submitted. The version must be live and its document live (archived is
-- fine). The snapshot is taken now. Already linked live: the same row, its use changed if
-- p_use differs (an action), otherwise unchanged (no action).
create function public.link_document_version(p_record_id uuid, p_version_id uuid, p_use text default 'intended',
                                             p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_opp uuid := public.opportunity_id(p_record_id);
  v_use text := coalesce(p_use, 'intended');
  v_existing public.opportunity_documents;
  v_row public.opportunity_documents;
  v_action uuid;
begin
  if v_use not in ('intended', 'submitted') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Intended or submitted.');
  end if;
  if v_opp is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  perform 1 from public.document_versions v
  join public.documents d on d.id = v.document_id and d.deleted_at is null
  where v.id = p_version_id and v.deleted_at is null
  for share of v;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_existing from public.opportunity_documents o
  where o.version_id = p_version_id and o.deleted_at is null
    and (o.opportunity_id = v_opp or public.opportunity_id(o.opportunity_id) = v_opp)
  order by o.created_at, o.id
  limit 1
  for update;
  if found then
    return public.set_opportunity_document_use(v_existing.id, v_use, p_tool);
  end if;

  insert into public.opportunity_documents (opportunity_id, version_id, document_id, use, submitted_at,
                                            document_name, document_kind, format)
  -- document_id and the snapshot are filled by opportunity_document_guard.
  values (v_opp, p_version_id, (select v.document_id from public.document_versions v where v.id = p_version_id), v_use,
          case when v_use = 'submitted' then now() end, '', '', 'file')
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'opportunity_documents', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Marks a link submitted (or back to intended). Unchanged: no action.
create function public.set_opportunity_document_use(p_id uuid, p_use text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.opportunity_documents;
  v_row public.opportunity_documents;
  v_action uuid;
begin
  if p_use is null or p_use not in ('intended', 'submitted') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Intended or submitted.');
  end if;
  select * into v_before from public.opportunity_documents where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.use = p_use then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;
  update public.opportunity_documents
  set use = p_use, submitted_at = case when p_use = 'submitted' then now() end, updated_at = now()
  where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'opportunity_documents', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Soft delete of a link. The version and its file stay in the library.
create function public.unlink_opportunity_document(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.opportunity_documents;
  v_row public.opportunity_documents;
  v_action uuid;
begin
  select * into v_before from public.opportunity_documents where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.opportunity_documents set deleted_at = now(), updated_at = now()
  where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'opportunity_documents', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ==== Reads ===================================================================================
-- An opportunity's live links, oldest first, for any of its application or to-apply ids.
create function public.list_opportunity_documents(p_record_id uuid)
returns setof public.opportunity_documents
language sql
stable
set search_path = ''
as $$
  select o.* from public.opportunity_documents o
  where o.deleted_at is null
    and public.opportunity_id(p_record_id) is not null
    and (o.opportunity_id = public.opportunity_id(p_record_id) or public.opportunity_id(o.opportunity_id) = public.opportunity_id(p_record_id))
  order by o.created_at, o.id
$$;

-- Whether an uploaded path is recorded as a version: 'live', 'removed' or 'none'. The app
-- uploads again on a stale Retry only for 'none'.
create function public.document_path_state(p_path text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select case when v.deleted_at is null then 'live' else 'removed' end
                   from public.document_versions v where v.file_path = p_path and v.source <> 'duplicate'), 'none')
$$;

-- "Files already on your applications": the caller's resume PDFs and job attachment files,
-- live and not purged, on a live application or an open to-apply item, newest first, with their
-- job.
-- Read-only: the rows, paths and buckets stay as they are. copied_version_id: a live version
-- already copied from it, if any.
create function public.list_legacy_document_files()
returns table (
  source_table text, source_id uuid, bucket text, path text, file_name text, file_type text, file_bytes int,
  created_at timestamptz, opportunity_id uuid, application_id uuid, to_apply_id uuid, company text, "position" text,
  copied_version_id uuid
)
language sql
stable
set search_path = ''
as $$
  with files as (
    select 'application_resumes'::text as source_table, f.id as source_id, 'resumes'::text as bucket, f.pdf_path as path,
           f.pdf_name as file_name, 'application/pdf'::text as file_type, f.pdf_bytes as file_bytes, f.created_at,
           f.application_id, f.reminder_id
    from public.application_resumes f
    where f.pdf_path is not null and f.deleted_at is null and f.pdf_purged_at is null
    union all
    select 'job_attachments', f.id, 'job-attachments', f.file_path, f.file_name, f.file_type, f.file_bytes, f.created_at,
           f.application_id, f.reminder_id
    from public.job_attachments f
    where f.kind = 'file' and f.deleted_at is null and f.file_purged_at is null
  )
  select f.source_table, f.source_id, f.bucket, f.path, coalesce(f.file_name, 'file'), f.file_type, f.file_bytes, f.created_at,
         public.opportunity_id(coalesce(a.id, r.id)), a.id, r.id,
         coalesce(a.company, r.company), coalesce(a.position, r.position),
         (select v.id from public.document_versions v
          join public.documents d on d.id = v.document_id and d.deleted_at is null
          where v.copied_from_id = f.source_id and v.copied_from_table = f.source_table and v.deleted_at is null
          order by v.created_at desc limit 1)
  from files f
  left join public.applications a on a.id = f.application_id and a.deleted_at is null
  -- A to-apply item's own file, or one that applying moved onto an application since removed
  -- (Undo of applying reopens the item), as list_job_attachments shows it.
  left join lateral (
    select x.* from public.application_reminders x
    where x.deleted_at is null and a.id is null
      and (x.id = f.reminder_id or (f.application_id is not null and x.application_id = f.application_id))
    order by x.created_at, x.id
    limit 1
  ) r on true
  where a.id is not null or r.id is not null
  order by f.created_at desc, f.source_id
$$;

-- ==== Undo ====================================================================================
-- Copied from 20261223150000_opportunity_details.sql, plus documents, document_versions and
-- opportunity_documents.
create or replace function public.undoable_table(p_table text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_table = any (array['weights', 'breaks', 'food_log', 'saved_meals', 'leetcode_log', 'callbacks', 'notes',
                              'applications', 'foods', 'workouts', 'sets', 'exercises', 'application_reminders', 'runs',
                              'reminders', 'finance_transactions', 'checking_balances', 'vanguard_holdings', 'subscriptions',
                              'seasons', 'season_notes', 'phases', 'spending', 'life_experiences', 'eod_answers',
                              'callback_updates', 'chess_notes', 'saved_spends', 'application_resumes', 'resume_templates',
                              'resume_entries', 'resume_bullets', 'resume_skill_lines', 'job_attachments', 'spend_categories',
                              'application_statuses', 'experience_categories', 'journals', 'season_journals',
                              'application_status_stages', 'opportunity_details', 'documents', 'document_versions',
                              'opportunity_documents'])
$$;

-- ==== Execute rights ==========================================================================
revoke execute on function
  public.document_version_guard(),
  public.opportunity_document_guard(),
  public.add_document_version(uuid, text, text, text, uuid, text, boolean, text, uuid, text),
  public.create_document(text, text, uuid, text, text, text, uuid, text, text, uuid, text),
  public.update_document(uuid, text, text, text),
  public.set_document_working_copy(uuid, uuid, text),
  public.set_document_version_label(uuid, text, text),
  public.archive_document(uuid, boolean, text),
  public.remove_document(uuid, text),
  public.change_document_version(uuid, text, text),
  public.link_document_version(uuid, uuid, text, text),
  public.set_opportunity_document_use(uuid, text, text),
  public.unlink_opportunity_document(uuid, text),
  public.list_opportunity_documents(uuid),
  public.document_path_state(text),
  public.list_legacy_document_files()
from public, anon;

grant execute on function
  public.add_document_version(uuid, text, text, text, uuid, text, boolean, text, uuid, text),
  public.create_document(text, text, uuid, text, text, text, uuid, text, text, uuid, text),
  public.update_document(uuid, text, text, text),
  public.set_document_working_copy(uuid, uuid, text),
  public.set_document_version_label(uuid, text, text),
  public.archive_document(uuid, boolean, text),
  public.remove_document(uuid, text),
  public.change_document_version(uuid, text, text),
  public.link_document_version(uuid, uuid, text, text),
  public.set_opportunity_document_use(uuid, text, text),
  public.unlink_opportunity_document(uuid, text),
  public.list_opportunity_documents(uuid),
  public.document_path_state(text),
  public.list_legacy_document_files()
to authenticated;

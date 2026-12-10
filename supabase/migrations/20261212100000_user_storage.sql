-- Multi-user, phase 3, part 1: storage per user.
--
-- Every new file lives under the uploader's own folder, {user_id}/..., and the policies let a
-- signed-in user add, read and delete only there:
--   resumes          {user_id}/{application or to-apply id}/{uuid}.pdf
--   job-attachments  {user_id}/{application or to-apply id}/{uuid}
--   letter-pictures  {user_id}/{letter id}/{file}.jpg
-- Until now the folders started at the item ({parent}/{uuid}.pdf, {letter}/{file}.jpg) and
-- only is_owner() could touch them.
--
-- Files already stored keep their old paths (choice (a) in .builder/progress.md): there is
-- no move. Every one of them was written by the owner, since only the owner could insert.
-- A user reads an old-path file only through a row of theirs that points at it: the
-- resume or attachment row with that path, or the open letter whose id is the folder. In
-- production on 2026-12-10 that's 3 resume PDFs, each referenced by a row, and nothing in
-- the other two buckets. An old-path orphan (no row) is readable by no one, so the purge
-- never lists it; there were none.
--
-- New uploads can't take an old path: the insert policies require the user's folder.
-- The functions that check a path (attach_resume_pdf, attach_job_file) and list orphans
-- (resume_orphan_paths, job_attachment_orphan_paths) are their latest definitions with only
-- the path rule changed. letter_picture_counts counts both marker shapes.

-- ---- resumes ----------------------------------------------------------------------------------
drop policy resumes_owner_read on storage.objects;
drop policy resumes_owner_insert on storage.objects;
drop policy resumes_owner_purge on storage.objects;

create policy resumes_read on storage.objects for select to authenticated
  using (
    bucket_id = 'resumes'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
        and exists (select 1 from public.application_resumes f where f.pdf_path = objects.name and f.user_id = (select auth.uid()))
      )
    )
  );

create policy resumes_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
  );

-- As before: only a purged row's file, or an orphan over a day old. An old-path file only
-- through its purged row (an old-path orphan has no user).
create policy resumes_purge on storage.objects for delete to authenticated
  using (
    bucket_id = 'resumes'
    and (
      (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
        and (
          exists (select 1 from public.application_resumes f where f.pdf_path = objects.name and f.pdf_purged_at is not null and f.user_id = (select auth.uid()))
          or (
            objects.created_at < now() - interval '24 hours'
            and not exists (select 1 from public.application_resumes f where f.pdf_path = objects.name)
          )
        )
      )
      or (
        name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
        and exists (select 1 from public.application_resumes f where f.pdf_path = objects.name and f.pdf_purged_at is not null and f.user_id = (select auth.uid()))
      )
    )
  );

create or replace function public.resume_orphan_paths()
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'resumes'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
    and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.application_resumes f where f.pdf_path = o.name)
  order by o.name
$$;

-- The path must be the caller's folder, then the item's, then a uuid file name.
create or replace function public.attach_resume_pdf(p_application_id uuid, p_reminder_id uuid, p_path text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_parent uuid := coalesce(p_application_id, p_reminder_id);
  v_company text;
  v_applied boolean;
  v_size bigint;
  v_mime text;
  v_day date;
  v_n int := 1;
  v_name text;
  v_row public.application_resumes;
  v_action uuid;
begin
  if (p_application_id is null) = (p_reminder_id is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Attach it to an application or a to-apply item.');
  end if;

  if p_application_id is not null then
    select a.company into v_company from public.applications a where a.id = p_application_id and a.deleted_at is null;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  else
    select r.company, a.id is not null into v_company, v_applied
    from public.application_reminders r
    left join public.applications a on a.id = r.application_id and a.deleted_at is null
    where r.id = p_reminder_id and r.deleted_at is null;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    -- Applied: its files moved to the application; attach there.
    if v_applied then
      return jsonb_build_object('status', 'invalid', 'detail', 'Already applied: attach it on the application.');
    end if;
  end if;

  if p_path is null or (select auth.uid()) is null
     or p_path !~ ('^' || (select auth.uid())::text || '/' || v_parent::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Bad file path.');
  end if;

  select (o.metadata->>'size')::bigint, o.metadata->>'mimetype' into v_size, v_mime
  from storage.objects o
  where o.bucket_id = 'resumes' and o.name = p_path;
  if not found then
    return jsonb_build_object('status', 'invalid', 'detail', 'The file was not uploaded.');
  end if;
  if v_mime is distinct from 'application/pdf' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Not a PDF.');
  end if;
  if v_size is null or v_size <= 0 or v_size > 5242880 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The PDF must be at most 5 MB.');
  end if;

  -- One attach at a time, so two at once can't pick the same _N.
  perform pg_advisory_xact_lock(hashtext('public.application_resumes.pdf_name'));

  -- A retry after a lost response finds its own row: report it saved, with no new action.
  select * into v_row from public.application_resumes where pdf_path = p_path;
  if found then
    if v_row.deleted_at is null
       and (v_row.application_id is not distinct from p_application_id and v_row.reminder_id is not distinct from p_reminder_id) then
      return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
    end if;
    return jsonb_build_object('status', 'invalid', 'detail', 'That file is already attached.');
  end if;

  v_day := coalesce(public.owner_today(), current_date);
  loop
    v_name := public.resume_pdf_name(v_company, v_day, v_n);
    exit when not exists (select 1 from public.application_resumes where pdf_name = v_name);
    v_n := v_n + 1;
  end loop;

  insert into public.application_resumes (application_id, reminder_id, pdf_path, pdf_name, pdf_bytes)
  values (p_application_id, p_reminder_id, p_path, v_name, v_size::int)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_resumes', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- job-attachments --------------------------------------------------------------------------
drop policy job_attachments_owner_read on storage.objects;
drop policy job_attachments_owner_insert on storage.objects;
drop policy job_attachments_owner_purge on storage.objects;

create policy job_attachments_read on storage.objects for select to authenticated
  using (
    bucket_id = 'job-attachments'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (select 1 from public.job_attachments f where f.file_path = objects.name and f.user_id = (select auth.uid()))
      )
    )
  );

create policy job_attachments_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'job-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );

create policy job_attachments_purge on storage.objects for delete to authenticated
  using (
    bucket_id = 'job-attachments'
    and (
      (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (
          exists (select 1 from public.job_attachments f where f.file_path = objects.name and f.file_purged_at is not null and f.user_id = (select auth.uid()))
          or (
            objects.created_at < now() - interval '24 hours'
            and not exists (select 1 from public.job_attachments f where f.file_path = objects.name)
          )
        )
      )
      or (
        name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (select 1 from public.job_attachments f where f.file_path = objects.name and f.file_purged_at is not null and f.user_id = (select auth.uid()))
      )
    )
  );

create or replace function public.job_attachment_orphan_paths()
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'job-attachments'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
    and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.job_attachments f where f.file_path = o.name)
  order by o.name
$$;

-- The path must be the caller's folder, then the item's, then a uuid.
create or replace function public.attach_job_file(p_application_id uuid, p_reminder_id uuid, p_path text, p_name text,
                                       p_label text default null, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_parent uuid := coalesce(p_application_id, p_reminder_id);
  v_bad jsonb;
  v_size bigint;
  v_mime text;
  v_name text;
  v_row public.job_attachments;
  v_action uuid;
begin
  v_bad := public.job_attachment_parent(p_application_id, p_reminder_id);
  if v_bad is not null then
    return v_bad;
  end if;

  if p_path is null or (select auth.uid()) is null
     or p_path !~ ('^' || (select auth.uid())::text || '/' || v_parent::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Bad file path.');
  end if;

  select (o.metadata->>'size')::bigint, o.metadata->>'mimetype' into v_size, v_mime
  from storage.objects o
  where o.bucket_id = 'job-attachments' and o.name = p_path;
  if not found then
    return jsonb_build_object('status', 'invalid', 'detail', 'The file was not uploaded.');
  end if;
  if v_mime is null or not (v_mime = any (public.job_attachment_types())) then
    return jsonb_build_object('status', 'invalid', 'detail', 'That type of file can''t be attached.');
  end if;
  if v_size is null or v_size <= 0 or v_size > 10485760 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The file must be at most 10 MB.');
  end if;

  v_name := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\]', '', 'g')), 200);
  if v_name = '' then
    v_name := 'file';
  end if;
  if length(coalesce(p_label, '')) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The name is over 200 characters.');
  end if;

  -- One attach or purge at a time (begin_job_attachment_purge takes the same lock).
  perform pg_advisory_xact_lock(hashtext('public.job_attachments.file_path'));

  -- A retry after a lost response finds its own row: report it saved, with no new action.
  select * into v_row from public.job_attachments where file_path = p_path;
  if found then
    if v_row.deleted_at is null
       and v_row.application_id is not distinct from p_application_id and v_row.reminder_id is not distinct from p_reminder_id then
      return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
    end if;
    return jsonb_build_object('status', 'invalid', 'detail', 'That file is already attached.');
  end if;

  insert into public.job_attachments (application_id, reminder_id, kind, label, file_path, file_name, file_type, file_bytes)
  values (p_application_id, p_reminder_id, 'file',
          coalesce(nullif(btrim(p_label, E' \t\r\n'), ''), public.job_attachment_default_label('file', v_name)),
          p_path, v_name, v_mime, v_size::int)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'job_attachments', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- letter-pictures --------------------------------------------------------------------------
-- The policies below name the letter's user. A session could read every column of its letters
-- but user_id and body (20261107110000); its own id is no secret. The full list, as
-- tests/unit/backup.test.ts reads the latest grant.
grant select (id, created_at, written_at, deliver_at, opened_at, emailed_at, email_error, user_id) on public.future_letters to authenticated;

-- The letter a picture belongs to: the folder after the user's ({user}/{letter}/{file}.jpg),
-- or the first folder of an old path ({letter}/{file}.jpg); null when that isn't a uuid.
-- plpgsql, as before, so the cast is only tried after the check.
create or replace function public.letter_picture_letter(p_name text)
returns uuid
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  v_folders text[] := storage.foldername(p_name);
  v_folder text := v_folders[cardinality(v_folders)];
begin
  if cardinality(v_folders) between 1 and 2 and v_folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_folder::uuid;
  end if;
  return null;
end;
$$;

drop policy letter_pictures_insert on storage.objects;
drop policy letter_pictures_select on storage.objects;
drop policy letter_pictures_delete on storage.objects;

-- Adding: only {user}/{letter}/{name}.jpg in the caller's folder, and never to a letter of
-- theirs that's already open (a new letter's id isn't in the table yet).
create policy letter_pictures_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'letter-pictures'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{1,64}\.jpg$'
  and not exists (
    select 1 from public.future_letters l
    where l.id = public.letter_picture_letter(name) and l.opened_at is not null
  )
);

-- Reading: only the pictures of an open letter of the caller's, in their folder or at an
-- old path.
create policy letter_pictures_select on storage.objects for select to authenticated
using (
  bucket_id = 'letter-pictures'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_-]{1,64}\.jpg$'
  )
  and exists (
    select 1 from public.future_letters l
    where l.id = public.letter_picture_letter(name) and l.opened_at is not null and l.user_id = (select auth.uid())
  )
);

-- Deleting: never an open letter's pictures from the app (the server deletes those with the
-- letter). In the caller's folder; an old path only for a sealed letter of theirs.
create policy letter_pictures_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'letter-pictures'
  and public.letter_picture_letter(name) is not null
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1 from public.future_letters l
      where l.id = public.letter_picture_letter(name) and l.user_id = (select auth.uid())
    )
  )
  and not exists (
    select 1 from public.future_letters l
    where l.id = public.letter_picture_letter(name) and l.opened_at is not null
  )
);

-- Latest definition: 20261211100100_user_scoped_functions. A marker is the picture's path,
-- so a new one carries the user's folder: [[picture:{user}/{letter}/{file}.jpg]]. Both
-- shapes count, as lib/letters.ts letterParts shows both.
CREATE OR REPLACE FUNCTION public.letter_picture_counts()
 RETURNS TABLE(id uuid, n integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Security definer (the bodies are sealed from their writer), so RLS doesn't apply: only
  -- the caller's own letters.
  if auth.uid() is null then
    raise exception 'not allowed';
  end if;
  -- Letters with no pictures aren't listed (none with a stray "[[picture:" either).
  return query
    select c.id, c.n
    from (
      select l.id, regexp_count(l.body, '\[\[picture:(' || l.user_id::text || '/)?' || l.id::text || '/[A-Za-z0-9_-]{1,64}\.jpg\]\]')::int as n
      from public.future_letters l
      where l.user_id = auth.uid() and l.opened_at is null
    ) c
    where c.n > 0;
end;
$function$;

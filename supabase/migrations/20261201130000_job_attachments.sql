-- Job attachments: anything else kept with one job (an interview packet, a photo of a
-- whiteboard, a recruiter's note, a link to the posting), on an application or on a
-- "to apply" item. Three kinds of item:
--   file: a file in the private 'job-attachments' bucket (PDF, images incl. HEIC, Word,
--         Pages, RTF, text, Markdown, CSV; at most 10 MB, both enforced by Storage itself);
--   note: a short text;
--   link: an http(s) URL.
-- Each has a label the owner can change (by default the file's name, the link's host, or
-- the note's first line).
--
-- Same conventions and same shape as the resume files (20261126100000_resume_slice1 and
-- 20261126110000_resume_extras), which this follows closely:
--   * write functions are security invoker (owner-only RLS applies to every statement),
--     each logs an actions row with before and after (Undo), returns jsonb
--     { status, row, action_id }; deletes are soft; no DELETE grant; anon gets nothing;
--   * a row belongs to an application or a to-apply item (exactly one); applying moves a
--     to-apply item's rows onto the new application (close_apply_reminders, below), and the
--     list follows the reminder's link either way (list_job_attachments);
--   * removing keeps the file, so Undo brings it back; "Purge removed attachments" marks the
--     removed file rows purged and only then lets Storage delete those files (plus stray
--     uploads over a day old), and a purged row can never be restored.
--
-- Privacy: attachments are the owner's own material. They are never read by chat tools,
-- the review packet or the weekly email; errors raised here name ids and tables only.

-- ---- Allowed file types ----------------------------------------------------------------------
-- The one list: the bucket's allowed_mime_types and attach_job_file both use it.
-- lib/jobAttachments.ts (ATTACHMENT_TYPES) mirrors it; a unit test checks they match.
-- No HTML or SVG: a file opened from a signed link must not be able to run script.
create function public.job_attachment_types()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'application/pdf',
    'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.apple.pages',
    'application/vnd.oasis.opendocument.text',
    'application/rtf',
    'text/plain', 'text/markdown', 'text/csv'
  ]::text[]
$$;

-- ---- The table ---------------------------------------------------------------------------------
create table public.job_attachments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.applications (id),
  reminder_id uuid references public.application_reminders (id),
  kind text not null check (kind in ('file', 'note', 'link')),
  label text not null,
  body text,                           -- note: the text, as typed
  url text,                            -- link: http(s) URL
  file_path text,                      -- file: '<application_id or reminder_id>/<uuid>' in the 'job-attachments' bucket;
                                       -- never changes, also when applying moves the row
  file_name text,                      -- file: its own name when it was added (download name)
  file_type text,                      -- file: its type, as Storage recorded it
  file_bytes int,                      -- file: its size, as Storage recorded it
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  file_purged_at timestamptz,          -- the file was deleted for good (see the purge below)
  constraint one_parent check ((application_id is null) <> (reminder_id is null)),
  constraint label_ok check (label ~ '\S' and length(label) <= 200),
  constraint kind_shape check (
    (kind = 'file' and file_path is not null and file_name is not null and body is null and url is null)
    or (kind = 'note' and body is not null and body ~ '\S' and length(body) <= 20000
        and file_path is null and url is null)
    or (kind = 'link' and url is not null and url ~* '^https?://[^\s/]+' and url !~ '\s' and length(url) <= 8000
        and file_path is null and body is null)
  ),
  -- A purged row stays removed: nothing can bring back a row whose file is gone.
  constraint purged_stays_removed check (file_purged_at is null or (deleted_at is not null and file_path is not null))
);

create index job_attachments_app on public.job_attachments (application_id, created_at desc) where application_id is not null;
create index job_attachments_reminder on public.job_attachments (reminder_id, created_at desc) where reminder_id is not null;
create unique index job_attachments_file_path on public.job_attachments (file_path) where file_path is not null;

-- ---- Access: owner only, no DELETE ---------------------------------------------------------
alter table public.job_attachments enable row level security;
revoke all on public.job_attachments from anon, authenticated;
grant select, insert, update on public.job_attachments to authenticated;
create policy owner_all on public.job_attachments for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- ---- Private file storage ------------------------------------------------------------------
-- Files live under '<application_id or reminder_id>/<uuid>': no public URL, 10 MB and the
-- types above enforced by Storage, read through 60-second signed links. The owner may read
-- and add files; there is no update policy (a file is never replaced), and the delete
-- policy (below) allows only what a purge released.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-attachments', 'job-attachments', false, 10485760, public.job_attachment_types())
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy job_attachments_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'job-attachments' and (select public.is_owner()));

create policy job_attachments_owner_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'job-attachments' and (select public.is_owner())
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );

-- ---- Undo ---------------------------------------------------------------------------------------
-- Full list: start from the latest definition when changing it. This one is the list in
-- 20261126120000_resume_bank (the latest on main), plus job_attachments. Keep every name,
-- even for a table a branch doesn't have yet: dropping one silently turns off its Undo.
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
                              'resume_entries', 'resume_bullets', 'resume_skill_lines', 'job_attachments'])
$$;

-- Purging is one-way. Undo of a remove whose file was purged reports 'conflict' (the live
-- row carries file_purged_at, which no earlier action logged), and purged_stays_removed
-- keeps it removed. This closes the last gap, as keep_resume_purged does for resumes: an
-- Undo that read the row just before a purge committed would write back the pre-purge row.
create function public.keep_job_attachment_purged()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.file_purged_at is not null and new.file_purged_at is distinct from old.file_purged_at then
    raise exception 'job_attachments %: a purged file cannot be restored', old.id using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger job_attachments_keep_purged
before update on public.job_attachments
for each row execute function public.keep_job_attachment_purged();

-- ---- Helpers ------------------------------------------------------------------------------------
-- Whether an item can take a new attachment: exactly one of the two ids, the application
-- live, or the to-apply item open (not yet applied). Null when it can; otherwise the jsonb
-- the write function returns. A to-apply item is share-locked, so applying it right now
-- (close_apply_reminders locks it for update) waits for this write and then moves the row.
create function public.job_attachment_parent(p_application_id uuid, p_reminder_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_applied boolean;
begin
  if (p_application_id is null) = (p_reminder_id is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Attach it to an application or a to-apply item.');
  end if;
  if p_application_id is not null then
    perform 1 from public.applications a where a.id = p_application_id and a.deleted_at is null for share;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    return null;
  end if;
  select a.id is not null into v_applied
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.id = p_reminder_id and r.deleted_at is null
  for share of r;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_applied then
    return jsonb_build_object('status', 'invalid', 'detail', 'Already applied: add it on the application.');
  end if;
  return null;
end;
$$;

-- The label an item gets when none is given: a link's host (no www.), a note's first
-- non-blank line, a file's name; at most 200 characters (80 for a note's line).
create function public.job_attachment_default_label(p_kind text, p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce(nullif(btrim(case p_kind
    when 'link' then regexp_replace(substring(p_text from '^[A-Za-z]+://(?:[^/?#@]*@)?([^/?#:]+)'), '^www\.', '', 'i')
    when 'note' then left((select btrim(l, E' \t\r\n') from regexp_split_to_table(p_text, E'\\r?\\n') l where l ~ '\S' limit 1), 80)
    else p_text
  end), ''), case p_kind when 'link' then 'Link' when 'note' then 'Note' else 'File' end), 200)
$$;

-- ---- Adding --------------------------------------------------------------------------------------
-- Records a file the app already uploaded to the 'job-attachments' bucket. The path must be
-- the item's folder plus a uuid, and the file must exist there with an allowed type and at
-- most 10 MB; type and size are taken from Storage, not from the caller. p_name is the file's
-- own name (control characters and slashes dropped, at most 200 characters); p_label
-- defaults to it.
create function public.attach_job_file(p_application_id uuid, p_reminder_id uuid, p_path text, p_name text,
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

  if p_path is null
     or p_path !~ ('^' || v_parent::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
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

-- A note or a link. p_text is the note's text (kept exactly as typed, at most 20,000
-- characters) or the link (http or https, no spaces, at most 8,000 characters; the app adds
-- https:// to a bare host before calling). p_label defaults as job_attachment_default_label.
create function public.add_job_attachment(p_application_id uuid, p_reminder_id uuid, p_kind text, p_text text,
                                          p_label text default null, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_bad jsonb;
  v_text text := p_text;
  v_row public.job_attachments;
  v_action uuid;
begin
  if p_kind is null or p_kind not in ('note', 'link') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Add a note or a link.');
  end if;
  if p_kind = 'link' then
    v_text := btrim(coalesce(p_text, ''), E' \t\r\n');
    if v_text !~* '^https?://[^\s/]+' or v_text ~ '\s' then
      return jsonb_build_object('status', 'invalid', 'detail', 'That isn''t a web link.');
    end if;
    if length(v_text) > 8000 then
      return jsonb_build_object('status', 'invalid', 'detail', 'The link is over 8,000 characters.');
    end if;
  elsif coalesce(p_text, '') !~ '\S' then
    return jsonb_build_object('status', 'invalid', 'detail', 'The note is empty.');
  elsif length(p_text) > 20000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The note is over 20,000 characters.');
  end if;
  if length(coalesce(p_label, '')) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The name is over 200 characters.');
  end if;

  v_bad := public.job_attachment_parent(p_application_id, p_reminder_id);
  if v_bad is not null then
    return v_bad;
  end if;

  insert into public.job_attachments (application_id, reminder_id, kind, label, body, url)
  values (p_application_id, p_reminder_id, p_kind,
          coalesce(nullif(btrim(p_label, E' \t\r\n'), ''), public.job_attachment_default_label(p_kind, v_text)),
          case when p_kind = 'note' then v_text end, case when p_kind = 'link' then v_text end)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'job_attachments', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Editing and removing ---------------------------------------------------------------------
-- Renames an item and, for a note or a link, changes its text. Null keeps that part as it
-- is; a blank label is refused (it always has one). Unchanged: saved, no actions row.
create function public.update_job_attachment(p_id uuid, p_label text default null, p_text text default null,
                                             p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.job_attachments;
  v_row public.job_attachments;
  v_label text;
  v_text text := p_text;
  v_action uuid;
begin
  select * into v_before from public.job_attachments where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  v_label := coalesce(btrim(p_label, E' \t\r\n'), v_before.label);
  if v_label = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'A name is required.');
  end if;
  if length(v_label) > 200 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The name is over 200 characters.');
  end if;

  if v_text is not null then
    if v_before.kind = 'file' then
      return jsonb_build_object('status', 'invalid', 'detail', 'A file''s contents can''t be edited.');
    elsif v_before.kind = 'link' then
      v_text := btrim(v_text, E' \t\r\n');
      if v_text !~* '^https?://[^\s/]+' or v_text ~ '\s' then
        return jsonb_build_object('status', 'invalid', 'detail', 'That isn''t a web link.');
      end if;
      if length(v_text) > 8000 then
        return jsonb_build_object('status', 'invalid', 'detail', 'The link is over 8,000 characters.');
      end if;
    elsif v_text !~ '\S' then
      return jsonb_build_object('status', 'invalid', 'detail', 'The note is empty.');
    elsif length(v_text) > 20000 then
      return jsonb_build_object('status', 'invalid', 'detail', 'The note is over 20,000 characters.');
    end if;
  end if;

  if v_label = v_before.label
     and (v_text is null or v_text is not distinct from case v_before.kind when 'link' then v_before.url else v_before.body end) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.job_attachments
  set label = v_label,
      body = case when kind = 'note' and v_text is not null then v_text else body end,
      url = case when kind = 'link' and v_text is not null then v_text else url end,
      updated_at = now()
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'job_attachments', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Soft delete: the row gets deleted_at and the file stays, so Undo brings it back.
create function public.remove_job_attachment(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.job_attachments;
  v_row public.job_attachments;
  v_action uuid;
begin
  select * into v_before from public.job_attachments where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  update public.job_attachments set deleted_at = now() where id = p_id returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'job_attachments', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Applying moves a to-apply item's attachments onto the application -----------------------
-- 20261201100000_extension's definition (resume_builder's plus its exact-capture rule; start
-- from this one when changing it), plus
-- the job_attachments loop at the end: every attachment of the reminders the new application
-- closes (and of the deleted applications they were linked to) moves to the new application,
-- removed rows too, one actions row each (tool 'apply', before and after), exactly as
-- resume files move. Undoing one move's own action puts that row back on the reminder.
create or replace function public.close_apply_reminders()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_open public.application_reminders[];
  v_ids uuid[];
  v_old_apps uuid[];
  v_before public.application_resumes;
  v_row public.application_resumes;
  v_dupe boolean;
  v_att_before public.job_attachments;
  v_att public.job_attachments;
  v_exact boolean := coalesce(current_setting('talos.exact_capture', true), '') = 'on';
begin
  select coalesce(array_agg(r), '{}') into v_open
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.deleted_at is null and a.id is null
    and lower(btrim(r.company)) = lower(btrim(new.company));

  -- Same position, or the only open reminder for that company (not for an exact capture).
  select coalesce(array_agg(x.id), '{}'),
         coalesce(array_agg(x.application_id) filter (where x.application_id is not null), '{}')
    into v_ids, v_old_apps
  from unnest(v_open) x
  where lower(btrim(x.position)) = lower(btrim(coalesce(new.position, ''))) or (cardinality(v_open) = 1 and not v_exact);

  if cardinality(v_ids) = 0 then
    return new;
  end if;

  -- Lock the reminders before reading their files: a snapshot or attachment being saved to
  -- one of them right now (save_resume_snapshot and job_attachment_parent hold a share lock on
  -- it) commits first, and the selects below, later statements, then see and move it too.
  perform 1 from public.application_reminders r where r.id = any (v_ids) order by r.id for update;

  for v_before in
    select f.* from public.application_resumes f
    where f.reminder_id = any (v_ids) or f.application_id = any (v_old_apps)
    order by f.created_at, f.id
    for update
  loop
    v_dupe := v_before.deleted_at is null and v_before.tex_hash is not null
      and exists (select 1 from public.application_resumes o
                  where o.application_id = new.id and o.deleted_at is null and o.tex_hash = v_before.tex_hash);

    update public.application_resumes
    set application_id = new.id, reminder_id = null,
        deleted_at = case when v_dupe then now() else deleted_at end
    where id = v_before.id
    returning * into v_row;

    insert into public.actions (tool, table_name, row_id, before, after)
    values ('apply', 'application_resumes', v_before.id, to_jsonb(v_before), to_jsonb(v_row));
  end loop;

  -- New: attachments move the same way (no dedupe: two of the same file are allowed).
  for v_att_before in
    select f.* from public.job_attachments f
    where f.reminder_id = any (v_ids) or f.application_id = any (v_old_apps)
    order by f.created_at, f.id
    for update
  loop
    update public.job_attachments
    set application_id = new.id, reminder_id = null
    where id = v_att_before.id
    returning * into v_att;

    insert into public.actions (tool, table_name, row_id, before, after)
    values ('apply', 'job_attachments', v_att_before.id, to_jsonb(v_att_before), to_jsonb(v_att));
  end loop;

  update public.application_reminders r
  set application_id = new.id
  where r.id = any (v_ids);

  return new;
end;
$$;

-- ---- Reading ------------------------------------------------------------------------------------
-- What the Attachments section lists: list_resume_files's rule, for attachments.
--   an application: its own, plus those still on a to-apply item linked to it;
--   a to-apply item: its own, plus those on the application it links to while that
--     application is deleted (applying, then Undo of the application).
-- Exactly one of the two ids; live rows only, newest first.
create function public.list_job_attachments(p_application_id uuid, p_reminder_id uuid)
returns setof public.job_attachments
language sql
stable
set search_path = ''
as $$
  select f.*
  from public.job_attachments f
  where f.deleted_at is null
    and (p_application_id is null) <> (p_reminder_id is null)
    and (
      (p_application_id is not null
        and (f.application_id = p_application_id
             or f.reminder_id in (select r.id from public.application_reminders r where r.application_id = p_application_id)))
      or
      (p_reminder_id is not null
        and (f.reminder_id = p_reminder_id
             or f.application_id in (select r.application_id
                                     from public.application_reminders r
                                     join public.applications a on a.id = r.application_id
                                     where r.id = p_reminder_id and a.deleted_at is not null)))
    )
  order by f.created_at desc, f.id
$$;

-- How many live attachments each live application and each open to-apply item has, counted
-- by the same rule as list_job_attachments, for the paperclip on the list rows. Only items
-- with at least one: { "applications": { id: n }, "reminders": { id: n } }.
create function public.job_attachment_counts()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with live as (
    select f.application_id, f.reminder_id from public.job_attachments f where f.deleted_at is null
  ), per_app as (
    select a.id, count(*)::int as n
    from public.applications a
    join live f on f.application_id = a.id
      or f.reminder_id in (select r.id from public.application_reminders r where r.application_id = a.id)
    where a.deleted_at is null
    group by a.id
  ), per_rem as (
    select r.id, count(*)::int as n
    from public.application_reminders r
    left join public.applications a on a.id = r.application_id
    join live f on f.reminder_id = r.id or (a.deleted_at is not null and f.application_id = a.id)
    where r.deleted_at is null and (a.id is null or a.deleted_at is not null)
    group by r.id
  )
  select jsonb_build_object(
    'applications', coalesce((select jsonb_object_agg(p.id, p.n) from per_app p), '{}'::jsonb),
    'reminders', coalesce((select jsonb_object_agg(p.id, p.n) from per_rem p), '{}'::jsonb)
  )
$$;

-- Whether an uploaded path is already recorded: 'live', 'removed', or 'none'. The app
-- re-uploads on a stale Retry only for 'none', so a lost response never ends with the same
-- file attached twice.
create function public.job_attachment_path_state(p_path text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select case when f.deleted_at is null then 'live' else 'removed' end
                   from public.job_attachments f where f.file_path = p_path), 'none')
$$;

-- ---- Purge ------------------------------------------------------------------------------------
-- The resume purge (20261126110000_resume_extras), for attachment files. Notes and links
-- have no file; a removed one simply stays removed.

-- Orphans: objects in the bucket no row references, named the way the app names uploads,
-- over a day old (an upload whose attach response was lost is retried within the hour).
create function public.job_attachment_orphan_paths()
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'job-attachments'
    and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.job_attachments f where f.file_path = o.name)
  order by o.name
$$;

-- A row's version: how many actions rows it has (every change logs one, Undo and Redo and
-- the move when applying included). A purge takes a row only at the version the owner saw.
create function public.job_attachment_row_version(p_id uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select count(*)::int from public.actions a where a.table_name = 'job_attachments' and a.row_id = p_id
$$;

-- What "Purge removed attachments (N)" offers: `rows`, removed file rows not yet purged
-- (`removed`), each with its version; `orphan_paths` (`orphans`); `leftover`, purged rows
-- whose file is still stored (retried without asking again). `files`: what a purge deletes.
create function public.job_attachment_purge_status()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with removed as (
    select f.id, f.created_at, public.job_attachment_row_version(f.id) as version,
           exists (select 1 from storage.objects o where o.bucket_id = 'job-attachments' and o.name = f.file_path) as stored
    from public.job_attachments f
    where f.deleted_at is not null and f.file_purged_at is null and f.file_path is not null
  ), leftover as (
    select f.file_path
    from public.job_attachments f
    join storage.objects o on o.bucket_id = 'job-attachments' and o.name = f.file_path
    where f.file_purged_at is not null
  ), orphans as (
    select p from public.job_attachment_orphan_paths() p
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

-- Purge, step 1: mark the rows the owner confirmed (each still removed at the version shown)
-- and release their files plus the confirmed orphans still orphaned, as begin_resume_purge
-- does. One actions row (row_id null, so never undoable) whenever anything is marked or
-- released; 'unchanged' and no actions row otherwise.
create function public.begin_job_attachment_purge(p_rows jsonb, p_orphans text[], p_tool text default 'manual')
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

  perform pg_advisory_xact_lock(hashtext('public.job_attachments.file_path'));

  perform 1 from public.job_attachments f
  where f.id in (select (x->>'id')::uuid from jsonb_array_elements(case when v_asked > 0 then p_rows else '[]'::jsonb end) x)
  for update;

  select coalesce(array_agg(f.id), '{}') into v_ids
  from public.job_attachments f
  join jsonb_to_recordset(case when v_asked > 0 then p_rows else '[]'::jsonb end) as c(id uuid, version int) on c.id = f.id
  where f.deleted_at is not null and f.file_purged_at is null and f.file_path is not null
    and public.job_attachment_row_version(f.id) = c.version;

  with picked as (
    select f.* from public.job_attachments f where f.id = any (v_ids)
  ), marked as (
    update public.job_attachments t
    set file_purged_at = now()
    from picked p
    where t.id = p.id
    returning t.*
  )
  select (select jsonb_agg(to_jsonb(p) order by p.created_at, p.id) from picked p),
         (select jsonb_agg(to_jsonb(m) order by m.created_at, m.id) from marked m)
    into v_before, v_after;

  select coalesce(array_agg(p order by p), '{}') into v_orphans
  from public.job_attachment_orphan_paths() p
  where p = any (coalesce(p_orphans, '{}'));

  select coalesce(array_agg(f.file_path order by f.file_path), '{}') into v_paths
  from public.job_attachments f
  join storage.objects o on o.bucket_id = 'job-attachments' and o.name = f.file_path
  where f.file_purged_at is not null;
  v_paths := v_paths || v_orphans;
  v_marked := coalesce(jsonb_array_length(v_after), 0);

  if v_marked = 0 and cardinality(v_paths) = 0 then
    return jsonb_build_object('status', 'unchanged', 'paths', '[]'::jsonb, 'marked', 0,
                              'skipped', v_asked + coalesce(cardinality(p_orphans), 0), 'action_id', null);
  end if;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'job_attachments', null,
          jsonb_build_object('purge', coalesce(v_before, '[]'::jsonb)),
          jsonb_build_object('purge', coalesce(v_after, '[]'::jsonb), 'orphans', to_jsonb(v_orphans), 'paths', to_jsonb(v_paths)))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'paths', to_jsonb(v_paths), 'marked', v_marked,
                            'skipped', (v_asked - v_marked) + (coalesce(cardinality(p_orphans), 0) - cardinality(v_orphans)),
                            'action_id', v_action);
end;
$$;

-- Purge, step 2: the owner may delete an attachment file only when its row is purged, or
-- when no row references it and it's over a day old. A live or merely removed row's file
-- can't be deleted at all, so Undo of a plain remove always finds its file.
create policy job_attachments_owner_purge on storage.objects for delete to authenticated
  using (
    bucket_id = 'job-attachments' and (select public.is_owner())
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (
      exists (select 1 from public.job_attachments f where f.file_path = objects.name and f.file_purged_at is not null)
      or (
        objects.created_at < now() - interval '24 hours'
        and not exists (select 1 from public.job_attachments f where f.file_path = objects.name)
      )
    )
  );

-- ---- Execute rights ---------------------------------------------------------------------------
revoke execute on function
  public.job_attachment_types(),
  public.keep_job_attachment_purged(),
  public.job_attachment_parent(uuid, uuid),
  public.job_attachment_default_label(text, text),
  public.attach_job_file(uuid, uuid, text, text, text, text),
  public.add_job_attachment(uuid, uuid, text, text, text, text),
  public.update_job_attachment(uuid, text, text, text),
  public.remove_job_attachment(uuid, text),
  public.list_job_attachments(uuid, uuid),
  public.job_attachment_counts(),
  public.job_attachment_path_state(text),
  public.job_attachment_orphan_paths(),
  public.job_attachment_row_version(uuid),
  public.job_attachment_purge_status(),
  public.begin_job_attachment_purge(jsonb, text[], text)
from public, anon;

grant execute on function
  public.job_attachment_types(),
  public.job_attachment_parent(uuid, uuid),
  public.job_attachment_default_label(text, text),
  public.attach_job_file(uuid, uuid, text, text, text, text),
  public.add_job_attachment(uuid, uuid, text, text, text, text),
  public.update_job_attachment(uuid, text, text, text),
  public.remove_job_attachment(uuid, text),
  public.list_job_attachments(uuid, uuid),
  public.job_attachment_counts(),
  public.job_attachment_path_state(text),
  public.job_attachment_orphan_paths(),
  public.job_attachment_row_version(uuid),
  public.job_attachment_purge_status(),
  public.begin_job_attachment_purge(jsonb, text[], text)
to authenticated;

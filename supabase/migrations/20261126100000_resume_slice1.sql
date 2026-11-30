-- Resume Studio, slice 1: job descriptions, resume PDF files, Copy as prompt, and
-- job-description search. No model is called anywhere in this feature.
--
-- Same conventions as the other slices: write functions are security invoker (so the
-- owner-only RLS below applies to every statement), each records an actions row with
-- before and after (so Undo works), returns jsonb { status, row, action_id }, and
-- deletes are soft. No DELETE grant anywhere, and anon gets nothing.
--
-- Privacy: job descriptions, resumes and base resume text are the owner's own words.
-- They are never read by chat tools, the review packet or the weekly email, and
-- errors raised here name ids and tables only, never the text.

-- ---- Job description on applications and on "to apply" reminders ------------------
-- Saved exactly as typed ('' after clearing it). A reminder's job description is copied
-- onto the application when it's applied (see carry_job_description below), so one
-- pasted while planning stays with the application.

alter table public.applications
  add column job_description text,
  add column job_description_updated_at timestamptz;

-- < and > count as spaces, so a word inside them ("List<CompletableFuture>") is indexed;
-- the parser would otherwise take <...> for a tag and skip it. search_job_descriptions
-- matches on this same expression.
create index applications_jd_fts on public.applications
  using gin (to_tsvector('english', translate(coalesce(job_description, ''), '<>', '  ')));

alter table public.application_reminders
  add column job_description text,
  add column job_description_updated_at timestamptz;

-- Undo compares the live row with the action's logged row as a whole. Rows logged before
-- these columns existed lack the two keys, so without this every older application and
-- reminder action would come back as 'conflict'. Adding them as null matches what the
-- columns hold for those rows.
update public.actions
set before = case when before is not null and not before ? 'job_description'
                  then before || '{"job_description": null, "job_description_updated_at": null}'::jsonb else before end,
    after = case when after is not null and not after ? 'job_description'
                 then after || '{"job_description": null, "job_description_updated_at": null}'::jsonb else after end
where table_name in ('applications', 'application_reminders')
  and ((before is not null and not before ? 'job_description') or (after is not null and not after ? 'job_description'));

-- ---- Base resumes for Copy as prompt ------------------------------------------------
-- Minimal for slice 1: a name and the plain text of that base resume. The LaTeX columns
-- (preamble, header, section order, base selection) arrive with the builder in slice 2.
create table public.resume_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  base_text text,                      -- plain text of the base resume, as pasted; no contact details
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index resume_templates_name on public.resume_templates (lower(name)) where deleted_at is null;

insert into public.resume_templates (name) values ('SWE'), ('AI/ML');

-- ---- Resumes saved with an application ------------------------------------------------
-- One row per resume sent or saved. Slice 1 only attaches PDFs; template_id, selection,
-- tex and tex_hash stay null until the builder (slice 3) saves LaTeX snapshots.
--
-- A row belongs to an application, or to a "to apply" item (reminder_id) before it's
-- applied. Applying moves the reminder's rows onto the new application (see
-- close_apply_reminders below), so each row always has exactly one of the two.
create table public.application_resumes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.applications (id),
  reminder_id uuid references public.application_reminders (id),
  template_id uuid references public.resume_templates (id),
  selection jsonb,                     -- frozen copy of what was sent (slice 3)
  tex text,                            -- the exact LaTeX that was copied (slice 3)
  tex_hash text,
  pdf_path text,                       -- '<application_id or reminder_id>/<uuid>.pdf' in the private 'resumes' bucket
  pdf_name text,                       -- ritvik_mahapatra_resume_MM_DD_YYYY_<company>[_N].pdf, set by attach_resume_pdf;
                                       -- display and download name only, never part of the path
  pdf_bytes int,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint has_content check (tex is not null or pdf_path is not null),
  constraint one_parent check ((application_id is null) <> (reminder_id is null))
);

create index application_resumes_app on public.application_resumes (application_id, created_at desc);
create index application_resumes_reminder on public.application_resumes (reminder_id, created_at desc) where reminder_id is not null;
-- A PDF's name never repeats, removed rows included (attach_resume_pdf picks the next _N).
create unique index application_resumes_pdf_name on public.application_resumes (pdf_name) where pdf_name is not null;
create unique index application_resumes_dedupe on public.application_resumes (application_id, tex_hash)
  where deleted_at is null and tex_hash is not null;
create unique index application_resumes_pdf_path on public.application_resumes (pdf_path) where pdf_path is not null;

-- ---- Access: owner only, no DELETE -------------------------------------------------------
alter table public.resume_templates enable row level security;
alter table public.application_resumes enable row level security;
-- Drop whatever the project's default privileges handed out (older Supabase projects give
-- anon and authenticated everything on new tables), then grant only what's meant.
revoke all on public.resume_templates, public.application_resumes from anon, authenticated;
grant select, insert, update on public.resume_templates, public.application_resumes to authenticated;
create policy owner_all on public.resume_templates for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.application_resumes for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- ---- Copy as prompt wording ---------------------------------------------------------------
-- One more setting. Null means the starter wording the app ships with (lib/resume.ts).
alter table public.settings add column resume_prompt text;

-- ---- Private file storage -----------------------------------------------------------------
-- PDFs live in a private bucket under '<application_id>/<uuid>.pdf' (or '<reminder_id>/<uuid>.pdf'
-- for a to-apply item; the path never changes when applying moves the row): no public URL, 5 MB
-- and application/pdf enforced by Storage itself, read through 60-second signed links.
-- Only the owner may read or add files. There is no update or delete policy, so a file
-- is never replaced or removed: removing a resume soft-deletes its row and keeps the file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy resumes_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (select public.is_owner()));

create policy resumes_owner_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'resumes' and (select public.is_owner())
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
  );

-- ---- Undo ------------------------------------------------------------------------------------
-- Full list: start from the latest definition when changing it. This one is the list in
-- 20261113153000_saved_spends (the latest on main, ending 'chess_notes', 'saved_spends'),
-- plus this slice's two tables. Keep every name, even for a table a branch doesn't have
-- yet: dropping one silently turns off its Undo.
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
                              'callback_updates', 'chess_notes', 'saved_spends', 'application_resumes', 'resume_templates'])
$$;

-- ---- Carrying a reminder's job description onto its application -------------------------
-- Before an application is inserted (any way: the Applications tab, a reminder's Apply,
-- chat, an import), take the job description from the open reminder that the insert will
-- close, matched exactly as close_apply_reminders matches: same company, and the same
-- position or the only open reminder for that company. A reminder's own Mark applied
-- (apply_application_reminder, below) names its reminder, which wins over that guess.
-- Done before the insert, so the row the write function logs in actions already has it
-- and Undo stays consistent.
create function public.carry_job_description()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_open public.application_reminders[];
  v_pick public.application_reminders;
  v_chosen uuid := nullif(current_setting('talos.applying_reminder', true), '')::uuid;
begin
  if new.job_description is not null then
    return new;
  end if;

  select coalesce(array_agg(r order by r.created_at desc), '{}') into v_open
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.deleted_at is null and a.id is null
    and lower(btrim(r.company)) = lower(btrim(new.company));

  if v_chosen is not null then
    select x.* into v_pick from unnest(v_open) x where x.id = v_chosen;
  end if;
  if v_pick.id is null then
    select x.* into v_pick
    from unnest(v_open) x
    where lower(btrim(x.position)) = lower(btrim(coalesce(new.position, '')))
    limit 1;
  end if;
  if v_pick.id is null and cardinality(v_open) = 1 then
    v_pick := v_open[1];
  end if;

  if v_pick.id is not null and btrim(coalesce(v_pick.job_description, '')) <> '' then
    new.job_description := v_pick.job_description;
    new.job_description_updated_at := v_pick.job_description_updated_at;
  end if;
  return new;
end;
$$;

create trigger applications_carry_job_description
before insert on public.applications
for each row execute function public.carry_job_description();

-- Mark applied on a reminder, as 20261013191216_application_reminders defines it, plus
-- naming that reminder to carry_job_description for the insert (a transaction-local
-- setting, cleared right after), so two open reminders for one company and role can't
-- swap job descriptions.
create or replace function public.apply_application_reminder(p_id uuid, p_date date, p_resume_name text default null, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rem public.application_reminders;
  v_app public.applications;
  v_action uuid;
begin
  select r.* into v_rem
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.id = p_id and r.deleted_at is null and a.id is null
  for update of r;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  perform set_config('talos.applying_reminder', p_id::text, true);
  insert into public.applications (company, position, applied_date, status, resume_name)
  values (v_rem.company, v_rem.position, p_date, 'Applied', nullif(btrim(p_resume_name), ''))
  returning * into v_app;
  perform set_config('talos.applying_reminder', '', true);

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'applications', v_app.id, null, to_jsonb(v_app))
  returning id into v_action;

  -- The link itself is bookkeeping; it's what "open" is computed from, so no separate action.
  update public.application_reminders set application_id = v_app.id where id = p_id;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_app), 'action_id', v_action);
end;
$$;

-- ---- Write functions ---------------------------------------------------------------------------

-- Saved exactly as given; '' clears it. Unchanged text is a no-op (no actions row).
create function public.set_job_description(p_application_id uuid, p_text text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.applications;
  v_row public.applications;
  v_action uuid;
begin
  if p_text is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Use an empty text to clear it.');
  end if;
  if length(p_text) > 200000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Job description is over 200,000 characters.');
  end if;

  select * into v_before from public.applications where id = p_application_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.job_description is not distinct from p_text then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.applications
  set job_description = p_text, job_description_updated_at = now()
  where id = p_application_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'applications', p_application_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- The same for a "to apply" reminder that is still open.
create function public.set_reminder_job_description(p_reminder_id uuid, p_text text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.application_reminders;
  v_row public.application_reminders;
  v_action uuid;
begin
  if p_text is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Use an empty text to clear it.');
  end if;
  if length(p_text) > 200000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Job description is over 200,000 characters.');
  end if;

  select * into v_before from public.application_reminders where id = p_reminder_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  -- Applied: the application holds the job description now; edit it there.
  if v_before.application_id is not null
     and exists (select 1 from public.applications where id = v_before.application_id and deleted_at is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Already applied: edit the application''s job description.');
  end if;
  if v_before.job_description is not distinct from p_text then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.application_reminders
  set job_description = p_text, job_description_updated_at = now()
  where id = p_reminder_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_reminders', p_reminder_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- PDF names ---------------------------------------------------------------------------
-- An attached PDF is named ritvik_mahapatra_resume_MM_DD_YYYY_<company>.pdf: the day it was
-- attached (the owner's date, owner_today) zero-padded, then the company as a slug. A second
-- file for the same company on the same day gets _2, _3, ... (attach_resume_pdf picks the
-- first name no row has used, removed rows included, so a name never repeats).
-- lib/resume.ts mirrors these two functions for its unit tests; a test checks that the
-- prefix and the accent table below match it.

-- The company as a file name part: common Latin accents dropped (é -> e), every run of
-- anything but ASCII letters and digits turned into one underscore, lowercased, underscores
-- trimmed from both ends, at most 60 characters. 'Booz Allen Hamilton' -> booz_allen_hamilton,
-- 'AT&T' -> at_t, and a company with no letters or digits -> company.
create function public.resume_pdf_slug(p_company text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(btrim(left(btrim(lower(regexp_replace(
      translate(coalesce(p_company, ''),
                'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿ',
                'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOOooooooUUUUuuuuYyy'),
      '[^A-Za-z0-9]+', '_', 'g')), '_'), 60), '_'), ''),
    'company')
$$;

-- The n-th name for a company on a day (n = 1 has no suffix). The prefix lives only here.
create function public.resume_pdf_name(p_company text, p_day date, p_n int default 1)
returns text
language sql
stable
set search_path = ''
as $$
  select 'ritvik_mahapatra_resume' || '_' || to_char(p_day, 'MM_DD_YYYY') || '_' || public.resume_pdf_slug(p_company)
         || case when p_n > 1 then '_' || p_n::text else '' end || '.pdf'
$$;

-- Records a PDF the app already uploaded to the 'resumes' bucket, for an application or for
-- a "to apply" item that's still open (exactly one of the two ids). The path must be that
-- item's folder plus a uuid file name, and the file must exist there as a PDF of at most
-- 5 MB; its size is taken from Storage, not from the caller. The name is made here (see
-- resume_pdf_name above) from the item's company and today's date; the uploaded file's own
-- name isn't kept.
create function public.attach_resume_pdf(p_application_id uuid, p_reminder_id uuid, p_path text, p_tool text default 'manual')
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

  if p_path is null
     or p_path !~ ('^' || v_parent::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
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

-- ---- Applying moves a to-apply item's resume files onto the application -------------------
-- close_apply_reminders (20261025180000) links the open reminders a new application closes.
-- Same matching, plus: every resume row of those reminders (and of the deleted applications
-- they were linked to) moves to the new application, removed rows too, one actions row each
-- (tool 'apply', before and after). Moving removed rows means a later Undo of their
-- removal finds them changed and reports a conflict, instead of restoring a file onto a
-- parent that no page lists any more.
--
-- Undoing the application soft-deletes it and the reminder opens again, still linked to
-- that deleted application. Its moved rows stay on the deleted application, and the
-- to-apply page lists them through that link (list_resume_files below), so nothing is lost. Applying again
-- moves both kinds onto the new application. Undoing one move's own action puts that row
-- back on the reminder.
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
begin
  select coalesce(array_agg(r), '{}') into v_open
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.deleted_at is null and a.id is null
    and lower(btrim(r.company)) = lower(btrim(new.company));

  -- Same position, or the only open reminder for that company.
  select coalesce(array_agg(x.id), '{}'),
         coalesce(array_agg(x.application_id) filter (where x.application_id is not null), '{}')
    into v_ids, v_old_apps
  from unnest(v_open) x
  where lower(btrim(x.position)) = lower(btrim(coalesce(new.position, ''))) or cardinality(v_open) = 1;

  if cardinality(v_ids) = 0 then
    return new;
  end if;

  for v_before in
    select f.* from public.application_resumes f
    where f.reminder_id = any (v_ids) or f.application_id = any (v_old_apps)
    order by f.created_at
    for update
  loop
    update public.application_resumes
    set application_id = new.id, reminder_id = null
    where id = v_before.id
    returning * into v_row;

    insert into public.actions (tool, table_name, row_id, before, after)
    values ('apply', 'application_resumes', v_before.id, to_jsonb(v_before), to_jsonb(v_row));
  end loop;

  update public.application_reminders r
  set application_id = new.id
  where r.id = any (v_ids);

  return new;
end;
$$;

-- ---- What the Resume row lists -------------------------------------------------------------
-- One rule for both pages, following the reminder's link to its application either way, so a
-- file is never stranded whatever order moves, Undo and Redo happen in:
--   an application: its own files, plus files still on a to-apply item linked to it (one
--     restored by Undo after applying, or attached before a Redo re-linked the item);
--   a to-apply item: its own files, plus files on the application it links to while that
--     application is deleted (applying, then Undo of the application).
-- Exactly one of the two ids; live rows only, newest first.
create function public.list_resume_files(p_application_id uuid, p_reminder_id uuid)
returns setof public.application_resumes
language sql
stable
set search_path = ''
as $$
  select f.*
  from public.application_resumes f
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

-- Soft delete: the row gets deleted_at and the file stays, so Undo brings it back.
create function public.remove_resume_file(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.application_resumes;
  v_row public.application_resumes;
  v_action uuid;
begin
  select * into v_before from public.application_resumes where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  update public.application_resumes set deleted_at = now() where id = p_id returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_resumes', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- A base resume's plain text, pasted in Settings > Resumes. Saved exactly as given;
-- '' clears it (stored as null). Unchanged text is a no-op.
create function public.set_template_base_text(p_id uuid, p_text text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_templates;
  v_row public.resume_templates;
  v_text text := nullif(p_text, '');
  v_action uuid;
begin
  if length(coalesce(v_text, '')) > 100000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Base resume is over 100,000 characters.');
  end if;

  select * into v_before from public.resume_templates where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.base_text is not distinct from v_text then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.resume_templates set base_text = v_text, updated_at = now() where id = p_id returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_templates', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- The Copy as prompt wording. '' or null goes back to the starter wording. Logged like
-- the other settings (an actions row with no row id; settings aren't undoable).
-- p_if_current: the app's Undo passes the wording it is undoing; if the wording has changed
-- since (a later save), nothing is written and 'conflict' comes back.
create function public.set_resume_prompt(p_text text, p_tool text default 'manual', p_if_current text default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.settings;
  v_row public.settings;
  v_text text := nullif(p_text, '');
begin
  if length(coalesce(v_text, '')) > 20000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Prompt is over 20,000 characters.');
  end if;

  select * into v_before from public.settings where id = 1 for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_if_current is not null and coalesce(v_before.resume_prompt, '') <> p_if_current then
    return jsonb_build_object('status', 'conflict');
  end if;
  if v_before.resume_prompt is not distinct from v_text then
    return jsonb_build_object('status', 'unchanged');
  end if;

  update public.settings set resume_prompt = v_text where id = 1 returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, to_jsonb(v_before), to_jsonb(v_row));

  -- The wording it replaced ('' for the starter), so the app's Undo can write it back.
  return jsonb_build_object('status', 'saved', 'action_id', null, 'previous', coalesce(v_before.resume_prompt, ''));
end;
$$;

-- ---- Search ---------------------------------------------------------------------------------------
-- Keyword search over live applications' job descriptions, newest first, at most 50 rows,
-- plus how many match in all and how many live applications there are.
--
-- Snippets mark the hit with U+E000 (start) and U+E001 (end), plain characters the app
-- splits on to draw highlights; nothing is ever HTML. Those two characters are removed
-- from the text first, so a job description can't fake a highlight.
--
-- p_substring: a case-insensitive substring match instead of English full-text search.
-- The app uses it for terms under three characters or with symbols ("C++", "Go"), which
-- stemming would drop.
create function public.search_job_descriptions(p_q text, p_substring boolean default false)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_s text := chr(57344);  -- U+E000
  v_e text := chr(57345);  -- U+E001
  v_q text := btrim(coalesce(p_q, ''));
  v_total int;
  v_matches int;
  v_results jsonb;
  v_tsq tsquery;
begin
  select count(*) into v_total from public.applications where deleted_at is null;
  if v_q = '' then
    return jsonb_build_object('total', v_total, 'matches', 0, 'results', '[]'::jsonb);
  end if;

  if p_substring then
    with hits as (
      select a.id, a.company, a.position, a.applied_date, a.created_at,
             translate(a.job_description, v_s || v_e, '') as jd
      from public.applications a
      where a.deleted_at is null and a.job_description is not null
        and strpos(lower(translate(a.job_description, v_s || v_e, '')), lower(v_q)) > 0
    ), placed as (
      select h.*, strpos(lower(h.jd), lower(v_q)) as pos, length(v_q) as len from hits h
    )
    select count(*)::int,
           coalesce(jsonb_agg(r order by r.applied_date desc, r.created_at desc) filter (where r.rn <= 50), '[]'::jsonb)
      into v_matches, v_results
    from (
      select p.id as application_id, p.company, p.position, p.applied_date, p.created_at,
             row_number() over (order by p.applied_date desc, p.created_at desc) as rn,
             case when p.pos > 81 then '… ' else '' end
               || substr(p.jd, greatest(1, p.pos - 80), p.pos - greatest(1, p.pos - 80))
               || v_s || substr(p.jd, p.pos, p.len) || v_e
               || substr(p.jd, p.pos + p.len, 80)
               || case when p.pos + p.len + 80 <= length(p.jd) then ' …' else '' end as snippet
      from placed p
    ) r;
  else
    v_tsq := websearch_to_tsquery('english', v_q);
    select count(*)::int,
           coalesce(jsonb_agg(r order by r.applied_date desc, r.created_at desc) filter (where r.rn <= 50), '[]'::jsonb)
      into v_matches, v_results
    from (
      select a.id as application_id, a.company, a.position, a.applied_date, a.created_at,
             row_number() over (order by a.applied_date desc, a.created_at desc) as rn,
             -- ts_headline's parser drops tag-like text ("List<T>" would lose "<T>"), so < and >
             -- ride through it as U+E002 and U+E003 and are put back after.
             translate(
               ts_headline('english', translate(a.job_description, '<>' || v_s || v_e, chr(57346) || chr(57347)), v_tsq,
                 format('StartSel="%s", StopSel="%s", MaxFragments=2, MaxWords=20, MinWords=8, FragmentDelimiter=" … "', v_s, v_e)),
               chr(57346) || chr(57347), '<>') as snippet
      from public.applications a
      where a.deleted_at is null and a.job_description is not null
        and to_tsvector('english', translate(coalesce(a.job_description, ''), '<>', '  ')) @@ v_tsq
    ) r;
  end if;

  -- Only the 50 newest carry their row; rn is internal.
  select coalesce(jsonb_agg(x - 'rn' order by (x->>'rn')::int), '[]'::jsonb) into v_results
  from jsonb_array_elements(v_results) x;

  return jsonb_build_object('total', v_total, 'matches', v_matches, 'results', v_results);
end;
$$;

-- ---- Execute rights ---------------------------------------------------------------------------------
revoke execute on function
  public.set_job_description(uuid, text, text),
  public.set_reminder_job_description(uuid, text, text),
  public.attach_resume_pdf(uuid, uuid, text, text),
  public.resume_pdf_slug(text),
  public.resume_pdf_name(text, date, int),
  public.list_resume_files(uuid, uuid),
  public.remove_resume_file(uuid, text),
  public.set_template_base_text(uuid, text, text),
  public.set_resume_prompt(text, text, text),
  public.search_job_descriptions(text, boolean)
from public, anon;

grant execute on function
  public.set_job_description(uuid, text, text),
  public.set_reminder_job_description(uuid, text, text),
  public.attach_resume_pdf(uuid, uuid, text, text),
  public.resume_pdf_slug(text),
  public.resume_pdf_name(text, date, int),
  public.list_resume_files(uuid, uuid),
  public.remove_resume_file(uuid, text),
  public.set_template_base_text(uuid, text, text),
  public.set_resume_prompt(text, text, text),
  public.search_job_descriptions(text, boolean)
to authenticated;

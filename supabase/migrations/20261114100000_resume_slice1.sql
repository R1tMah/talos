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

create index applications_jd_fts on public.applications
  using gin (to_tsvector('english', coalesce(job_description, '')));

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
create table public.application_resumes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id),
  template_id uuid references public.resume_templates (id),
  selection jsonb,                     -- frozen copy of what was sent (slice 3)
  tex text,                            -- the exact LaTeX that was copied (slice 3)
  tex_hash text,
  pdf_path text,                       -- '<application_id>/<uuid>.pdf' in the private 'resumes' bucket
  pdf_name text,                       -- the file's own name, display only, never part of the path
  pdf_bytes int,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint has_content check (tex is not null or pdf_path is not null)
);

create index application_resumes_app on public.application_resumes (application_id, created_at desc);
create unique index application_resumes_dedupe on public.application_resumes (application_id, tex_hash)
  where deleted_at is null and tex_hash is not null;
create unique index application_resumes_pdf_path on public.application_resumes (pdf_path) where pdf_path is not null;

-- ---- Access: owner only, no DELETE -------------------------------------------------------
alter table public.resume_templates enable row level security;
alter table public.application_resumes enable row level security;
grant select, insert, update on public.resume_templates, public.application_resumes to authenticated;
create policy owner_all on public.resume_templates for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.application_resumes for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- ---- Copy as prompt wording ---------------------------------------------------------------
-- One more setting. Null means the starter wording the app ships with (lib/resume.ts).
alter table public.settings add column resume_prompt text;

-- ---- Private file storage -----------------------------------------------------------------
-- PDFs live in a private bucket under '<application_id>/<uuid>.pdf': no public URL, 5 MB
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
-- 20261113110000_callback_updates (which added 'callback_updates' on top of
-- 20261108100000_eod_custom's 'eod_answers'), plus this slice's two tables. Keep every
-- name, even for a table a branch doesn't have yet: dropping one silently turns off its Undo.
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
                              'callback_updates', 'application_resumes', 'resume_templates'])
$$;

-- ---- Carrying a reminder's job description onto its application -------------------------
-- Before an application is inserted (any way: the Applications tab, a reminder's Apply,
-- chat, an import), take the job description from the open reminder that the insert will
-- close, matched exactly as close_apply_reminders matches: same company, and the same
-- position or the only open reminder for that company. Done before the insert, so the
-- row the write function logs in actions already has it and Undo stays consistent.
create function public.carry_job_description()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_open public.application_reminders[];
  v_pick public.application_reminders;
begin
  if new.job_description is not null then
    return new;
  end if;

  select coalesce(array_agg(r order by r.created_at desc), '{}') into v_open
  from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.deleted_at is null and a.id is null
    and lower(btrim(r.company)) = lower(btrim(new.company));

  select x.* into v_pick
  from unnest(v_open) x
  where lower(btrim(x.position)) = lower(btrim(coalesce(new.position, '')))
  limit 1;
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

-- Records a PDF the app already uploaded to the 'resumes' bucket. The path must be this
-- application's folder plus a uuid file name, and the file must exist there as a PDF of at
-- most 5 MB; its size is taken from Storage, not from the caller. The file name is kept
-- for display only.
create function public.attach_resume_pdf(p_application_id uuid, p_path text, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_size bigint;
  v_mime text;
  v_name text := left(btrim(coalesce(p_name, '')), 255);
  v_row public.application_resumes;
  v_action uuid;
begin
  if not exists (select 1 from public.applications where id = p_application_id and deleted_at is null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_path is null
     or p_path !~ ('^' || p_application_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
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
  -- A retry after a lost response finds its own row: report it saved, with no new action.
  select * into v_row from public.application_resumes where pdf_path = p_path;
  if found then
    if v_row.application_id = p_application_id and v_row.deleted_at is null then
      return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
    end if;
    return jsonb_build_object('status', 'invalid', 'detail', 'That file is already attached.');
  end if;

  insert into public.application_resumes (application_id, pdf_path, pdf_name, pdf_bytes)
  values (p_application_id, p_path, coalesce(nullif(v_name, ''), 'resume.pdf'), v_size::int)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_resumes', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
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
create function public.set_resume_prompt(p_text text, p_tool text default 'manual')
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
             ts_headline('english', translate(a.job_description, v_s || v_e, ''), v_tsq,
               format('StartSel="%s", StopSel="%s", MaxFragments=2, MaxWords=20, MinWords=8, FragmentDelimiter=" … "', v_s, v_e)) as snippet
      from public.applications a
      where a.deleted_at is null and a.job_description is not null
        and to_tsvector('english', coalesce(a.job_description, '')) @@ v_tsq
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
  public.attach_resume_pdf(uuid, text, text, text),
  public.remove_resume_file(uuid, text),
  public.set_template_base_text(uuid, text, text),
  public.set_resume_prompt(text, text),
  public.search_job_descriptions(text, boolean)
from public, anon;

grant execute on function
  public.set_job_description(uuid, text, text),
  public.set_reminder_job_description(uuid, text, text),
  public.attach_resume_pdf(uuid, text, text, text),
  public.remove_resume_file(uuid, text),
  public.set_template_base_text(uuid, text, text),
  public.set_resume_prompt(text, text),
  public.search_job_descriptions(text, boolean)
to authenticated;

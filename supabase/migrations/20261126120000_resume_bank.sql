-- Resume Studio, slice 2: the bullet bank (entries, bullets, skill lines), the LaTeX side of
-- each template, bullet search, and the one-time import. No model is called anywhere.
--
-- Same conventions as slice 1 (20261126100000_resume_slice1): write functions are security
-- invoker (so owner-only RLS applies to every statement), each records an actions row with
-- before and after (so Undo works), returns jsonb { status, row, action_id }, and deletes
-- are soft. No DELETE grant anywhere, and anon gets nothing.
--
-- The bank grows only through save_bullet_to_bank (Save to bank, or a bullet typed on the
-- bank screen) and import_resume_bank (the one-time import). Editing a bank bullet never
-- touches an application's saved snapshot: application_resumes.selection is a frozen copy.
--
-- Privacy: bullets, headers and preambles are the owner's own words, and header_tex holds
-- contact details. Chat tools, the review packet and the weekly email never read these
-- tables, and errors raised here name ids, keys and positions only, never the text.

-- ---- Templates get their LaTeX side ----------------------------------------------------
-- section_order: section titles as written in the .tex ('Experience', 'Technical Skills'),
--   in output order; lib/resumeTex maps each to its kind.
-- base_selection: the base resume by bank row id, in order:
--   {"entries": [{"entry_id": uuid, "bullet_ids": [uuid, ...]}, ...], "skill_lines": [uuid, ...]}
--   Bank rows are shared, so a copied template (add_resume_template) points at the same rows;
--   each template's selection is its own.
-- skills_open_tex: the skills block's opening lines as the .tex wrote them (`\begin{itemize}[...]`
--   then `\small{\item{`); '' means lib/resumeTex's default (Jake's SKILLS_OPEN).
alter table public.resume_templates
  add column preamble_tex text not null default '',
  add column header_tex text not null default '',
  add column skills_open_tex text not null default '',
  add column section_order text[] not null default '{education,experience,projects,skills}',
  add column base_selection jsonb not null default '{"entries": [], "skill_lines": []}';

-- Undo compares the live row with the action's logged row as a whole. Template actions
-- logged before these columns existed (slice 1's base text edits) lack the five keys, so
-- without this they would all come back as 'conflict'. The keys get the values the columns
-- hold for those rows: the defaults.
update public.actions
set before = case when before is not null and not before ? 'preamble_tex'
                  then before || jsonb_build_object('preamble_tex', '', 'header_tex', '', 'skills_open_tex', '',
                         'section_order', to_jsonb('{education,experience,projects,skills}'::text[]),
                         'base_selection', '{"entries": [], "skill_lines": []}'::jsonb)
                  else before end,
    after = case when after is not null and not after ? 'preamble_tex'
                 then after || jsonb_build_object('preamble_tex', '', 'header_tex', '', 'skills_open_tex', '',
                        'section_order', to_jsonb('{education,experience,projects,skills}'::text[]),
                        'base_selection', '{"entries": [], "skill_lines": []}'::jsonb)
                 else after end
where table_name = 'resume_templates'
  and ((before is not null and not before ? 'preamble_tex') or (after is not null and not after ? 'preamble_tex'));

-- ---- The bank -------------------------------------------------------------------------------
-- Tags say which base resume an item came from or is meant for: swe, aiml. An entry's tags
-- are the files it appears in (so SWE-only entries are tagged swe, Talos aiml).
create table public.resume_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('experience', 'project', 'education')),
  title text,                          -- experience: role. project: project name. Plain text.
  org text,                            -- experience: company. Plain text.
  tech text,                           -- project: the tech line after the name. Plain text.
  dates_text text,                     -- as written, with an en dash ('August 2026 – January 2027')
  url text,                            -- project link, TeX-ready (output verbatim inside \href)
  raw_tex text,                        -- education: the whole block, verbatim
  tags text[] not null default '{}' check (tags <@ array['swe', 'aiml']::text[]),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- The same key lib/resumeTex's entryKey() builds. Write functions store blank fields as
-- null and trim the rest, so the key never differs by spacing.
create unique index resume_entries_key on public.resume_entries
  (kind, lower(coalesce(org, '')), lower(coalesce(title, '')), coalesce(dates_text, '')) where deleted_at is null;

create table public.resume_bullets (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.resume_entries (id),
  body text not null check (btrim(body) <> ''),  -- as typed (plain) or as written in the .tex (latex)
  format text not null default 'plain' check (format in ('plain', 'latex')),
  tags text[] not null default '{}' check (tags <@ array['swe', 'aiml']::text[]),
  source text not null default 'manual' check (source in ('import', 'bank', 'manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index resume_bullets_entry on public.resume_bullets (entry_id, created_at);
-- < and > count as spaces, as in slice 1's job description index; search_resume_bullets
-- matches on this same expression.
create index resume_bullets_fts on public.resume_bullets
  using gin (to_tsvector('english', translate(body, '<>', '  '))) where deleted_at is null;

create table public.resume_skill_lines (
  id uuid primary key default gen_random_uuid(),
  category text not null check (btrim(category) <> ''),  -- 'Languages', 'Frameworks', ...
  body text not null,                  -- the list as written. Plain text.
  tags text[] not null default '{}' check (tags <@ array['swe', 'aiml']::text[]),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---- Access: owner only, no DELETE --------------------------------------------------------------
alter table public.resume_entries enable row level security;
alter table public.resume_bullets enable row level security;
alter table public.resume_skill_lines enable row level security;
-- Drop whatever the project's default privileges handed out, then grant only what's meant.
revoke all on public.resume_entries, public.resume_bullets, public.resume_skill_lines from anon, authenticated;
grant select, insert, update on public.resume_entries, public.resume_bullets, public.resume_skill_lines to authenticated;
create policy owner_all on public.resume_entries for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.resume_bullets for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
create policy owner_all on public.resume_skill_lines for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- ---- Undo ---------------------------------------------------------------------------------------
-- Full list: start from the latest definition when changing it. This one is the list in
-- 20261126100000_resume_slice1 (20261113153000_saved_spends's list plus application_resumes
-- and resume_templates), plus this slice's three tables. Keep every name, even for a table a
-- branch doesn't have yet: dropping one silently turns off its Undo.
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
                              'resume_entries', 'resume_bullets', 'resume_skill_lines'])
$$;

-- ---- Helpers ------------------------------------------------------------------------------------
-- "Identical after collapsing whitespace": every run of whitespace is one space, ends trimmed.
create function public.resume_norm_text(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))
$$;

-- Tags as stored: distinct, sorted, nulls and blanks dropped, lowercased and trimmed.
create function public.resume_norm_tags(p text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct lower(btrim(t)) order by lower(btrim(t))), '{}')
  from unnest(coalesce(p, '{}'::text[])) t
  where t is not null and btrim(t) <> ''
$$;

-- True when every tag is one the bank knows.
create function public.resume_tags_ok(p text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.resume_norm_tags(p) <@ array['swe', 'aiml']::text[]
$$;

-- Blank is null, the rest trimmed: how every heading field is stored.
create function public.resume_field(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(p), '')
$$;

-- Dates as stored: a field, with each LaTeX `--` (copied from a .tex) as the en dash the
-- import's parser stores (the same rule as its dates(): every `--`, so `---` becomes `–-`),
-- so a typed entry and an imported one get the same key.
create function public.resume_dates(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(public.resume_field(p), '--', '–')
$$;

-- One bullet per entry, format and whitespace-collapsed text; one skill line per category
-- (any case) and collapsed list. Enforced here so nothing (two tabs, an Undo restoring a
-- removed row, the import) can leave two live copies: the write that would fails instead.
create unique index resume_bullets_text on public.resume_bullets (entry_id, format, md5(public.resume_norm_text(body))) where deleted_at is null;
create unique index resume_skill_lines_text on public.resume_skill_lines (md5(lower(category) || chr(31) || public.resume_norm_text(body))) where deleted_at is null;

-- What's wrong with a base_selection, or null when it's well formed and every id it names
-- exists in the bank (removed rows count: a removed row's id is still that row).
create function public.resume_selection_problem(p jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_e jsonb;
  v_x jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return 'base_selection must be an object.'; end if;
  if jsonb_typeof(p->'entries') is distinct from 'array' or jsonb_typeof(p->'skill_lines') is distinct from 'array' then
    return 'base_selection needs entries and skill_lines arrays.';
  end if;
  if jsonb_array_length(p->'entries') > 200 or jsonb_array_length(p->'skill_lines') > 100 then
    return 'base_selection is too long.';
  end if;
  for v_e in select * from jsonb_array_elements(p->'entries') loop
    if jsonb_typeof(v_e) <> 'object' or jsonb_typeof(v_e->'entry_id') is distinct from 'string'
       or (v_e->>'entry_id') !~ v_uuid or jsonb_typeof(v_e->'bullet_ids') is distinct from 'array' then
      return 'Each base_selection entry needs an entry_id and bullet_ids.';
    end if;
    if not exists (select 1 from public.resume_entries where id = (v_e->>'entry_id')::uuid) then
      return format('Unknown entry %s.', v_e->>'entry_id');
    end if;
    for v_x in select * from jsonb_array_elements(v_e->'bullet_ids') loop
      if jsonb_typeof(v_x) <> 'string' or (v_x #>> '{}') !~ v_uuid then return 'bullet_ids must be ids.'; end if;
      if not exists (select 1 from public.resume_bullets where id = (v_x #>> '{}')::uuid and entry_id = (v_e->>'entry_id')::uuid) then
        return format('Bullet %s is not under entry %s.', v_x #>> '{}', v_e->>'entry_id');
      end if;
    end loop;
  end loop;
  for v_x in select * from jsonb_array_elements(p->'skill_lines') loop
    if jsonb_typeof(v_x) <> 'string' or (v_x #>> '{}') !~ v_uuid then return 'skill_lines must be ids.'; end if;
    if not exists (select 1 from public.resume_skill_lines where id = (v_x #>> '{}')::uuid) then
      return format('Unknown skill line %s.', v_x #>> '{}');
    end if;
  end loop;
  return null;
end;
$$;

-- What's wrong with an entry's fields, or null.
create function public.resume_entry_problem(p_kind text, p_title text, p_org text, p_tech text, p_dates text, p_url text, p_raw text, p_tags text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_kind is null or p_kind not in ('experience', 'project', 'education') then 'Kind must be experience, project or education.'
    when greatest(length(coalesce(p_title, '')), length(coalesce(p_org, '')), length(coalesce(p_tech, '')), length(coalesce(p_dates, ''))) > 500
      then 'A field is over 500 characters.'
    when length(coalesce(p_url, '')) > 2000 then 'The link is over 2,000 characters.'
    when length(coalesce(p_raw, '')) > 50000 then 'The block is over 50,000 characters.'
    when p_kind = 'experience' and p_title is null and p_org is null then 'An experience needs a role or a company.'
    when p_kind = 'project' and p_title is null then 'A project needs a name.'
    when p_kind = 'education' and btrim(coalesce(p_raw, '')) = '' then 'Education needs its LaTeX block.'
    when not public.resume_tags_ok(p_tags) then 'Tags must be swe or aiml.'
    else null
  end
$$;

-- ---- Entries ------------------------------------------------------------------------------------

create function public.add_resume_entry(
  p_kind text, p_title text, p_org text, p_tech text, p_dates_text text, p_url text, p_raw_tex text,
  p_tags text[] default '{}', p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_title text := public.resume_field(p_title);
  v_org text := public.resume_field(p_org);
  v_tech text := public.resume_field(p_tech);
  v_dates text := public.resume_dates(p_dates_text);
  v_url text := public.resume_field(p_url);
  v_raw text := nullif(p_raw_tex, '');
  v_problem text;
  v_row public.resume_entries;
  v_action uuid;
begin
  v_problem := public.resume_entry_problem(p_kind, v_title, v_org, v_tech, v_dates, v_url, v_raw, p_tags);
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;

  select * into v_row from public.resume_entries
  where deleted_at is null and kind = p_kind and lower(coalesce(org, '')) = lower(coalesce(v_org, ''))
    and lower(coalesce(title, '')) = lower(coalesce(v_title, '')) and coalesce(dates_text, '') = coalesce(v_dates, '');
  if found then
    return jsonb_build_object('status', 'exists', 'row', to_jsonb(v_row), 'action_id', null);
  end if;

  insert into public.resume_entries (kind, title, org, tech, dates_text, url, raw_tex, tags)
  values (p_kind, v_title, v_org, v_tech, v_dates, v_url, v_raw, public.resume_norm_tags(p_tags))
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_entries', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Replaces every field but the kind. Unchanged is a no-op (no actions row).
create function public.update_resume_entry(
  p_id uuid, p_title text, p_org text, p_tech text, p_dates_text text, p_url text, p_raw_tex text,
  p_tags text[], p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_title text := public.resume_field(p_title);
  v_org text := public.resume_field(p_org);
  v_tech text := public.resume_field(p_tech);
  v_dates text := public.resume_dates(p_dates_text);
  v_url text := public.resume_field(p_url);
  v_raw text := nullif(p_raw_tex, '');
  v_tags text[] := public.resume_norm_tags(p_tags);
  v_problem text;
  v_before public.resume_entries;
  v_row public.resume_entries;
  v_action uuid;
begin
  select * into v_before from public.resume_entries where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  v_problem := public.resume_entry_problem(v_before.kind, v_title, v_org, v_tech, v_dates, v_url, v_raw, p_tags);
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if (v_before.title, v_before.org, v_before.tech, v_before.dates_text, v_before.url, v_before.raw_tex, v_before.tags)
     is not distinct from (v_title, v_org, v_tech, v_dates, v_url, v_raw, v_tags) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;
  if exists (select 1 from public.resume_entries
             where deleted_at is null and id <> p_id and kind = v_before.kind
               and lower(coalesce(org, '')) = lower(coalesce(v_org, '')) and lower(coalesce(title, '')) = lower(coalesce(v_title, ''))
               and coalesce(dates_text, '') = coalesce(v_dates, '')) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Another entry already has that role, company and dates.');
  end if;

  update public.resume_entries
  set title = v_title, org = v_org, tech = v_tech, dates_text = v_dates, url = v_url, raw_tex = v_raw, tags = v_tags, updated_at = now()
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_entries', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Soft delete. Its bullets stay as they are and are hidden with it; Undo brings both back.
create function public.delete_resume_entry(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_entries;
  v_row public.resume_entries;
  v_action uuid;
begin
  select * into v_before from public.resume_entries where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.resume_entries set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_entries', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Bullets ------------------------------------------------------------------------------------

-- Save to bank: only ever inserts. A live bullet under the same entry, in the same format,
-- whose text is identical after collapsing whitespace means it's already there: 'exists'
-- with that row, and nothing is added. The body is stored exactly as given.
-- p_source: 'bank' (Save to bank from the builder) or 'manual' (typed on the bank screen).
create function public.save_bullet_to_bank(
  p_entry_id uuid, p_body text, p_format text default 'plain', p_tags text[] default '{}',
  p_source text default 'bank', p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_row public.resume_bullets;
  v_action uuid;
begin
  if p_body is null or btrim(p_body) = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'The bullet is empty.');
  end if;
  if length(p_body) > 5000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The bullet is over 5,000 characters.');
  end if;
  if p_format is null or p_format not in ('plain', 'latex') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Format must be plain or latex.');
  end if;
  if p_source is null or p_source not in ('bank', 'manual') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Source must be bank or manual.');
  end if;
  if not public.resume_tags_ok(p_tags) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Tags must be swe or aiml.');
  end if;
  perform 1 from public.resume_entries where id = p_entry_id and deleted_at is null for share;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  -- One save per entry at a time, so two at once can't both insert the same text.
  perform pg_advisory_xact_lock(hashtext('public.resume_bullets:' || p_entry_id::text));

  select * into v_row from public.resume_bullets
  where entry_id = p_entry_id and deleted_at is null and format = p_format
    and public.resume_norm_text(body) = public.resume_norm_text(p_body)
  order by created_at
  limit 1;
  if found then
    return jsonb_build_object('status', 'exists', 'row', to_jsonb(v_row), 'action_id', null);
  end if;

  insert into public.resume_bullets (entry_id, body, format, tags, source)
  values (p_entry_id, p_body, p_format, public.resume_norm_tags(p_tags), p_source)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_bullets', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Bank screen only. Changes the bank row and nothing else: saved applications keep their
-- frozen copies. Unchanged is a no-op; text that another live bullet under the same entry
-- already has (same format, whitespace collapsed) is refused.
create function public.update_resume_bullet(p_id uuid, p_body text, p_format text, p_tags text[], p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_bullets;
  v_row public.resume_bullets;
  v_tags text[] := public.resume_norm_tags(p_tags);
  v_action uuid;
begin
  if p_body is null or btrim(p_body) = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'The bullet is empty.');
  end if;
  if length(p_body) > 5000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The bullet is over 5,000 characters.');
  end if;
  if p_format is null or p_format not in ('plain', 'latex') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Format must be plain or latex.');
  end if;
  if not public.resume_tags_ok(p_tags) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Tags must be swe or aiml.');
  end if;

  select * into v_before from public.resume_bullets where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (v_before.body, v_before.format, v_before.tags) is not distinct from (p_body, p_format, v_tags) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;
  perform pg_advisory_xact_lock(hashtext('public.resume_bullets:' || v_before.entry_id::text));
  if exists (select 1 from public.resume_bullets
             where entry_id = v_before.entry_id and id <> p_id and deleted_at is null and format = p_format
               and public.resume_norm_text(body) = public.resume_norm_text(p_body)) then
    return jsonb_build_object('status', 'invalid', 'detail', 'That text is already a bullet under this entry.');
  end if;

  update public.resume_bullets set body = p_body, format = p_format, tags = v_tags, updated_at = now()
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_bullets', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.delete_resume_bullet(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_bullets;
  v_row public.resume_bullets;
  v_action uuid;
begin
  select * into v_before from public.resume_bullets where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.resume_bullets set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_bullets', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Skill lines --------------------------------------------------------------------------------
-- Several versions of one category may exist (the SWE and AI/ML Languages lines). The same
-- category with the same list (whitespace collapsed) is 'exists'.

create function public.add_skill_line(p_category text, p_body text, p_tags text[] default '{}', p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_cat text := public.resume_field(p_category);
  v_row public.resume_skill_lines;
  v_action uuid;
begin
  if v_cat is null or length(v_cat) > 100 then
    return jsonb_build_object('status', 'invalid', 'detail', 'A skill line needs a category of at most 100 characters.');
  end if;
  if p_body is null or length(p_body) > 2000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The list must be at most 2,000 characters.');
  end if;
  if not public.resume_tags_ok(p_tags) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Tags must be swe or aiml.');
  end if;
  perform pg_advisory_xact_lock(hashtext('public.resume_skill_lines'));
  select * into v_row from public.resume_skill_lines
  where deleted_at is null and lower(category) = lower(v_cat) and public.resume_norm_text(body) = public.resume_norm_text(p_body)
  order by created_at limit 1;
  if found then
    return jsonb_build_object('status', 'exists', 'row', to_jsonb(v_row), 'action_id', null);
  end if;

  insert into public.resume_skill_lines (category, body, tags)
  values (v_cat, p_body, public.resume_norm_tags(p_tags))
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_skill_lines', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.update_skill_line(p_id uuid, p_category text, p_body text, p_tags text[], p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_cat text := public.resume_field(p_category);
  v_tags text[] := public.resume_norm_tags(p_tags);
  v_before public.resume_skill_lines;
  v_row public.resume_skill_lines;
  v_action uuid;
begin
  if v_cat is null or length(v_cat) > 100 then
    return jsonb_build_object('status', 'invalid', 'detail', 'A skill line needs a category of at most 100 characters.');
  end if;
  if p_body is null or length(p_body) > 2000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The list must be at most 2,000 characters.');
  end if;
  if not public.resume_tags_ok(p_tags) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Tags must be swe or aiml.');
  end if;
  -- The same lock order as the import: the advisory lock, then the row.
  perform pg_advisory_xact_lock(hashtext('public.resume_skill_lines'));
  select * into v_before from public.resume_skill_lines where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if (v_before.category, v_before.body, v_before.tags) is not distinct from (v_cat, p_body, v_tags) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;
  if exists (select 1 from public.resume_skill_lines
             where deleted_at is null and id <> p_id and lower(category) = lower(v_cat)
               and public.resume_norm_text(body) = public.resume_norm_text(p_body)) then
    return jsonb_build_object('status', 'invalid', 'detail', 'That skill line is already in the bank.');
  end if;

  update public.resume_skill_lines set category = v_cat, body = p_body, tags = v_tags, updated_at = now()
  where id = p_id
  returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_skill_lines', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

create function public.delete_skill_line(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_skill_lines;
  v_row public.resume_skill_lines;
  v_action uuid;
begin
  select * into v_before from public.resume_skill_lines where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.resume_skill_lines set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_skill_lines', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Templates ----------------------------------------------------------------------------------

-- What's wrong with a template's fields, or null. Any argument may be null (not checked).
create function public.resume_template_problem(p_name text, p_preamble text, p_header text, p_order text[], p_selection jsonb, p_base_text text,
  p_skills_open text default null)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_name is not null and (btrim(p_name) = '' or length(btrim(p_name)) > 60) then
    return 'A template needs a name of at most 60 characters.';
  end if;
  if length(coalesce(p_preamble, '')) > 200000 then return 'The preamble is over 200,000 characters.'; end if;
  if length(coalesce(p_header, '')) > 20000 then return 'The header is over 20,000 characters.'; end if;
  if length(coalesce(p_skills_open, '')) > 2000 then return 'The skills opening is over 2,000 characters.'; end if;
  if length(coalesce(p_base_text, '')) > 100000 then return 'Base resume is over 100,000 characters.'; end if;
  if p_order is not null and (cardinality(p_order) > 12
      or exists (select 1 from unnest(p_order) s where s is null or btrim(s) = '' or length(s) > 100)) then
    return 'Section order must be at most 12 section titles.';
  end if;
  if p_selection is not null then
    return public.resume_selection_problem(p_selection);
  end if;
  return null;
end;
$$;

-- Every argument but the id may be null, which keeps that field as it is. base_text ''
-- clears it (stored as null), as set_template_base_text does. Preamble, header and skills
-- opening are saved exactly as given (skills opening '' means the default). Unchanged is a no-op.
-- p_skills_open_tex comes last so positional calls written before it still work.
create function public.update_resume_template(
  p_id uuid, p_name text default null, p_preamble_tex text default null, p_header_tex text default null,
  p_section_order text[] default null, p_base_selection jsonb default null, p_base_text text default null,
  p_tool text default 'manual', p_skills_open_tex text default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_templates;
  v_row public.resume_templates;
  v_problem text;
  v_action uuid;
begin
  v_problem := public.resume_template_problem(p_name, p_preamble_tex, p_header_tex, p_section_order, p_base_selection, p_base_text,
    p_skills_open_tex);
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  select * into v_before from public.resume_templates where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_name is not null and exists (select 1 from public.resume_templates
                                    where deleted_at is null and id <> p_id and lower(name) = lower(btrim(p_name))) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Another template has that name.');
  end if;

  v_row := v_before;
  v_row.name := coalesce(btrim(p_name), v_before.name);
  v_row.preamble_tex := coalesce(p_preamble_tex, v_before.preamble_tex);
  v_row.header_tex := coalesce(p_header_tex, v_before.header_tex);
  v_row.skills_open_tex := coalesce(p_skills_open_tex, v_before.skills_open_tex);
  v_row.section_order := coalesce(p_section_order, v_before.section_order);
  v_row.base_selection := coalesce(p_base_selection, v_before.base_selection);
  v_row.base_text := case when p_base_text is null then v_before.base_text else nullif(p_base_text, '') end;
  if (v_row.name, v_row.preamble_tex, v_row.header_tex, v_row.skills_open_tex, v_row.section_order, v_row.base_selection, v_row.base_text)
     is not distinct from (v_before.name, v_before.preamble_tex, v_before.header_tex, v_before.skills_open_tex, v_before.section_order,
                           v_before.base_selection, v_before.base_text) then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.resume_templates
  set name = v_row.name, preamble_tex = v_row.preamble_tex, header_tex = v_row.header_tex, skills_open_tex = v_row.skills_open_tex,
      section_order = v_row.section_order,
      base_selection = v_row.base_selection, base_text = v_row.base_text, updated_at = now()
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_templates', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- "Add template": a copy of a live template under a new name (preamble, header, skills
-- opening, section order, base selection and base text). The copy's selection points at the same shared bank
-- rows; editing the copy changes only the copy's row.
create function public.add_resume_template(p_source_id uuid, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_src public.resume_templates;
  v_row public.resume_templates;
  v_problem text;
  v_action uuid;
begin
  v_problem := public.resume_template_problem(coalesce(p_name, ''), null, null, null, null, null);
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  select * into v_src from public.resume_templates where id = p_source_id and deleted_at is null;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (select 1 from public.resume_templates where deleted_at is null and lower(name) = lower(btrim(p_name))) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Another template has that name.');
  end if;

  insert into public.resume_templates (name, base_text, preamble_tex, header_tex, skills_open_tex, section_order, base_selection)
  values (btrim(p_name), v_src.base_text, v_src.preamble_tex, v_src.header_tex, v_src.skills_open_tex, v_src.section_order, v_src.base_selection)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_templates', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Bullet search ------------------------------------------------------------------------------
-- Keyword search over live bullets of live entries, like search_job_descriptions: at most 100
-- rows, grouped by entry kind and in bank order, plus how many match and how many live bullets
-- there are. The snippet is the whole bullet (they're short) with every hit between U+E000
-- and U+E001, plain characters the app splits on; nothing is ever HTML. Those two characters
-- are removed from the text first, so a bullet can't fake a highlight.
--
-- p_substring: a case-insensitive substring match instead of English full-text search, for
-- terms under three characters or with symbols ("C++", "Go"), which stemming would drop.
create function public.search_resume_bullets(p_q text, p_substring boolean default false)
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
  v_pat text;
begin
  select count(*) into v_total
  from public.resume_bullets b join public.resume_entries e on e.id = b.entry_id
  where b.deleted_at is null and e.deleted_at is null;
  if v_q = '' then
    return jsonb_build_object('total', v_total, 'matches', 0, 'results', '[]'::jsonb);
  end if;

  if p_substring then
    -- Every occurrence, case-insensitively, with regex characters in the term escaped.
    v_pat := '(' || regexp_replace(v_q, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || ')';
    select count(*)::int,
           coalesce(jsonb_agg(r order by r.rn) filter (where r.rn <= 100), '[]'::jsonb)
      into v_matches, v_results
    from (
      select b.id as bullet_id, b.entry_id, e.kind, e.title, e.org, b.format, b.tags,
             row_number() over (order by array_position(array['experience', 'project', 'education'], e.kind), e.created_at, e.id, b.created_at, b.id) as rn,
             regexp_replace(translate(b.body, v_s || v_e, ''), v_pat, v_s || '\1' || v_e, 'gi') as snippet
      from public.resume_bullets b
      join public.resume_entries e on e.id = b.entry_id
      where b.deleted_at is null and e.deleted_at is null
        and strpos(lower(translate(b.body, v_s || v_e, '')), lower(v_q)) > 0
    ) r;
  else
    v_tsq := websearch_to_tsquery('english', v_q);
    select count(*)::int,
           coalesce(jsonb_agg(r order by r.rn) filter (where r.rn <= 100), '[]'::jsonb)
      into v_matches, v_results
    from (
      select b.id as bullet_id, b.entry_id, e.kind, e.title, e.org, b.format, b.tags,
             row_number() over (order by array_position(array['experience', 'project', 'education'], e.kind), e.created_at, e.id, b.created_at, b.id) as rn,
             -- < and > ride through ts_headline as U+E002 and U+E003 (its parser drops tag-like text).
             translate(
               ts_headline('english', translate(b.body, '<>' || v_s || v_e, chr(57346) || chr(57347)), v_tsq,
                 format('StartSel="%s", StopSel="%s", HighlightAll=true', v_s, v_e)),
               chr(57346) || chr(57347), '<>') as snippet
      from public.resume_bullets b
      join public.resume_entries e on e.id = b.entry_id
      where b.deleted_at is null and e.deleted_at is null
        and to_tsvector('english', translate(b.body, '<>', '  ')) @@ v_tsq
    ) r;
  end if;

  select coalesce(jsonb_agg(x - 'rn' order by (x->>'rn')::int), '[]'::jsonb) into v_results
  from jsonb_array_elements(v_results) x;

  return jsonb_build_object('total', v_total, 'matches', v_matches, 'results', v_results);
end;
$$;

-- ---- One-time import ----------------------------------------------------------------------------
-- scripts/import-resume.mts parses the two .tex files, merges them (lib/resumeTex), checks
-- that each template regenerates its file, and calls this once. Everything happens in this
-- one call's transaction: any problem raises and nothing is kept.
--
-- p_payload:
--   { "entries": [{ "key", "kind", "title", "org", "tech", "dates_text", "url", "raw_tex", "tags": [],
--                   "bullets": [{ "key", "body", "format", "tags": [] }] }],
--     "skill_lines": [{ "key", "category", "body", "tags": [] }],
--     "templates": [{ "name", "preamble_tex", "header_tex", "skills_open_tex", "section_order": [], "base_text",
--                     "base_selection": { "entries": [{ "entry_key", "bullet_keys": [] }], "skill_line_keys": [] } }] }
-- Keys are the script's own (lib/resumeTex's entryKey and bullet keys) and only tie the
-- payload together; rows are matched as the app matches them:
--   - an entry by the resume_entries_key fields;
--   - a bullet under its entry by format and exact text;
--   - a skill line by exact category and list.
-- Text that matches a live row only after collapsing whitespace (or, for a category, case)
-- stops the import with a message: the bank allows one such row (resume_bullets_text,
-- resume_skill_lines_text), and reusing it could change what a template renders.
-- A match keeps its row: tags are added (never removed), and an entry's other fields are set
-- from the file. A template is found by name (any case) or added; preamble_tex or header_tex
-- null keeps what it has. skills_open_tex is set from the file ('' = the default opening; absent
-- or null keeps what it has). Every row added or changed gets an actions row (tool p_tool), so a
-- second run with the same files changes nothing and logs nothing.
-- Errors name positions and keys only, never text.
create function public.import_resume_bank(p_payload jsonb, p_tool text default 'import')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_ids jsonb := '{}';        -- payload key -> row id
  v_claimed jsonb := '{}';    -- row id -> payload key: two keys must never resolve to one row
  v_e jsonb;
  v_b jsonb;
  v_t jsonb;
  v_x jsonb;
  v_i int := 0;
  v_j int;
  v_title text; v_org text; v_tech text; v_dates text; v_url text; v_raw text;
  v_problem text;
  v_entry public.resume_entries;
  v_entry2 public.resume_entries;
  v_bullet public.resume_bullets;
  v_bullet2 public.resume_bullets;
  v_line public.resume_skill_lines;
  v_line2 public.resume_skill_lines;
  v_tpl public.resume_templates;
  v_tpl2 public.resume_templates;
  v_sel jsonb;
  v_sel_entries jsonb;
  v_bids jsonb;
  v_order text[];
  v_counts jsonb := jsonb_build_object('entries_added', 0, 'entries_updated', 0, 'bullets_added', 0, 'bullets_updated', 0,
                                       'skill_lines_added', 0, 'skill_lines_updated', 0, 'templates_added', 0, 'templates_updated', 0);
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or jsonb_typeof(p_payload->'entries') is distinct from 'array'
     or jsonb_typeof(p_payload->'skill_lines') is distinct from 'array'
     or jsonb_typeof(p_payload->'templates') is distinct from 'array' then
    raise exception 'import_resume_bank: the payload needs entries, skill_lines and templates arrays';
  end if;

  -- One import at a time, and none alongside a bank write.
  perform pg_advisory_xact_lock(hashtext('public.resume_import'));
  perform pg_advisory_xact_lock(hashtext('public.resume_skill_lines'));

  -- ---- entries and their bullets
  for v_e in select * from jsonb_array_elements(p_payload->'entries') loop
    v_i := v_i + 1;
    if jsonb_typeof(v_e) <> 'object' or jsonb_typeof(v_e->'key') is distinct from 'string'
       or jsonb_typeof(v_e->'bullets') is distinct from 'array' or (v_ids ? (v_e->>'key')) then
      raise exception 'import_resume_bank: entries[%] needs a unique key and a bullets array', v_i;
    end if;
    v_title := public.resume_field(v_e->>'title');
    v_org := public.resume_field(v_e->>'org');
    v_tech := public.resume_field(v_e->>'tech');
    v_dates := public.resume_dates(v_e->>'dates_text');
    v_url := public.resume_field(v_e->>'url');
    v_raw := nullif(v_e->>'raw_tex', '');
    v_problem := public.resume_entry_problem(v_e->>'kind', v_title, v_org, v_tech, v_dates, v_url, v_raw,
                                             array(select jsonb_array_elements_text(coalesce(v_e->'tags', '[]'))));
    if v_problem is not null then
      raise exception 'import_resume_bank: entries[%] (%): %', v_i, v_e->>'key', v_problem;
    end if;

    select * into v_entry from public.resume_entries
    where deleted_at is null and kind = v_e->>'kind' and lower(coalesce(org, '')) = lower(coalesce(v_org, ''))
      and lower(coalesce(title, '')) = lower(coalesce(v_title, '')) and coalesce(dates_text, '') = coalesce(v_dates, '')
    for update;
    if not found then
      insert into public.resume_entries (kind, title, org, tech, dates_text, url, raw_tex, tags)
      values (v_e->>'kind', v_title, v_org, v_tech, v_dates, v_url, v_raw,
              public.resume_norm_tags(array(select jsonb_array_elements_text(coalesce(v_e->'tags', '[]')))))
      returning * into v_entry;
      insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_entries', v_entry.id, null, to_jsonb(v_entry));
      v_counts := jsonb_set(v_counts, '{entries_added}', to_jsonb((v_counts->>'entries_added')::int + 1));
    else
      v_entry2 := v_entry;
      v_entry2.title := v_title; v_entry2.org := v_org; v_entry2.tech := v_tech; v_entry2.dates_text := v_dates;
      v_entry2.url := v_url; v_entry2.raw_tex := v_raw;
      v_entry2.tags := public.resume_norm_tags(v_entry.tags || array(select jsonb_array_elements_text(coalesce(v_e->'tags', '[]'))));
      if (v_entry2.title, v_entry2.org, v_entry2.tech, v_entry2.dates_text, v_entry2.url, v_entry2.raw_tex, v_entry2.tags)
         is distinct from (v_entry.title, v_entry.org, v_entry.tech, v_entry.dates_text, v_entry.url, v_entry.raw_tex, v_entry.tags) then
        update public.resume_entries
        set title = v_entry2.title, org = v_entry2.org, tech = v_entry2.tech, dates_text = v_entry2.dates_text,
            url = v_entry2.url, raw_tex = v_entry2.raw_tex, tags = v_entry2.tags, updated_at = now()
        where id = v_entry.id
        returning * into v_entry2;
        insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_entries', v_entry.id, to_jsonb(v_entry), to_jsonb(v_entry2));
        v_counts := jsonb_set(v_counts, '{entries_updated}', to_jsonb((v_counts->>'entries_updated')::int + 1));
      end if;
    end if;
    -- Two payload items that the bank matches to one row (case folding that differs between
    -- JavaScript and Postgres, say) would make one template render the other's text: stop.
    if v_claimed ? v_entry.id::text then
      raise exception 'import_resume_bank: % and % match the same bank row; make them identical in the source files, then import again',
        v_claimed->>(v_entry.id::text), v_e->>'key';
    end if;
    v_claimed := v_claimed || jsonb_build_object(v_entry.id::text, v_e->>'key');
    v_ids := v_ids || jsonb_build_object(v_e->>'key', v_entry.id);

    v_j := 0;
    for v_b in select * from jsonb_array_elements(v_e->'bullets') loop
      v_j := v_j + 1;
      if jsonb_typeof(v_b) <> 'object' or jsonb_typeof(v_b->'key') is distinct from 'string' or (v_ids ? (v_b->>'key'))
         or jsonb_typeof(v_b->'body') is distinct from 'string' or btrim(v_b->>'body') = '' or length(v_b->>'body') > 5000
         or coalesce(v_b->>'format', '') not in ('plain', 'latex')
         or not public.resume_tags_ok(array(select jsonb_array_elements_text(coalesce(v_b->'tags', '[]')))) then
        raise exception 'import_resume_bank: entries[%].bullets[%] needs a unique key, a body of at most 5,000 characters, a format and known tags', v_i, v_j;
      end if;
      select * into v_bullet from public.resume_bullets
      where entry_id = v_entry.id and deleted_at is null and format = v_b->>'format'
        and public.resume_norm_text(body) = public.resume_norm_text(v_b->>'body')
      order by created_at
      limit 1
      for update;
      -- Reused only when the text is exactly the same. Text that matches only once whitespace
      -- is collapsed may still render differently (a moved % comment, a paragraph break), so
      -- the import stops rather than point a template at the other version.
      if found and v_bullet.body <> v_b->>'body' then
        raise exception 'import_resume_bank: entries[%].bullets[%] (%) differs only in spacing from a bullet already under that entry; make the two identical, or remove the bank one, then import again',
          v_i, v_j, v_b->>'key';
      end if;
      if not found then
        insert into public.resume_bullets (entry_id, body, format, tags, source)
        values (v_entry.id, v_b->>'body', v_b->>'format',
                public.resume_norm_tags(array(select jsonb_array_elements_text(coalesce(v_b->'tags', '[]')))), 'import')
        returning * into v_bullet;
        insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_bullets', v_bullet.id, null, to_jsonb(v_bullet));
        v_counts := jsonb_set(v_counts, '{bullets_added}', to_jsonb((v_counts->>'bullets_added')::int + 1));
      else
        v_bullet2 := v_bullet;
        v_bullet2.tags := public.resume_norm_tags(v_bullet.tags || array(select jsonb_array_elements_text(coalesce(v_b->'tags', '[]'))));
        if v_bullet2.tags is distinct from v_bullet.tags then
          update public.resume_bullets set tags = v_bullet2.tags, updated_at = now() where id = v_bullet.id returning * into v_bullet2;
          insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_bullets', v_bullet.id, to_jsonb(v_bullet), to_jsonb(v_bullet2));
          v_counts := jsonb_set(v_counts, '{bullets_updated}', to_jsonb((v_counts->>'bullets_updated')::int + 1));
        end if;
      end if;
      -- Two payload items that the bank matches to one row (case folding that differs between
      -- JavaScript and Postgres, say) would make one template render the other's text: stop.
      if v_claimed ? v_bullet.id::text then
        raise exception 'import_resume_bank: % and % match the same bank row; make them identical in the source files, then import again',
          v_claimed->>(v_bullet.id::text), v_b->>'key';
      end if;
      v_claimed := v_claimed || jsonb_build_object(v_bullet.id::text, v_b->>'key');
      v_ids := v_ids || jsonb_build_object(v_b->>'key', v_bullet.id);
    end loop;
  end loop;

  -- ---- skill lines
  v_i := 0;
  for v_x in select * from jsonb_array_elements(p_payload->'skill_lines') loop
    v_i := v_i + 1;
    if jsonb_typeof(v_x) <> 'object' or jsonb_typeof(v_x->'key') is distinct from 'string' or (v_ids ? (v_x->>'key'))
       or public.resume_field(v_x->>'category') is null or length(btrim(v_x->>'category')) > 100
       or jsonb_typeof(v_x->'body') is distinct from 'string' or length(v_x->>'body') > 2000
       or not public.resume_tags_ok(array(select jsonb_array_elements_text(coalesce(v_x->'tags', '[]')))) then
      raise exception 'import_resume_bank: skill_lines[%] needs a unique key, a category, a list and known tags', v_i;
    end if;
    select * into v_line from public.resume_skill_lines
    where deleted_at is null and lower(category) = lower(btrim(v_x->>'category'))
      and public.resume_norm_text(body) = public.resume_norm_text(v_x->>'body')
    order by created_at
    limit 1
    for update;
    if found and (v_line.body <> v_x->>'body' or v_line.category <> btrim(v_x->>'category')) then
      raise exception 'import_resume_bank: skill_lines[%] (%) differs only in spacing or case from a skill line already in the bank; make the two identical, or remove the bank one, then import again',
        v_i, v_x->>'key';
    end if;
    if not found then
      insert into public.resume_skill_lines (category, body, tags)
      values (btrim(v_x->>'category'), v_x->>'body', public.resume_norm_tags(array(select jsonb_array_elements_text(coalesce(v_x->'tags', '[]')))))
      returning * into v_line;
      insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_skill_lines', v_line.id, null, to_jsonb(v_line));
      v_counts := jsonb_set(v_counts, '{skill_lines_added}', to_jsonb((v_counts->>'skill_lines_added')::int + 1));
    else
      v_line2 := v_line;
      v_line2.tags := public.resume_norm_tags(v_line.tags || array(select jsonb_array_elements_text(coalesce(v_x->'tags', '[]'))));
      if v_line2.tags is distinct from v_line.tags then
        update public.resume_skill_lines set tags = v_line2.tags, updated_at = now() where id = v_line.id returning * into v_line2;
        insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_skill_lines', v_line.id, to_jsonb(v_line), to_jsonb(v_line2));
        v_counts := jsonb_set(v_counts, '{skill_lines_updated}', to_jsonb((v_counts->>'skill_lines_updated')::int + 1));
      end if;
    end if;
    -- Two payload items that the bank matches to one row (case folding that differs between
    -- JavaScript and Postgres, say) would make one template render the other's text: stop.
    if v_claimed ? v_line.id::text then
      raise exception 'import_resume_bank: % and % match the same bank row; make them identical in the source files, then import again',
        v_claimed->>(v_line.id::text), v_x->>'key';
    end if;
    v_claimed := v_claimed || jsonb_build_object(v_line.id::text, v_x->>'key');
    v_ids := v_ids || jsonb_build_object(v_x->>'key', v_line.id);
  end loop;

  -- ---- templates
  v_i := 0;
  for v_t in select * from jsonb_array_elements(p_payload->'templates') loop
    v_i := v_i + 1;
    if jsonb_typeof(v_t) <> 'object' or jsonb_typeof(v_t->'name') is distinct from 'string'
       or jsonb_typeof(v_t->'section_order') is distinct from 'array'
       or jsonb_typeof(v_t->'base_selection') is distinct from 'object'
       or jsonb_typeof(v_t->'base_selection'->'entries') is distinct from 'array'
       or jsonb_typeof(v_t->'base_selection'->'skill_line_keys') is distinct from 'array' then
      raise exception 'import_resume_bank: templates[%] needs a name, a section_order and a base_selection', v_i;
    end if;

    -- Keys to ids. A bullet key must belong to its entry.
    v_sel_entries := '[]';
    for v_x in select * from jsonb_array_elements(v_t->'base_selection'->'entries') loop
      if not (v_ids ? coalesce(v_x->>'entry_key', '')) or jsonb_typeof(v_x->'bullet_keys') is distinct from 'array' then
        raise exception 'import_resume_bank: templates[%] names an entry the payload does not have', v_i;
      end if;
      select coalesce(jsonb_agg(v_ids->(k #>> '{}') order by n), '[]') into v_bids
      from jsonb_array_elements(v_x->'bullet_keys') with ordinality as t(k, n);
      if exists (select 1 from jsonb_array_elements(v_bids) z where z = 'null'::jsonb)
         or exists (select 1 from jsonb_array_elements(v_bids) z
                    where not exists (select 1 from public.resume_bullets rb
                                      where rb.id = (z #>> '{}')::uuid and rb.entry_id = (v_ids->>(v_x->>'entry_key'))::uuid)) then
        raise exception 'import_resume_bank: templates[%] names a bullet that is not under its entry', v_i;
      end if;
      v_sel_entries := v_sel_entries || jsonb_build_array(jsonb_build_object('entry_id', v_ids->(v_x->>'entry_key'), 'bullet_ids', v_bids));
    end loop;
    select coalesce(jsonb_agg(v_ids->(k #>> '{}') order by n), '[]') into v_bids
    from jsonb_array_elements(v_t->'base_selection'->'skill_line_keys') with ordinality as t(k, n);
    if exists (select 1 from jsonb_array_elements(v_bids) z where z = 'null'::jsonb) then
      raise exception 'import_resume_bank: templates[%] names a skill line the payload does not have', v_i;
    end if;
    v_sel := jsonb_build_object('entries', v_sel_entries, 'skill_lines', v_bids);
    v_order := array(select jsonb_array_elements_text(v_t->'section_order'));

    v_problem := public.resume_template_problem(v_t->>'name', v_t->>'preamble_tex', v_t->>'header_tex', v_order, v_sel, v_t->>'base_text',
      v_t->>'skills_open_tex');
    if v_problem is not null then
      raise exception 'import_resume_bank: templates[%]: %', v_i, v_problem;
    end if;

    select * into v_tpl from public.resume_templates where deleted_at is null and lower(name) = lower(btrim(v_t->>'name')) for update;
    if not found then
      insert into public.resume_templates (name, preamble_tex, header_tex, skills_open_tex, section_order, base_selection, base_text)
      values (btrim(v_t->>'name'), coalesce(v_t->>'preamble_tex', ''), coalesce(v_t->>'header_tex', ''), coalesce(v_t->>'skills_open_tex', ''),
              v_order, v_sel, nullif(v_t->>'base_text', ''))
      returning * into v_tpl2;
      insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_templates', v_tpl2.id, null, to_jsonb(v_tpl2));
      v_counts := jsonb_set(v_counts, '{templates_added}', to_jsonb((v_counts->>'templates_added')::int + 1));
    elsif (v_tpl.preamble_tex, v_tpl.header_tex, v_tpl.skills_open_tex, v_tpl.section_order, v_tpl.base_selection, v_tpl.base_text)
          is distinct from (coalesce(v_t->>'preamble_tex', v_tpl.preamble_tex), coalesce(v_t->>'header_tex', v_tpl.header_tex),
                            coalesce(v_t->>'skills_open_tex', v_tpl.skills_open_tex),
                            v_order, v_sel, nullif(v_t->>'base_text', '')) then
      update public.resume_templates
      set preamble_tex = coalesce(v_t->>'preamble_tex', preamble_tex), header_tex = coalesce(v_t->>'header_tex', header_tex),
          skills_open_tex = coalesce(v_t->>'skills_open_tex', skills_open_tex),
          section_order = v_order, base_selection = v_sel, base_text = nullif(v_t->>'base_text', ''), updated_at = now()
      where id = v_tpl.id
      returning * into v_tpl2;
      insert into public.actions (tool, table_name, row_id, before, after) values (p_tool, 'resume_templates', v_tpl.id, to_jsonb(v_tpl), to_jsonb(v_tpl2));
      v_counts := jsonb_set(v_counts, '{templates_updated}', to_jsonb((v_counts->>'templates_updated')::int + 1));
    end if;
  end loop;

  return jsonb_build_object('status', 'saved', 'counts', v_counts);
end;
$$;

-- ---- Execute rights ---------------------------------------------------------------------------------
revoke execute on function
  public.resume_norm_text(text),
  public.resume_norm_tags(text[]),
  public.resume_tags_ok(text[]),
  public.resume_field(text),
  public.resume_selection_problem(jsonb),
  public.resume_entry_problem(text, text, text, text, text, text, text, text[]),
  public.resume_template_problem(text, text, text, text[], jsonb, text, text),
  public.add_resume_entry(text, text, text, text, text, text, text, text[], text),
  public.update_resume_entry(uuid, text, text, text, text, text, text, text[], text),
  public.delete_resume_entry(uuid, text),
  public.save_bullet_to_bank(uuid, text, text, text[], text, text),
  public.update_resume_bullet(uuid, text, text, text[], text),
  public.delete_resume_bullet(uuid, text),
  public.add_skill_line(text, text, text[], text),
  public.update_skill_line(uuid, text, text, text[], text),
  public.delete_skill_line(uuid, text),
  public.update_resume_template(uuid, text, text, text, text[], jsonb, text, text, text),
  public.add_resume_template(uuid, text, text),
  public.search_resume_bullets(text, boolean),
  public.import_resume_bank(jsonb, text)
from public, anon;

grant execute on function
  public.resume_norm_text(text),
  public.resume_norm_tags(text[]),
  public.resume_tags_ok(text[]),
  public.resume_field(text),
  public.resume_selection_problem(jsonb),
  public.resume_entry_problem(text, text, text, text, text, text, text, text[]),
  public.resume_template_problem(text, text, text, text[], jsonb, text, text),
  public.add_resume_entry(text, text, text, text, text, text, text, text[], text),
  public.update_resume_entry(uuid, text, text, text, text, text, text, text[], text),
  public.delete_resume_entry(uuid, text),
  public.save_bullet_to_bank(uuid, text, text, text[], text, text),
  public.update_resume_bullet(uuid, text, text, text[], text),
  public.delete_resume_bullet(uuid, text),
  public.add_skill_line(text, text, text[], text),
  public.update_skill_line(uuid, text, text, text[], text),
  public.delete_skill_line(uuid, text),
  public.update_resume_template(uuid, text, text, text, text[], jsonb, text, text, text),
  public.add_resume_template(uuid, text, text),
  public.search_resume_bullets(text, boolean),
  public.import_resume_bank(jsonb, text)
to authenticated;

-- The import script signs in with the service key (as scripts/import-letters.mts does).
grant execute on function
  public.import_resume_bank(jsonb, text),
  public.resume_norm_text(text),
  public.resume_norm_tags(text[]),
  public.resume_tags_ok(text[]),
  public.resume_field(text),
  public.resume_selection_problem(jsonb),
  public.resume_entry_problem(text, text, text, text, text, text, text, text[]),
  public.resume_template_problem(text, text, text, text[], jsonb, text, text)
to service_role;

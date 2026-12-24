-- Recruiting 9D-02: user-named bases and sections. A base is a resume_templates row the user
-- names; a bank item's tags say which bases it's meant for, by each base's key. Bank entries
-- gain two section kinds: certification, and a user-titled custom section.
--
-- Expand only. No existing row is updated (bank rows, templates or actions): the owner's swe and
-- aiml tags and their SWE and AI/ML templates keep meaning what they mean now, because a
-- template's key falls back to today's rule (templateTag in lib/resumeBuilder.ts) when it has no
-- tag_key. Prod's current code keeps working on this schema: every CHECK only loosens, the new
-- column is nullable and only new code writes it, and redefined functions keep their signatures.
--
-- Risk categories (CLAUDE.md): 6, loosening only (tags and kind CHECKs widened); a new nullable
-- column; resume-only functions redefined. Nothing shared, no RLS, cron, provisioning or owner gate.
--
-- Custom sections are kind 'custom:<Section title>' rather than a new column: Undo compares the
-- live row with the logged one as a whole, so a new resume_entries column would turn every Undo of
-- an entry action logged before this migration into a conflict. resume_templates.tag_key does pay
-- that cost for template actions logged before it (see docs/recruiting/resume-bases-contract.md).
--
-- Privacy: as the earlier resume migrations. Errors name ids and limits only, never text.

-- ---- Tags: any short key -----------------------------------------------------------------------
-- A key as stored: lowercase letters, digits, '-' and '_', starting with a letter or digit, at
-- most 64 characters. 'swe', 'aiml' and a template id all qualify. Raw: no normalizing, so the
-- CHECKs below hold stored values to it exactly.
create function public.resume_tag_keys_ok(p text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(coalesce(p, '{}')) <= 50
     and not exists (select 1 from unnest(coalesce(p, '{}'::text[])) t where t is null or t !~ '^[a-z0-9][a-z0-9_-]{0,63}$')
$$;

-- True when every tag, once normalized as it will be stored (resume_norm_tags), is a key.
create or replace function public.resume_tags_ok(p text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.resume_tag_keys_ok(public.resume_norm_tags(p))
$$;

alter table public.resume_entries drop constraint resume_entries_tags_check;
alter table public.resume_entries add constraint resume_entries_tags_check check (public.resume_tag_keys_ok(tags));
alter table public.resume_bullets drop constraint resume_bullets_tags_check;
alter table public.resume_bullets add constraint resume_bullets_tags_check check (public.resume_tag_keys_ok(tags));
alter table public.resume_skill_lines drop constraint resume_skill_lines_tags_check;
alter table public.resume_skill_lines add constraint resume_skill_lines_tags_check check (public.resume_tag_keys_ok(tags));

-- ---- Entry kinds -------------------------------------------------------------------------------
-- A custom section's kind as stored: 'custom:' then the title with whitespace collapsed and
-- trimmed. Any other kind is returned as given.
create function public.resume_kind(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p like 'custom:%' then 'custom:' || btrim(regexp_replace(substr(p, 8), '\s+', ' ', 'g')) else p end
$$;

-- The kinds: experience, project, education, certification, and custom:<title> (1 to 100
-- characters, stored as resume_kind() leaves it). lib/resumeSections mirrors this.
create function public.resume_kind_ok(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p in ('experience', 'project', 'education', 'certification')
                  or (p like 'custom:%' and length(p) between 8 and 107 and p = public.resume_kind(p)), false)
$$;

alter table public.resume_entries drop constraint resume_entries_kind_check;
alter table public.resume_entries add constraint resume_entries_kind_check check (public.resume_kind_ok(kind));

-- What's wrong with an entry's fields, or null. The same signature as 20261126120000's, so
-- update_resume_entry and import_resume_bank (which call it) take the new kinds and tags as they are.
create or replace function public.resume_entry_problem(p_kind text, p_title text, p_org text, p_tech text, p_dates text, p_url text, p_raw text, p_tags text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_kind is null or not public.resume_kind_ok(p_kind) then
      case when p_kind like 'custom:%' then 'A section title needs 1 to 100 characters.'
           else 'Kind must be experience, project, education, certification or a custom section.' end
    when greatest(length(coalesce(p_title, '')), length(coalesce(p_org, '')), length(coalesce(p_tech, '')), length(coalesce(p_dates, ''))) > 500
      then 'A field is over 500 characters.'
    when length(coalesce(p_url, '')) > 2000 then 'The link is over 2,000 characters.'
    when length(coalesce(p_raw, '')) > 50000 then 'The block is over 50,000 characters.'
    when p_kind = 'experience' and p_title is null and p_org is null then 'An experience needs a role or a company.'
    when p_kind = 'project' and p_title is null then 'A project needs a name.'
    when p_kind = 'education' and btrim(coalesce(p_raw, '')) = '' then 'Education needs its LaTeX block.'
    when p_kind = 'certification' and p_title is null then 'A certification needs a name.'
    when p_kind like 'custom:%' and p_title is null and p_org is null then 'An entry needs a title or a subtitle.'
    when not public.resume_tags_ok(p_tags) then 'Each tag must be a short key: letters, digits, - or _.'
    else null
  end
$$;

-- 20261126120000's, with the kind stored as resume_kind() leaves it (a custom title's spacing
-- tidied), so 'custom: Publications ' and 'custom:Publications' are one section.
create or replace function public.add_resume_entry(
  p_kind text, p_title text, p_org text, p_tech text, p_dates_text text, p_url text, p_raw_tex text,
  p_tags text[] default '{}', p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_kind text := public.resume_kind(p_kind);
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
  v_problem := public.resume_entry_problem(v_kind, v_title, v_org, v_tech, v_dates, v_url, v_raw, p_tags);
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;

  select * into v_row from public.resume_entries
  where deleted_at is null and kind = v_kind and lower(coalesce(org, '')) = lower(coalesce(v_org, ''))
    and lower(coalesce(title, '')) = lower(coalesce(v_title, '')) and coalesce(dates_text, '') = coalesce(v_dates, '');
  if found then
    return jsonb_build_object('status', 'exists', 'row', to_jsonb(v_row), 'action_id', null);
  end if;

  insert into public.resume_entries (kind, title, org, tech, dates_text, url, raw_tex, tags)
  values (v_kind, v_title, v_org, v_tech, v_dates, v_url, v_raw, public.resume_norm_tags(p_tags))
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_entries', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Bases: a key per template -------------------------------------------------------------------
-- tag_key: the key bank items carry to say they're meant for this base. Set to the row's id when a
-- template is added from now on, and frozen from the legacy rule when an older one is renamed.
-- Null on every row made before this migration, which then use resume_template_key()'s fallback.
alter table public.resume_templates
  add column tag_key text check (tag_key is null or tag_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$');

-- A template's key: its tag_key; else, for a template from before tag_key, the rule the builder
-- has always used (the name's letters, lowercased: swe → swe; aiml, ai or ml → aiml); else its id.
-- lib/resumeBases.ts baseKey() is the same rule.
create function public.resume_template_key(t public.resume_templates)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    t.tag_key,
    case regexp_replace(lower(t.name), '[^a-z]', '', 'g') when 'swe' then 'swe' when 'aiml' then 'aiml' when 'ai' then 'aiml' when 'ml' then 'aiml' end,
    t.id::text)
$$;

-- 20261130100000's, plus: a rename of a template with no tag_key first freezes the key it has
-- now (resume_template_key under its old name) into tag_key, in the same logged update, so the
-- bank items tagged for it stay tagged for it under the new name.
create or replace function public.update_resume_template(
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
  if v_row.name is distinct from v_before.name then
    v_row.tag_key := public.resume_template_key(v_before);
  end if;

  update public.resume_templates
  set name = v_row.name, preamble_tex = v_row.preamble_tex, header_tex = v_row.header_tex, skills_open_tex = v_row.skills_open_tex,
      section_order = v_row.section_order,
      base_selection = v_row.base_selection, base_text = v_row.base_text, tag_key = v_row.tag_key, updated_at = now()
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_templates', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- "Add template" (a base): with a source, a copy of that live template under a new name, as
-- 20261130100000's (preamble, header, skills opening, section order, base selection and base
-- text; the copy points at the same bank rows). With no source (p_source_id null), a blank one:
-- the column defaults (no preamble, sections education, experience, projects, skills, an empty
-- base). Either way it gets its own key (tag_key = its id): bank items tagged for the source
-- aren't tagged for the copy, and a new base named "ML" never shares the AI/ML base's tags.
create or replace function public.add_resume_template(p_source_id uuid, p_name text, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_src public.resume_templates;
  v_id uuid := gen_random_uuid();
  v_row public.resume_templates;
  v_problem text;
  v_action uuid;
begin
  v_problem := public.resume_template_problem(coalesce(p_name, ''), null, null, null, null, null);
  if v_problem is not null then
    return jsonb_build_object('status', 'invalid', 'detail', v_problem);
  end if;
  if p_source_id is not null then
    select * into v_src from public.resume_templates where id = p_source_id and deleted_at is null;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;
  if exists (select 1 from public.resume_templates where deleted_at is null and lower(name) = lower(btrim(p_name))) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Another template has that name.');
  end if;

  if p_source_id is null then
    insert into public.resume_templates (id, name, tag_key)
    values (v_id, btrim(p_name), v_id::text)
    returning * into v_row;
  else
    insert into public.resume_templates (id, name, tag_key, base_text, preamble_tex, header_tex, skills_open_tex, section_order, base_selection)
    values (v_id, btrim(p_name), v_id::text, v_src.base_text, v_src.preamble_tex, v_src.header_tex, v_src.skills_open_tex,
            v_src.section_order, v_src.base_selection)
    returning * into v_row;
  end if;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_templates', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- Removing a base: a soft delete, logged, so Undo brings it back. Bank tags naming its key stay
-- as they are (the bank screen hides the toggle of a removed base), and its saved snapshots keep
-- their template_id. Its name is free for a new base; Undo then fails on the name instead of
-- restoring a second one.
create function public.remove_resume_template(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_templates;
  v_row public.resume_templates;
  v_action uuid;
begin
  select * into v_before from public.resume_templates where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  update public.resume_templates set deleted_at = now() where id = p_id returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_templates', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

-- ---- Execute rights ------------------------------------------------------------------------------
-- As the resume bank's: authenticated, plus service_role for what the import script calls (it
-- reaches resume_tags_ok and resume_entry_problem, and the CHECKs run resume_tag_keys_ok and
-- resume_kind_ok). create or replace keeps the redefined functions' grants.
revoke execute on function
  public.resume_tag_keys_ok(text[]),
  public.resume_kind(text),
  public.resume_kind_ok(text),
  public.resume_template_key(public.resume_templates),
  public.remove_resume_template(uuid, text)
from public, anon;

grant execute on function
  public.resume_tag_keys_ok(text[]),
  public.resume_kind(text),
  public.resume_kind_ok(text),
  public.resume_template_key(public.resume_templates),
  public.remove_resume_template(uuid, text)
to authenticated;

grant execute on function
  public.resume_tag_keys_ok(text[]),
  public.resume_kind(text),
  public.resume_kind_ok(text)
to service_role;

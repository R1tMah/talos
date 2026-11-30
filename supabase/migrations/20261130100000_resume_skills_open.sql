-- Resume Studio: a template's own skills wrapper.
-- The one-time import regenerates each .tex from its parse and requires a match. A resume whose
-- skills block opens with, say, \begin{itemize}[leftmargin=0in, label={}] failed, because the
-- generator always wrote Jake's default opening. Templates now keep the skills block's opening
-- lines (`\begin{itemize}[...]` then `\small{\item{`) as the .tex wrote them; '' means
-- lib/resumeTex's default (SKILLS_OPEN). The closing (`}}` / `\end{itemize}`) never varies.
-- Privacy: like preamble_tex and header_tex, the column is the owner's own text; errors raised
-- here name ids, keys and positions only, never the text.

alter table public.resume_templates
  add column skills_open_tex text not null default '';

-- Undo compares the live row with the action's logged row as a whole. Template actions logged
-- before this column existed lack the key, so without this they would all come back as
-- 'conflict'. The key gets the value the column holds for those rows: the default.
update public.actions
set before = case when before is not null and not before ? 'skills_open_tex'
                  then before || jsonb_build_object('skills_open_tex', '') else before end,
    after = case when after is not null and not after ? 'skills_open_tex'
                 then after || jsonb_build_object('skills_open_tex', '') else after end
where table_name = 'resume_templates'
  and ((before is not null and not before ? 'skills_open_tex') or (after is not null and not after ? 'skills_open_tex'));

-- ---- Templates ----------------------------------------------------------------------------------
-- Two functions gain an argument. `create or replace` can't change an argument list, and keeping
-- the old ones would make calls ambiguous, so the signatures 20261126120000 created are dropped
-- first. Nothing outside that migration calls them, and plpgsql resolves calls at run time.
drop function public.resume_template_problem(text, text, text, text[], jsonb, text);
drop function public.update_resume_template(uuid, text, text, text, text[], jsonb, text, text);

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
create or replace function public.add_resume_template(p_source_id uuid, p_name text, p_tool text default 'manual')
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
create or replace function public.import_resume_bank(p_payload jsonb, p_tool text default 'import')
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
-- As 20261126120000 sets them. The two new signatures need them; add_resume_template and
-- import_resume_bank keep theirs through `create or replace`, and are restated for clarity.
revoke execute on function
  public.resume_template_problem(text, text, text, text[], jsonb, text, text),
  public.update_resume_template(uuid, text, text, text, text[], jsonb, text, text, text),
  public.add_resume_template(uuid, text, text),
  public.import_resume_bank(jsonb, text)
from public, anon;

grant execute on function
  public.resume_template_problem(text, text, text, text[], jsonb, text, text),
  public.update_resume_template(uuid, text, text, text, text[], jsonb, text, text, text),
  public.add_resume_template(uuid, text, text),
  public.import_resume_bank(jsonb, text)
to authenticated;

-- The import script signs in with the service key.
grant execute on function
  public.import_resume_bank(jsonb, text),
  public.resume_template_problem(text, text, text, text[], jsonb, text, text)
to service_role;

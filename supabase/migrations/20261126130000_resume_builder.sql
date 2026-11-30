-- Resume Studio, slice 3: the builder's Copy LaTeX saves a snapshot of what was sent.
--
-- A snapshot is an application_resumes row with tex (the exact LaTeX copied), tex_hash (its
-- SHA-256), selection (the frozen copy: every entry's fields, the exact bullet text and format,
-- and the skill lines, so changing the bank later never changes it) and template_id. The
-- builder runs on applications and on "to apply" items, so a snapshot belongs to exactly one
-- of the two, like a PDF row (slice 1's one_parent check).
--
-- Copying the same LaTeX again saves nothing: one live row per parent and hash. Applying a
-- to-apply item moves its rows onto the new application (close_apply_reminders), and that
-- move keeps the same rule (below).
--
-- Privacy: tex and selection hold the owner's bullets and contact header. Nothing here logs
-- them or puts them in an error; failures name ids only.

-- ---- One live snapshot per to-apply item and hash ------------------------------------------
-- Slice 1 has the same index on (application_id, tex_hash); a reminder row's application_id is
-- null, so it needs its own.
create unique index application_resumes_dedupe_reminder on public.application_resumes (reminder_id, tex_hash)
  where deleted_at is null and tex_hash is not null and reminder_id is not null;

-- ---- save_resume_snapshot -----------------------------------------------------------------
-- Exactly one of p_application_id and p_reminder_id. p_tex_hash must be the lowercase hex
-- SHA-256 of p_tex as UTF-8 (lib/resumeTex texHash), checked here, so the dedupe can trust it.
-- A live row with the same hash already listed for that parent: status 'exists' with that row
-- and no new actions row. Otherwise a new row and an actions row (Undo soft-deletes it).
-- The returned row leaves out tex and selection (the caller has them).
create function public.save_resume_snapshot(
  p_application_id uuid, p_reminder_id uuid, p_template_id uuid, p_selection jsonb, p_tex text, p_tex_hash text,
  p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_applied boolean;
  v_row public.application_resumes;
  v_action uuid;
begin
  if (p_application_id is null) = (p_reminder_id is null) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Save it to an application or a to-apply item.');
  end if;
  if p_tex is null or btrim(p_tex) = '' then
    return jsonb_build_object('status', 'invalid', 'detail', 'The LaTeX is empty.');
  end if;
  if length(p_tex) > 1000000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The LaTeX is over 1,000,000 characters.');
  end if;
  if p_selection is null or jsonb_typeof(p_selection) <> 'object'
     or jsonb_typeof(p_selection->'entries') is distinct from 'array'
     or jsonb_typeof(p_selection->'skillLines') is distinct from 'array' then
    return jsonb_build_object('status', 'invalid', 'detail', 'The selection needs entries and skillLines arrays.');
  end if;
  if length(p_selection::text) > 2000000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The selection is too large.');
  end if;
  if p_tex_hash is null or p_tex_hash !~ '^[0-9a-f]{64}$'
     or p_tex_hash <> encode(pg_catalog.sha256(convert_to(p_tex, 'UTF8')), 'hex') then
    return jsonb_build_object('status', 'invalid', 'detail', 'The hash does not match the LaTeX.');
  end if;

  if p_application_id is not null then
    perform 1 from public.applications a where a.id = p_application_id and a.deleted_at is null for share;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  else
    -- Lock the item first, so a Mark applied running now (its move updates this row) either
    -- finishes before the check below or waits for this save to commit. The check is its own
    -- statement, so it sees an application committed while this one waited.
    perform 1 from public.application_reminders r where r.id = p_reminder_id and r.deleted_at is null for share;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
    select exists (select 1 from public.application_reminders r
                   join public.applications a on a.id = r.application_id and a.deleted_at is null
                   where r.id = p_reminder_id) into v_applied;
    -- Applied: its files moved to the application; save it there.
    if v_applied then
      return jsonb_build_object('status', 'invalid', 'detail', 'Already applied: tailor it on the application.');
    end if;
  end if;

  if p_template_id is not null and not exists (select 1 from public.resume_templates t where t.id = p_template_id) then
    return jsonb_build_object('status', 'not_found');
  end if;

  -- One save per parent at a time, so two copies at once can't race past the check below.
  perform pg_advisory_xact_lock(hashtext('public.application_resumes.snapshot:' || coalesce(p_application_id, p_reminder_id)::text));

  -- "Already saved" means already in this page's Resume row: the same rows list_resume_files
  -- shows (its own, plus those reached through the reminder's link after applying and Undo),
  -- so the page never lists the same LaTeX twice.
  select * into v_row from public.list_resume_files(p_application_id, p_reminder_id) f
  where f.tex_hash = p_tex_hash
  order by f.created_at, f.id
  limit 1;
  if found then
    return jsonb_build_object('status', 'exists', 'row', to_jsonb(v_row) - 'tex' - 'selection', 'action_id', null);
  end if;

  insert into public.application_resumes (application_id, reminder_id, template_id, selection, tex, tex_hash)
  values (p_application_id, p_reminder_id, p_template_id, p_selection, p_tex, p_tex_hash)
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'application_resumes', v_row.id, null, to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row) - 'tex' - 'selection', 'action_id', v_action);
end;
$$;

-- ---- Applying keeps one live snapshot per hash ----------------------------------------------
-- Slice 1's move (20261126100000), with two changes. It locks the reminders before reading
-- their files (see below). And the rows it moves come from the reminders the new application
-- closes and from the deleted applications those were linked to
-- (applying, Undo, then applying again), so two live snapshots with the same hash can meet on
-- the new application. The first one moved (oldest) stays live; a later live one with the same
-- hash moves and is removed in the same step (deleted_at set), so the application's dedupe
-- index holds and nothing is lost: it's logged like every move (tool 'apply', before and
-- after), and Undo of that action puts it back, live, where it was.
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

  -- Lock the reminders before reading their files: a snapshot being saved to one of them right
  -- now (save_resume_snapshot holds a share lock on it) commits first, and the select below, a
  -- later statement, then sees and moves it too.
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

  update public.application_reminders r
  set application_id = new.id
  where r.id = any (v_ids);

  return new;
end;
$$;

-- ---- Execute rights ---------------------------------------------------------------------------
revoke execute on function public.save_resume_snapshot(uuid, uuid, uuid, jsonb, text, text, text) from public, anon;
grant execute on function public.save_resume_snapshot(uuid, uuid, uuid, jsonb, text, text, text) to authenticated;

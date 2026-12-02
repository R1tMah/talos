-- The "Send this job to TALOS" Chrome extension: its token, the posting's link, and the
-- reminder date the owner can pick in the popup.
--
-- Conventions as elsewhere: write functions are security invoker (owner-only RLS applies
-- when the owner calls them; the server calls them with the service key only after its
-- token check, as the MCP connector does), each write records an actions row so Undo works,
-- deletes are soft, there is no DELETE grant, and anon gets nothing.
--
-- Privacy: job descriptions are never returned by these functions and never named in an
-- error. Errors name ids and codes only.

-- ---- Extension tokens ---------------------------------------------------------------------
-- The owner creates a token at Settings > Extension. It is shown once; only its SHA-256 (hex)
-- is kept. It is accepted only by /api/extension/* (lib/extension/token.ts). Revoking sets
-- revoked_at; a token is never deleted.
create table public.extension_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

alter table public.extension_tokens enable row level security;
create policy owner_all on public.extension_tokens for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- New tables get everything by default; take it all back, then grant only what's meant.
-- The owner's browser never reads a hash: no select on token_hash.
revoke all on public.extension_tokens from anon, authenticated;
grant select (id, created_at, last_used_at, revoked_at) on public.extension_tokens to authenticated;
grant insert (token_hash) on public.extension_tokens to authenticated;
grant update (revoked_at) on public.extension_tokens to authenticated;
-- The server's token check: read live hashes, stamp last_used_at.
revoke all on public.extension_tokens from service_role;
grant select (id, token_hash, revoked_at) on public.extension_tokens to service_role;
grant update (last_used_at) on public.extension_tokens to service_role;

-- A new token: 64 hex characters from two random UUIDs (244 random bits), with a prefix so
-- it's recognisable. Returned once; the actions row records the token's id and dates only.
-- Not undoable (extension_tokens isn't in undoable_table): Undo must never bring a revoked
-- token back. Revoke instead.
create function public.create_extension_token(p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_token text := 'talos_ext_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_id uuid;
  v_created timestamptz;
  v_action uuid;
begin
  insert into public.extension_tokens (token_hash)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'))
  returning id, created_at into v_id, v_created;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'extension_tokens', v_id, null,
          jsonb_build_object('id', v_id, 'created_at', v_created, 'last_used_at', null, 'revoked_at', null))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'token', v_token,
                            'row', jsonb_build_object('id', v_id, 'created_at', v_created), 'action_id', v_action);
end;
$$;

create function public.revoke_extension_token(p_id uuid, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_created timestamptz;
  v_used timestamptz;
  v_revoked timestamptz;
  v_action uuid;
begin
  select created_at, last_used_at into v_created, v_used
  from public.extension_tokens where id = p_id and revoked_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  update public.extension_tokens set revoked_at = now() where id = p_id returning revoked_at into v_revoked;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'extension_tokens', p_id,
          jsonb_build_object('id', p_id, 'created_at', v_created, 'last_used_at', v_used, 'revoked_at', null),
          jsonb_build_object('id', p_id, 'created_at', v_created, 'last_used_at', v_used, 'revoked_at', v_revoked))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', jsonb_build_object('id', p_id, 'revoked_at', v_revoked), 'action_id', v_action);
end;
$$;

-- ---- The posting's link and the picked reminder, on both job tables -------------------------
-- posting_url: the page's exact URL as the owner saw it in the preview (tracking parameters
-- and all). reminder_id: the general reminder (public.reminders, shown on the Reminders
-- banner on its due date) the owner set for this job from the extension. A to-apply item's
-- link and reminder move onto the application when it's applied (carry_job_description).
alter table public.applications
  add column posting_url text check (posting_url is null or (length(posting_url) <= 2048 and posting_url ~* '^https?://')),
  add column reminder_id uuid references public.reminders(id);

alter table public.application_reminders
  add column posting_url text check (posting_url is null or (length(posting_url) <= 2048 and posting_url ~* '^https?://')),
  add column reminder_id uuid references public.reminders(id);

-- Undo compares the live row with the logged one as a whole: add the two keys, as null, to
-- every logged application and to-apply row (as 20261126100000_resume_slice1 did for
-- job_description), so older actions don't come back as 'conflict'.
update public.actions
set before = case when before is not null and not before ? 'posting_url'
                  then before || '{"posting_url": null, "reminder_id": null}'::jsonb else before end,
    after = case when after is not null and not after ? 'posting_url'
                 then after || '{"posting_url": null, "reminder_id": null}'::jsonb else after end
where table_name in ('applications', 'application_reminders')
  and ((before is not null and not before ? 'posting_url') or (after is not null and not after ? 'posting_url'));

-- As 20261126100000_resume_slice1 defines it (same reminder pick, same job description
-- rule), plus carrying the reminder's posting_url and reminder_id onto the new application
-- when the insert doesn't set its own. Start from this definition when changing it.
create or replace function public.carry_job_description()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_open public.application_reminders[];
  v_pick public.application_reminders;
  v_chosen uuid := nullif(current_setting('talos.applying_reminder', true), '')::uuid;
begin
  if new.job_description is not null and new.posting_url is not null and new.reminder_id is not null then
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
  -- The company-only guess, except for an extension capture that found no matching item
  -- (talos.exact_capture): that's a different job at the same company.
  if v_pick.id is null and cardinality(v_open) = 1 and coalesce(current_setting('talos.exact_capture', true), '') <> 'on' then
    v_pick := v_open[1];
  end if;

  if v_pick.id is not null then
    if new.job_description is null and btrim(coalesce(v_pick.job_description, '')) <> '' then
      new.job_description := v_pick.job_description;
      new.job_description_updated_at := v_pick.job_description_updated_at;
    end if;
    if new.posting_url is null then
      new.posting_url := v_pick.posting_url;
    end if;
    if new.reminder_id is null then
      new.reminder_id := v_pick.reminder_id;
    end if;
  end if;
  return new;
end;
$$;

-- As 20261126130000_resume_builder defines it, apart from the marked line: an extension
-- capture that found no matching to-apply item (talos.exact_capture, set by
-- extension_mark_applied) closes only same-role items, never the company's only open item
-- for another role. Start from this definition when changing it.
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
  v_exact boolean := coalesce(current_setting('talos.exact_capture', true), '') = 'on';  -- new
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

-- ---- What the extension calls ------------------------------------------------------------------
-- Every write below goes through the functions chat uses (add_application_reminder,
-- apply_application_reminder, save_application, set_job_description,
-- set_reminder_job_description, add_reminder, update_reminder), with p_tool = 'extension'.
-- Each capture records which actions rows it wrote (extension_capture_actions), so
-- extension_undo can undo the whole capture from the one action_id the popup holds.

-- Which actions rows belong to which capture, keyed by the capture's first action.
create table public.extension_capture_actions (
  action_id uuid primary key references public.actions(id),
  capture_action_id uuid not null references public.actions(id)
);
create index extension_capture_actions_capture on public.extension_capture_actions (capture_action_id);
alter table public.extension_capture_actions enable row level security;
create policy owner_all on public.extension_capture_actions for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
revoke all on public.extension_capture_actions from anon, authenticated, service_role;
grant select, insert on public.extension_capture_actions to authenticated, service_role;

-- The 'extension' actions written in this transaction that weren't there before (p_seen).
create function public.extension_new_actions(p_seen uuid[], p_tool text)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(a.id), '{}') from public.actions a
  where a.tool = p_tool and a.created_at = now() and not (a.id = any (p_seen))
$$;

-- Live rows that match a capture: the same link, or the same company and role (case and
-- outer spaces ignored), among live applications and open to-apply items. No job text.
create function public.extension_find_matches(p_url text, p_company text, p_position text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(m order by m->>'kind', m->>'created_at'), '[]'::jsonb) from (
    select jsonb_build_object('kind', 'application', 'id', a.id, 'company', a.company, 'position', a.position,
                              'created_at', a.created_at,
                              'same_link', a.posting_url is not null and a.posting_url = nullif(btrim(p_url), ''),
                              'has_description', btrim(coalesce(a.job_description, '')) <> '',
                              'description_version', md5(coalesce(a.job_description, ''))) as m
    from public.applications a
    where a.deleted_at is null
      and ((a.posting_url is not null and a.posting_url = nullif(btrim(p_url), ''))
           or (lower(btrim(a.company)) = lower(btrim(p_company)) and lower(btrim(a.position)) = lower(btrim(p_position))))
    union all
    select jsonb_build_object('kind', 'to_apply', 'id', r.id, 'company', r.company, 'position', r.position,
                              'created_at', r.created_at,
                              'same_link', r.posting_url is not null and r.posting_url = nullif(btrim(p_url), ''),
                              'has_description', btrim(coalesce(r.job_description, '')) <> '',
                              'description_version', md5(coalesce(r.job_description, ''))) as m
    from public.application_reminders r
    left join public.applications l on l.id = r.application_id and l.deleted_at is null
    where r.deleted_at is null and l.id is null
      and ((r.posting_url is not null and r.posting_url = nullif(btrim(p_url), ''))
           or (lower(btrim(r.company)) = lower(btrim(p_company)) and lower(btrim(r.position)) = lower(btrim(p_position))))
  ) s
$$;

-- Sets posting_url and reminder_id on one job row (only the ones given), logging the edit.
-- Internal to the two capture functions below.
create function public.extension_link_job(p_kind text, p_id uuid, p_url text, p_reminder_id uuid, p_tool text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_action uuid;
begin
  if p_kind = 'application' then
    select to_jsonb(a) into v_before from public.applications a where a.id = p_id for update;
    update public.applications
    set posting_url = coalesce(p_url, posting_url), reminder_id = coalesce(p_reminder_id, reminder_id)
    where id = p_id returning to_jsonb(applications) into v_after;
  else
    select to_jsonb(r) into v_before from public.application_reminders r where r.id = p_id for update;
    update public.application_reminders
    set posting_url = coalesce(p_url, posting_url), reminder_id = coalesce(p_reminder_id, reminder_id)
    where id = p_id returning to_jsonb(application_reminders) into v_after;
  end if;
  if v_after is null or v_after = v_before then
    return null;
  end if;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, case when p_kind = 'application' then 'applications' else 'application_reminders' end, p_id, v_before, v_after)
  returning id into v_action;
  return v_action;
end;
$$;

-- Raised to roll a capture back; caught below, never seen by callers.
-- 'TX001' = the job description was refused, 'TX002' = a reminder is already set.

-- Add to to-apply: a new to-apply item for today (4am logical day) with the job description,
-- the link and, if picked, a reminder due on that date.
create function public.extension_save_to_apply(p_company text, p_position text, p_url text, p_jd text,
                                               p_remind_on date default null, p_tool text default 'extension')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.owner_today();
  v_seen uuid[] := public.extension_new_actions('{}', p_tool);
  v_out jsonb;
  v_step jsonb;
  v_id uuid;
  v_first uuid;
  v_rem uuid;
begin
  begin
    v_out := public.add_application_reminder(p_company, p_position, v_today, p_tool);
    if v_out->>'status' <> 'saved' then
      return jsonb_build_object('status', coalesce(v_out->>'status', 'failed'));
    end if;
    v_id := (v_out->'row'->>'id')::uuid;
    v_first := (v_out->>'action_id')::uuid;

    if coalesce(p_jd, '') <> '' then
      v_step := public.set_reminder_job_description(v_id, p_jd, p_tool);
      if v_step->>'status' <> 'saved' then
        v_out := jsonb_build_object('status', 'invalid', 'detail', v_step->>'detail');
        raise exception using errcode = 'TX001';
      end if;
    end if;

    if p_remind_on is not null then
      v_step := public.add_reminder('Apply: ' || btrim(p_company) || ', ' || btrim(p_position), p_remind_on, v_today, p_tool);
      v_rem := (v_step->'row'->>'id')::uuid;
    end if;

    perform public.extension_link_job('to_apply', v_id, nullif(btrim(coalesce(p_url, '')), ''), v_rem, p_tool);
    insert into public.extension_capture_actions (action_id, capture_action_id)
    select x, v_first from unnest(public.extension_new_actions(v_seen, p_tool)) x;
  exception when sqlstate 'TX001' then
    return v_out;
  end;

  return jsonb_build_object('status', 'saved', 'action_id', v_first, 'reminder_set', v_rem is not null,
    'row', jsonb_build_object('kind', 'to_apply', 'id', v_id, 'company', v_out->'row'->>'company', 'position', v_out->'row'->>'position'));
end;
$$;

-- Mark applied: applies the given open to-apply item (it keeps its job description and
-- link), or, with none, records a new application dated today (4am logical day). The
-- preview's job description and link fill in only what's empty; an existing one is kept
-- (description_kept). A picked date sets a reminder; if the job already has an open one,
-- nothing is written and 'confirm_reminder' comes back with that reminder's id and date. The
-- owner's "Replace" sends both back (p_replace_reminder_id, p_replace_due); only if the
-- reminder is still that one with that date is it moved to the new date (update_reminder, so
-- Undo restores it); otherwise the question comes back with what's there now.
-- With no to-apply item, the insert doesn't take another role's item at the same company
-- (talos.exact_capture, read by carry_job_description and close_apply_reminders).
create function public.extension_mark_applied(p_reminder_id uuid, p_company text, p_position text, p_url text, p_jd text,
                                              p_remind_on date default null, p_replace_reminder_id uuid default null,
                                              p_replace_due date default null, p_tool text default 'extension')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.owner_today();
  v_seen uuid[] := public.extension_new_actions('{}', p_tool);
  v_out jsonb;
  v_step jsonb;
  v_app public.applications;
  v_first uuid;
  v_kept boolean := false;
  v_old public.reminders;
  v_rem uuid;
  v_reminder text := 'none';
begin
  begin
    if p_reminder_id is not null then
      v_out := public.apply_application_reminder(p_reminder_id, v_today, null, p_tool);
    else
      perform set_config('talos.exact_capture', 'on', true);
      v_out := public.save_application(btrim(p_company), btrim(p_position), v_today, 'Applied', null, p_tool);
      perform set_config('talos.exact_capture', '', true);
    end if;
    if v_out->>'status' <> 'saved' then
      return jsonb_build_object('status', coalesce(v_out->>'status', 'failed'));
    end if;
    v_first := (v_out->>'action_id')::uuid;
    select * into v_app from public.applications where id = (v_out->'row'->>'id')::uuid;

    if coalesce(p_jd, '') <> '' then
      if btrim(coalesce(v_app.job_description, '')) = '' then
        v_step := public.set_job_description(v_app.id, p_jd, p_tool);
        if v_step->>'status' <> 'saved' then
          v_out := jsonb_build_object('status', 'invalid', 'detail', v_step->>'detail');
          raise exception using errcode = 'TX001';
        end if;
      else
        v_kept := v_app.job_description is distinct from p_jd;
      end if;
    end if;

    if p_remind_on is not null then
      select r.* into v_old from public.reminders r
      where r.id = v_app.reminder_id and r.deleted_at is null and r.done_at is null;
      if v_old.id is null and p_replace_reminder_id is not null then
        -- "Replace" was approved for a reminder that's no longer open (done or dismissed since):
        -- nothing is written, not even the move to applied.
        v_out := jsonb_build_object('status', 'conflict');
        raise exception using errcode = 'TX002';
      elsif v_old.id is not null and v_old.due_date is not distinct from p_remind_on then
        v_reminder := 'unchanged';
      elsif v_old.id is not null
            and (p_replace_reminder_id is distinct from v_old.id or p_replace_due is distinct from v_old.due_date) then
        v_out := jsonb_build_object('status', 'confirm_reminder', 'existing', jsonb_build_object('id', v_old.id, 'due_date', v_old.due_date));
        raise exception using errcode = 'TX002';
      elsif v_old.id is not null then
        perform public.update_reminder(v_old.id, v_old.body, p_remind_on, p_tool, v_old.surface_date);
        v_reminder := 'replaced';
      else
        v_step := public.add_reminder('Follow up: ' || v_app.company || ', ' || v_app.position, p_remind_on, v_today, p_tool);
        v_rem := (v_step->'row'->>'id')::uuid;
        v_reminder := 'set';
      end if;
    end if;

    perform public.extension_link_job('application', v_app.id,
      case when v_app.posting_url is null then nullif(btrim(coalesce(p_url, '')), '') end, v_rem, p_tool);
    insert into public.extension_capture_actions (action_id, capture_action_id)
    select x, v_first from unnest(public.extension_new_actions(v_seen, p_tool)) x;
  exception when sqlstate 'TX001' or sqlstate 'TX002' then
    return v_out;
  end;

  return jsonb_build_object('status', 'saved', 'action_id', v_first, 'description_kept', v_kept, 'reminder', v_reminder,
    'from_to_apply', p_reminder_id is not null,
    'row', jsonb_build_object('kind', 'application', 'id', v_app.id, 'company', v_app.company, 'position', v_app.position,
                              'applied_date', v_app.applied_date));
end;
$$;

-- Undo a capture: every not-yet-undone action the capture that p_action_id starts wrote (or
-- p_action_id alone, for a single extension write such as a description update), each
-- through undo_action (chat's Undo). Edits to one row must be undone newest
-- first; the loop retries whatever comes back 'conflict' until a pass changes nothing. All or
-- nothing: if anything is left, the whole undo is rolled back and 'conflict' comes back.
create function public.extension_undo(p_action_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_act public.actions;
  v_left uuid[];
  v_next uuid[];
  v_id uuid;
  v_out jsonb;
  v_status text := 'done';
  v_count int := 0;
begin
  select * into v_act from public.actions where id = p_action_id;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_act.tool <> 'extension' then
    return jsonb_build_object('status', 'not_extension');
  end if;
  -- Any action of a capture stands for the whole capture.
  select coalesce((select c.capture_action_id from public.extension_capture_actions c where c.action_id = p_action_id), p_action_id)
    into v_id;

  select coalesce(array_agg(a.id), '{}') into v_left
  from public.actions a
  where a.undone_at is null and a.row_id is not null
    and (a.id = v_id
         or a.id in (select c.action_id from public.extension_capture_actions c where c.capture_action_id = v_id));
  if cardinality(v_left) = 0 then
    return jsonb_build_object('status', 'already_undone');
  end if;

  begin
    loop
      v_next := '{}';
      foreach v_id in array v_left loop
        v_out := public.undo_action(v_id);
        if v_out->>'status' = 'done' then
          v_count := v_count + 1;
        elsif v_out->>'status' = 'conflict' then
          v_next := v_next || v_id;
        else
          v_status := coalesce(v_out->>'status', 'failed');
          raise exception using errcode = 'TX003';
        end if;
      end loop;
      exit when cardinality(v_next) = 0;
      if cardinality(v_next) = cardinality(v_left) then
        v_status := 'conflict';
        raise exception using errcode = 'TX003';
      end if;
      v_left := v_next;
    end loop;
  exception when sqlstate 'TX003' then
    return jsonb_build_object('status', v_status);
  end;

  return jsonb_build_object('status', 'done', 'undone', v_count);
end;
$$;

-- ---- Execute rights ---------------------------------------------------------------------------------
revoke execute on function
  public.extension_new_actions(uuid[], text),
  public.create_extension_token(text),
  public.revoke_extension_token(uuid, text),
  public.extension_find_matches(text, text, text),
  public.extension_link_job(text, uuid, text, uuid, text),
  public.extension_save_to_apply(text, text, text, text, date, text),
  public.extension_mark_applied(uuid, text, text, text, text, date, uuid, date, text),
  public.extension_undo(uuid)
from public, anon;

-- Only the owner manages tokens; the server's service key never creates or revokes one.
revoke execute on function
  public.create_extension_token(text),
  public.revoke_extension_token(uuid, text)
from service_role;

-- The owner manages tokens from Settings. The capture functions are owner-callable too (RLS
-- applies), which is how tests/db/extension.sql runs them.
grant execute on function
  public.extension_new_actions(uuid[], text),
  public.create_extension_token(text),
  public.revoke_extension_token(uuid, text),
  public.extension_find_matches(text, text, text),
  public.extension_link_job(text, uuid, text, uuid, text),
  public.extension_save_to_apply(text, text, text, text, date, text),
  public.extension_mark_applied(uuid, text, text, text, text, date, uuid, date, text),
  public.extension_undo(uuid)
to authenticated;

-- The server (/api/extension/*, service key, after the token check). Not the token functions.
grant execute on function
  public.extension_new_actions(uuid[], text),
  public.extension_find_matches(text, text, text),
  public.extension_link_job(text, uuid, text, uuid, text),
  public.extension_save_to_apply(text, text, text, text, date, text),
  public.extension_mark_applied(uuid, text, text, text, text, date, uuid, date, text),
  public.extension_undo(uuid)
to service_role;

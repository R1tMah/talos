-- Multi-user, phase 1: the functions that must name the user themselves. Each is its latest
-- definition with only the user filter added.
--
-- RLS already confines a signed-in caller of a security-invoker function to their own rows.
-- These are the places it doesn't reach, or reaches too late:
--   * The single-row tables are now one row per user, all with id 1, so "where id = 1"
--     becomes "this user's row". With no login (service key, crons) that is the owner, by
--     public.default_user_id(), as it was before. Phase 2 passes the user.
--   * The per-user lists: the deferred category checks look at the list of the row's own
--     user, and the status/category lookups at the caller's.
--   * Undo: an action is undone only by its own user, and a snapshot logged before rows
--     had a user_id still undoes (it neither conflicts on, nor writes, user_id).
--   * daily_targets and net_worth_snapshots are keyed per user now, so their upserts name it.
--   * Security definer functions skip RLS, so each filters by the user itself.
--
-- Security definer functions not redefined here, and why they stay as they are:
--   apply_custom_tool, reject_custom_tool, turn_off_custom_tool: owner-only by is_owner().
--   check_custom_tool_body: service_role only; compiles a body and reads no rows.
--   open_due_letters: service_role only (and opened_letters); opens letters that are due,
--     whoever's, and returns only a count. Being due is the same for any caller.
--   future_letters_tick, inbox_scan_tick (filtered below), plaid_sync_tick, push_tick,
--     watch_tick, watch_tick_kind, weekly_email_tick: cron pings that read only the vault;
--     future_letters_tick asks "is there anything to deliver, for anyone?", which is right
--     for a ping that phase 2 turns into a loop over users.

-- owner_today
CREATE OR REPLACE FUNCTION public.owner_today()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select (now() at time zone s.timezone - interval '4 hours')::date from public.settings s where s.user_id = (select public.default_user_id())
$function$;

-- live_targets_for
CREATE OR REPLACE FUNCTION public.live_targets_for(p_date date)
 RETURNS TABLE(calorie_target integer, protein_target_g integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(p.calorie_target, s.calorie_target), coalesce(p.protein_target_g, s.protein_target_g)
  from public.settings s
  left join lateral (
    select ph.calorie_target, ph.protein_target_g
    from public.phases ph
    where ph.user_id = s.user_id and ph.deleted_at is null
      and ph.start_date <= p_date
      and (ph.end_date is null or ph.end_date >= p_date)
    order by ph.start_date desc
    limit 1
  ) p on true
  where s.user_id = (select public.default_user_id())
$function$;

-- targets_for
CREATE OR REPLACE FUNCTION public.targets_for(p_date date)
 RETURNS TABLE(calorie_target integer, protein_target_g integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(d.calorie_target, l.calorie_target), coalesce(d.protein_target_g, l.protein_target_g)
  from public.live_targets_for(p_date) l
  left join public.daily_targets d on d.user_id = (select public.default_user_id()) and d.logical_date = p_date
$function$;

-- restore_targets_from
CREATE OR REPLACE FUNCTION public.restore_targets_from(p_from date)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  delete from public.daily_targets where user_id = (select public.default_user_id()) and logical_date >= p_from;
  insert into public.daily_targets (logical_date, calorie_target, protein_target_g)
  select f.logical_date, l.calorie_target, l.protein_target_g
  from (select distinct logical_date from public.food_log
        where user_id = (select public.default_user_id()) and deleted_at is null and logical_date >= p_from) f
  cross join lateral public.live_targets_for(f.logical_date) l;
$function$;

-- food_log_store_targets
CREATE OR REPLACE FUNCTION public.food_log_store_targets()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.deleted_at is null then
    insert into public.daily_targets (user_id, logical_date, calorie_target, protein_target_g)
    select new.user_id, new.logical_date, l.calorie_target, l.protein_target_g from public.live_targets_for(new.logical_date) l
    on conflict (user_id, logical_date) do nothing;
  end if;
  return null;
end;
$function$;

-- add_scheduled_reminder
CREATE OR REPLACE FUNCTION public.add_scheduled_reminder(p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_day date;
  v_row public.reminders;
  v_action uuid;
begin
  -- Today's logical date in the owner's timezone (4am rule).
  select (now() at time zone s.timezone - interval '4 hours')::date into v_day from public.settings s where s.user_id = (select public.default_user_id());

  if exists (select 1 from public.reminders where user_id = (select public.default_user_id()) and body = p_body and done_at is null and deleted_at is null) then
    return jsonb_build_object('status', 'skipped');
  end if;

  insert into public.reminders (noted_date, body, due_date) values (v_day, p_body, v_day) returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values ('schedule', 'reminders', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$function$;

-- chat_day
CREATE OR REPLACE FUNCTION public.chat_day(p_day date)
 RETURNS TABLE(id uuid, created_at timestamp with time zone, text text, tab text, response jsonb, followups jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select m.id, m.created_at, m.text, m.tab, m.response,
    coalesce((select jsonb_agg(f.cards order by f.created_at) from public.message_followups f where f.message_id = m.id), '[]'::jsonb)
  from public.message_log m, public.settings s
  where s.user_id = (select public.default_user_id())
    and m.user_id = s.user_id
    and m.created_at >= (p_day + time '04:00') at time zone s.timezone
    and m.created_at < (p_day + 1 + time '04:00') at time zone s.timezone
  order by m.created_at
$function$;

-- chat_days
CREATE OR REPLACE FUNCTION public.chat_days()
 RETURNS TABLE(day date, n integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select (m.created_at at time zone s.timezone - interval '4 hours')::date as day, count(*)::integer as n
  from public.message_log m, public.settings s
  where s.user_id = (select public.default_user_id())
    and m.user_id = s.user_id
  group by 1
  order by 1 desc
$function$;

-- connector_week
CREATE OR REPLACE FUNCTION public.connector_week(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'days', p_to - p_from + 1,
    'weight', (
      select case when count(*) > 0 then jsonb_build_object(
        'entries', count(*), 'avg_lb', round(avg(w.weight_lb), 1), 'low_lb', min(w.weight_lb), 'high_lb', max(w.weight_lb)) end
      from public.connector_daily_weights(p_from, p_to) w
    ),
    'nutrition', (
      select case when count(*) > 0 then jsonb_build_object(
        'days_logged', count(*),
        'avg_calories', round(avg(d.calories)),
        'avg_protein_g', round(avg(d.protein_g), 1),
        'entries', sum(d.entries),
        'estimates', (select count(*) from public.food_log f
                      where f.deleted_at is null and f.is_estimate and f.logical_date between p_from and p_to),
        -- The owner's saved targets on the logged days: each pair, with how many days had it, latest first.
        'targets', (select jsonb_agg(jsonb_build_object('calories', t.calorie_target, 'protein_g', t.protein_target_g, 'days', t.n)
                                     order by t.last desc)
                    from (select dt.calorie_target, dt.protein_target_g, count(*) as n, max(dt.logical_date) as last
                          from public.daily_totals dt
                          where dt.logical_date between p_from and p_to and dt.entries > 0
                          group by 1, 2) t)) end
      from public.daily_totals d
      where d.logical_date between p_from and p_to and d.entries > 0
    ),
    'gym', (
      select case when count(*) > 0 then jsonb_build_object(
        'workouts', count(distinct g.started), 'days_trained', count(distinct g.logical_date), 'sets', count(*)) end
      from public.workout_log g
      where g.deleted_at is null and g.logical_date between p_from and p_to
    ),
    'applications_sent', (
      select jsonb_agg(jsonb_build_object('company', a.company, 'position', a.position, 'date', a.applied_date)
                       order by a.applied_date, a.created_at)
      from public.applications a
      where a.deleted_at is null and a.applied_date between p_from and p_to
    ),
    'applications_sent_count', (
      select count(*) from public.applications a
      where a.deleted_at is null and a.applied_date between p_from and p_to
    ),
    -- Status edits logged in the window (by the 4am day in the owner's timezone), on
    -- applications still live. Undone edits, and the undo and redo rows themselves, are left out.
    'status_changes', (
      select jsonb_agg(jsonb_build_object('company', ap.company, 'position', ap.position,
                                          'from', ac.before->>'status', 'to', ac.after->>'status',
                                          'date', (ac.created_at at time zone st.timezone - interval '4 hours')::date)
                       order by ac.created_at)
      from public.actions ac
      join public.applications ap on ap.id = ac.row_id and ap.deleted_at is null
      cross join public.settings st
      where st.user_id = (select public.default_user_id()) and ac.user_id = st.user_id and ac.table_name = 'applications' and ac.undone_at is null and ac.reverts is null
        and ac.before is not null and ac.after is not null
        and ac.before->>'status' is distinct from ac.after->>'status'
        and (ac.created_at at time zone st.timezone - interval '4 hours')::date between p_from and p_to
    ),
    'callbacks', (
      select jsonb_agg(jsonb_build_object('company', c.company, 'kind', c.kind, 'date', c.logical_date, 'outcome', c.outcome)
                       order by c.logical_date, c.created_at)
      from public.callbacks c
      where c.deleted_at is null and c.logical_date between p_from and p_to
    ),
    'leetcode', (
      select case when count(*) > 0 then jsonb_build_object(
        'attempts', (select n from public.leetcode_counts(p_from, p_to) where dimension = 'attempts'),
        'problems', (select n from public.leetcode_counts(p_from, p_to) where dimension = 'problems'),
        'days', (select n from public.leetcode_counts(p_from, p_to) where dimension = 'days'),
        'results', (select jsonb_object_agg(k.key, k.n) from public.leetcode_counts(p_from, p_to) k where k.dimension = 'result'),
        'list', jsonb_agg(jsonb_build_object('title', l.title, 'result', l.result, 'difficulty', l.difficulty, 'date', l.logical_date)
                          order by l.logical_date, l.created_at)) end
      from public.leetcode_log l
      where l.deleted_at is null and l.logical_date between p_from and p_to
    ),
    'spending', (
      select case when count(*) > 0 then jsonb_build_object(
        'total', sum(sp.amount),
        'entries', count(*),
        'by_category', (select jsonb_agg(jsonb_build_object('category', c.category, 'amount', c.amount) order by c.amount desc, c.category)
                        from (select x.category, sum(x.amount) as amount from public.spending x
                              where x.deleted_at is null and x.logical_date between p_from and p_to
                              group by x.category) c)) end
      from public.spending sp
      where sp.deleted_at is null and sp.logical_date between p_from and p_to
    )
  )
$function$;

-- set_resume_prompt
CREATE OR REPLACE FUNCTION public.set_resume_prompt(p_text text, p_tool text DEFAULT 'manual'::text, p_if_current text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_before public.settings;
  v_row public.settings;
  v_text text := nullif(p_text, '');
begin
  if length(coalesce(v_text, '')) > 20000 then
    return jsonb_build_object('status', 'invalid', 'detail', 'Prompt is over 20,000 characters.');
  end if;

  select * into v_before from public.settings where user_id = (select public.default_user_id()) for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if p_if_current is not null and coalesce(v_before.resume_prompt, '') <> p_if_current then
    return jsonb_build_object('status', 'conflict');
  end if;
  if v_before.resume_prompt is not distinct from v_text then
    return jsonb_build_object('status', 'unchanged');
  end if;

  update public.settings set resume_prompt = v_text where user_id = (select public.default_user_id()) returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, to_jsonb(v_before), to_jsonb(v_row));

  -- The wording it replaced ('' for the starter), so the app's Undo can write it back.
  return jsonb_build_object('status', 'saved', 'action_id', null, 'previous', coalesce(v_before.resume_prompt, ''));
end;
$function$;

-- set_spending_window
CREATE OR REPLACE FUNCTION public.set_spending_window(p_since date, p_days integer, p_tool text DEFAULT 'manual'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_before public.settings;
  v_row public.settings;
begin
  if p_since is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick the day Spending starts counting from.');
  end if;
  if p_days is null or p_days not between 1 and 365 then
    return jsonb_build_object('status', 'invalid', 'detail', 'The rolling view is 1 to 365 days.');
  end if;
  select * into v_before from public.settings where user_id = (select public.default_user_id()) for update;
  if v_before.spending_since = p_since and v_before.spending_rolling_days = p_days then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_before));
  end if;
  update public.settings set spending_since = p_since, spending_rolling_days = p_days where user_id = (select public.default_user_id()) returning * into v_row;
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, to_jsonb(v_before), to_jsonb(v_row));
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
end;
$function$;

-- set_tab_archived
CREATE OR REPLACE FUNCTION public.set_tab_archived(p_tab text, p_archived boolean, p_tool text DEFAULT 'manual'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_before public.settings;
  v_row public.settings;
begin
  if p_tab is null or p_tab not in ('leetcode', 'runs', 'applications', 'callbacks', 'content', 'journal', 'personal', 'talos', 'sysdesign', 'longterm', 'aiassisted', 'learning', 'behavioral', 'experiences') then
    return jsonb_build_object('status', 'invalid', 'detail', 'That tab can''t be archived.');
  end if;

  select * into v_before from public.settings where user_id = (select public.default_user_id()) for update;

  update public.settings
  set archived_tabs = case
    when p_archived then array(select distinct t from unnest(archived_tabs || p_tab) as t order by t)
    else array_remove(archived_tabs, p_tab)
  end
  where user_id = (select public.default_user_id())
  returning * into v_row;

  if v_row.archived_tabs = v_before.archived_tabs then
    return jsonb_build_object('status', 'unchanged', 'row', to_jsonb(v_row), 'action_id', null);
  end if;

  -- Settings changes are logged (row_id null) but not picked up by Undo.
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, jsonb_build_object('archived_tabs', v_before.archived_tabs),
          jsonb_build_object('archived_tabs', v_row.archived_tabs));

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
end;
$function$;

-- set_targets
CREATE OR REPLACE FUNCTION public.set_targets(p_date date, p_calories integer, p_protein_g integer, p_tool text DEFAULT 'manual'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_now record;
  v_phase public.phases;
  v_new public.phases;
  v_before jsonb;
  v_after jsonb;
begin
  if p_calories is null or p_calories <= 0 or p_protein_g is null or p_protein_g < 0 then
    raise exception 'targets must be positive';
  end if;

  select * into v_now from public.targets_for(p_date);
  if v_now.calorie_target = p_calories and v_now.protein_target_g = p_protein_g then
    return jsonb_build_object('status', 'unchanged');
  end if;

  select * into v_phase from public.phases
  where user_id = (select public.default_user_id()) and deleted_at is null and start_date <= p_date and (end_date is null or end_date >= p_date)
  order by start_date desc limit 1
  for update;

  v_before := jsonb_build_object('calorie_target', v_now.calorie_target, 'protein_target_g', v_now.protein_target_g,
                                 'phase', case when v_phase.id is null then null else to_jsonb(v_phase) end);

  if v_phase.id is not null and v_phase.start_date = p_date then
    update public.phases set calorie_target = p_calories, protein_target_g = p_protein_g
    where id = v_phase.id returning * into v_new;
  else
    if v_phase.id is not null then
      update public.phases set end_date = p_date - 1 where id = v_phase.id;
    end if;
    insert into public.phases (start_date, end_date, calorie_target, protein_target_g)
    values (p_date, v_phase.end_date, p_calories, p_protein_g)
    returning * into v_new;
  end if;

  update public.settings set calorie_target = p_calories, protein_target_g = p_protein_g where user_id = (select public.default_user_id());

  v_after := jsonb_build_object('calorie_target', p_calories, 'protein_target_g', p_protein_g, 'phase', to_jsonb(v_new));
  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, v_before, v_after);

  return jsonb_build_object('status', 'saved', 'row', v_after, 'action_id', null);
end;
$function$;

-- update_settings
CREATE OR REPLACE FUNCTION public.update_settings(p_changes jsonb, p_tool text DEFAULT 'manual'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_before public.settings;
  v_row public.settings;
  v_key text;
  v_hour jsonb := p_changes->'eod_from_hour';
begin
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in ('rest_seconds', 'context_blurb', 'confidence_threshold', 'timezone', 'eod_from_hour') then
      raise exception 'unknown setting %', v_key;
    end if;
  end loop;
  if p_changes ? 'rest_seconds' and ((p_changes->>'rest_seconds')::int not between 10 and 900) then
    raise exception 'rest_seconds must be 10-900';
  end if;
  if p_changes ? 'confidence_threshold' and ((p_changes->>'confidence_threshold')::numeric not between 0.5 and 0.99) then
    raise exception 'confidence_threshold must be 0.5-0.99';
  end if;
  if p_changes ? 'timezone' and not exists (select 1 from pg_timezone_names where name = p_changes->>'timezone') then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown timezone');
  end if;
  -- A case, not "or": casting a jsonb string to numeric raises, and "or" may not short-circuit.
  if p_changes ? 'eod_from_hour' and not coalesce(case when jsonb_typeof(v_hour) = 'number'
    then v_hour::numeric = trunc(v_hour::numeric) and v_hour::numeric between 17 and 23 end, false) then
    return jsonb_build_object('status', 'invalid', 'detail', 'The EOD button can start from 5 PM to 11 PM, on the hour.');
  end if;

  select * into v_before from public.settings where user_id = (select public.default_user_id()) for update;

  update public.settings set
    rest_seconds = coalesce((p_changes->>'rest_seconds')::int, rest_seconds),
    context_blurb = case when p_changes ? 'context_blurb' then nullif(p_changes->>'context_blurb', '') else context_blurb end,
    confidence_threshold = coalesce((p_changes->>'confidence_threshold')::numeric, confidence_threshold),
    timezone = coalesce(p_changes->>'timezone', timezone),
    eod_from_hour = coalesce((v_hour::numeric)::smallint, eod_from_hour)
  where user_id = (select public.default_user_id())
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, to_jsonb(v_before), to_jsonb(v_row));

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
end;
$function$;

-- spend_category_known
CREATE OR REPLACE FUNCTION public.spend_category_known()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_category text;
  v_user uuid;
begin
  -- The row as it is now, at commit: a later write in the same transaction (the rest of
  -- an Undo or Redo) may have changed it since this event. A deleted row is let be.
  -- Checked against its own user's categories, whoever wrote it.
  execute format('select category, user_id from public.%I where id = $1 and deleted_at is null', tg_table_name)
    into v_category, v_user using new.id;
  if v_category is not null and not exists (select 1 from public.spend_categories where user_id = v_user and name = v_category) then
    raise exception using errcode = '23514', message = format('"%s" is not a spending category', v_category);
  end if;
  return null;
end;
$function$;

-- spend_category_still_named
CREATE OR REPLACE FUNCTION public.spend_category_still_named()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from public.spend_categories where user_id = old.user_id and name = old.name)
     and (exists (select 1 from public.spending where user_id = old.user_id and category = old.name and deleted_at is null)
          or exists (select 1 from public.saved_spends where user_id = old.user_id and category = old.name and deleted_at is null)) then
    raise exception using errcode = '23514', message = format('spending still uses "%s"', old.name);
  end if;
  return null;
end;
$function$;

-- experience_category_known
CREATE OR REPLACE FUNCTION public.experience_category_known()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_category text;
  v_user uuid;
begin
  -- The row as it is at commit, as in spend_category_known.
  select category, user_id into v_category, v_user from public.life_experiences where id = new.id and deleted_at is null;
  if v_category is not null and not exists (select 1 from public.experience_categories where user_id = v_user and name = v_category) then
    raise exception using errcode = '23514', message = format('"%s" is not a Recommendations category', v_category);
  end if;
  return null;
end;
$function$;

-- experience_category_still_named
CREATE OR REPLACE FUNCTION public.experience_category_still_named()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not exists (select 1 from public.experience_categories where user_id = old.user_id and name = old.name)
     and exists (select 1 from public.life_experiences where user_id = old.user_id and category = old.name and deleted_at is null) then
    raise exception using errcode = '23514', message = format('Recommendations still use "%s"', old.name);
  end if;
  return null;
end;
$function$;

-- spend_category_for
CREATE OR REPLACE FUNCTION public.spend_category_for(p_key text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce((select name from public.spend_categories
                   where user_id = (select public.default_user_id()) and key = p_key and deleted_at is null), 'Other')
$function$;

-- application_status_name
CREATE OR REPLACE FUNCTION public.application_status_name(p_status text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case
    when exists (select 1 from public.application_statuses
                 where user_id = (select public.default_user_id()) and name = p_status and deleted_at is null) then p_status
    else coalesce(
      (select name from public.application_statuses
       where user_id = (select public.default_user_id()) and deleted_at is null and key = case p_status
         when 'Applied' then 'applied' when 'OA Stage' then 'oa' when 'Interview' then 'interview'
         when 'Offer' then 'offer' when 'Rejected' then 'rejected' end),
      p_status)
  end
$function$;

-- undo_action
CREATE OR REPLACE FUNCTION public.undo_action(p_action_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_act public.actions;
  v_cur jsonb;
  v_target jsonb;
  v_new jsonb;
  v_cols text;
  v_tool text;
  v_id uuid;
  v_meals jsonb;
begin
  if p_action_id is null then
    select * into v_act from public.actions
    where user_id = (select public.default_user_id()) and undone_at is null and tool not in ('undo', 'redo') and row_id is not null
    order by created_at desc limit 1
    for update;
    if not found then
      return jsonb_build_object('status', 'nothing');
    end if;
  else
    select * into v_act from public.actions
    where id = p_action_id and user_id = (select public.default_user_id()) and undone_at is null for update;
    if not found then
      return jsonb_build_object('status', 'not_found');
    end if;
  end if;

  if not public.undoable_table(v_act.table_name) or v_act.row_id is null then
    return jsonb_build_object('status', 'unsupported');
  end if;

  execute format('select to_jsonb(t) from public.%I t where id = $1', v_act.table_name) into v_cur using v_act.row_id;
  -- user_id is left out: actions logged before rows had one don't list it.
  if (v_cur - 'user_id') is distinct from (v_act.after - 'user_id') then
    return jsonb_build_object('status', 'conflict', 'action', to_jsonb(v_act));
  end if;

  -- Insert: soft delete. Update/delete: back to the row as it was.
  v_target := case when v_act.before is null then v_cur || jsonb_build_object('deleted_at', now()) else v_act.before end;

  -- New: one live weight per day, as save_weight keeps it.
  if v_act.table_name = 'weights' and v_target->>'deleted_at' is null
     and exists (select 1 from public.weights w
                 where w.user_id = v_act.user_id and w.logical_date = (v_target->>'logical_date')::date
                   and w.deleted_at is null and w.id <> v_act.row_id) then
    return jsonb_build_object('status', 'conflict', 'detail', 'day_taken', 'action', to_jsonb(v_act));
  end if;

  -- New: a food a live saved meal lists as an ingredient stays live, as delete_food keeps it.
  if v_act.table_name = 'foods' and v_target->>'deleted_at' is not null then
    select jsonb_agg(distinct m.name) into v_meals
    from public.saved_meal_items i
    join public.saved_meals m on m.id = i.saved_meal_id and m.deleted_at is null
    where i.user_id = v_act.user_id and i.food_id = v_act.row_id and i.deleted_at is null;
    if v_meals is not null then
      return jsonb_build_object('status', 'conflict', 'detail', 'food_in_meal', 'meals', v_meals, 'action', to_jsonb(v_act));
    end if;
  end if;

  select string_agg(format('%I = r.%I', column_name, column_name), ', ') into v_cols
  from information_schema.columns
  -- A row never changes hands, and a snapshot from before rows had a user_id would set it null.
  where table_schema = 'public' and table_name = v_act.table_name and column_name not in ('id', 'user_id');

  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2 returning to_jsonb(t)',
                 v_act.table_name, v_cols, v_act.table_name)
    into v_new using v_target, v_act.row_id;

  -- Undoing an undo is a redo: the original becomes undoable again.
  v_tool := case when v_act.tool = 'undo' then 'redo' else 'undo' end;
  if v_tool = 'redo' then
    update public.actions set undone_at = null where id = v_act.reverts;
  end if;
  update public.actions set undone_at = now() where id = v_act.id;

  insert into public.actions (tool, table_name, row_id, before, after, reverts)
  values (v_tool, v_act.table_name, v_act.row_id, v_cur, v_new, v_act.id)
  returning id into v_id;

  return jsonb_build_object(
    'status', 'done',
    'kind', v_tool,
    -- What was reverted, described from the original action for the app's message.
    'action', (select to_jsonb(a) from public.actions a where a.id = coalesce(case when v_tool = 'redo' then v_act.reverts end, v_act.id)),
    'redo_id', case when v_tool = 'undo' then v_id end
  );
end;
$function$;

-- extension_undo
CREATE OR REPLACE FUNCTION public.extension_undo(p_action_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_act public.actions;
  v_left uuid[];
  v_next uuid[];
  v_id uuid;
  v_out jsonb;
  v_status text := 'done';
  v_count int := 0;
begin
  select * into v_act from public.actions where id = p_action_id and user_id = (select public.default_user_id());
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
  where a.user_id = (select public.default_user_id()) and a.undone_at is null and a.row_id is not null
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
$function$;

-- extension_new_actions
CREATE OR REPLACE FUNCTION public.extension_new_actions(p_seen uuid[], p_tool text)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(array_agg(a.id), '{}') from public.actions a
  where a.user_id = (select public.default_user_id()) and a.tool = p_tool and a.created_at = now() and not (a.id = any (p_seen))
$function$;

-- finance_snapshot
CREATE OR REPLACE FUNCTION public.finance_snapshot()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := public.default_user_id();
  v_day date;
  v_checking numeric;
  v_vanguard numeric;
begin
  -- Security definer, so RLS doesn't apply: every read names the user. Called by the cron,
  -- with no login, so that is the owner until phase 2 runs it per user.
  select (now() at time zone s.timezone - interval '4 hours')::date into v_day from public.settings s where s.user_id = v_user;

  select balance into v_checking from public.checking_balances
  where user_id = v_user and deleted_at is null order by logical_date desc, created_at desc limit 1;

  select sum(value) into v_vanguard from public.vanguard_holdings where user_id = v_user and deleted_at is null;

  if v_checking is null and v_vanguard is null then
    return;
  end if;

  insert into public.net_worth_snapshots (user_id, snapshot_date, checking, vanguard, total)
  values (v_user, v_day, v_checking, v_vanguard, coalesce(v_checking, 0) + coalesce(v_vanguard, 0))
  on conflict (user_id, snapshot_date) do update
  set checking = excluded.checking, vanguard = excluded.vanguard, total = excluded.total, created_at = now();
end;
$function$;

-- inbox_scan_tick
CREATE OR REPLACE FUNCTION public.inbox_scan_tick()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.inbox_scan where user_id = (select public.default_user_id()) and enabled) then
    return null;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'watch_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'watch_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := replace(v_url, '/api/watch/refresh', '/api/inbox/scan'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$function$;

-- future_letter_ids_track
CREATE OR REPLACE FUNCTION public.future_letter_ids_track()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    insert into public.future_letter_ids (id, user_id) values (new.id, new.user_id) on conflict do nothing;
    if not found then
      raise exception 'This letter id has been used before' using errcode = '23505';
    end if;
    return new;
  end if;
  update public.future_letter_ids set deleted_at = now() where id = old.id;
  return old;
end;
$function$;

-- letter_picture_counts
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
      select l.id, regexp_count(l.body, '\[\[picture:' || l.id::text || '/[A-Za-z0-9_-]{1,64}\.jpg\]\]')::int as n
      from public.future_letters l
      where l.user_id = auth.uid() and l.opened_at is null
    ) c
    where c.n > 0;
end;
$function$;

-- opened_letters
CREATE OR REPLACE FUNCTION public.opened_letters()
 RETURNS TABLE(id uuid, written_at timestamp with time zone, deliver_at timestamp with time zone, opened_at timestamp with time zone, emailed_at timestamp with time zone, email_error text, body text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Security definer, as letter_picture_counts: only the caller's own letters.
  if auth.uid() is null then
    raise exception 'not allowed';
  end if;
  perform public.open_due_letters();
  return query
    select l.id, l.written_at, l.deliver_at, l.opened_at, l.emailed_at, l.email_error, l.body
    from public.future_letters l
    where l.user_id = auth.uid() and l.opened_at is not null
    order by l.opened_at desc;
end;
$function$;

-- google_status
CREATE OR REPLACE FUNCTION public.google_status()
 RETURNS TABLE(email text, scope text, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select g.email, g.scope, g.updated_at from public.google_auth g where (select public.is_owner()) and g.user_id = (select auth.uid())
$function$;

-- plaid_status
CREATE OR REPLACE FUNCTION public.plaid_status()
 RETURNS TABLE(id uuid, env text, kind text, institution_name text, status text, error_code text, last_synced_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.env, p.kind, p.institution_name, p.status, p.error_code, p.last_synced_at
  from public.plaid_items p
  where (select public.is_owner()) and p.user_id = (select auth.uid())
  order by p.created_at
$function$;


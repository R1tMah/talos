-- Setup is split across devices: a phone does the Home Screen and notifications, a computer
-- the Chrome extension and the Claude or Gemini connector. Onboarding runs on whichever device
-- the user starts on, and the first time they open Talos on the other kind, a checklist shows
-- the steps that need it. These columns are what that needs, on the user's onboarding row:
--
--   started_on: 'phone' or 'computer', the first device onboarding ran on. Set once; later
--     writes keep the first. Null for anyone who finished before this (the owner included),
--     so they never see the checklist card.
--   checklist_done: the items ticked, by detection on the device that can see them (Home
--     Screen, notifications) or by hand (the connector, when it hasn't written anything yet),
--     so the other device shows them ticked too. Only ever added to.
--   checklist_dismissed_at: the card's ×. Settings > Setup checklist still shows it.
--
-- It also puts notifications before the first log, with a new last step, 'finish' (below).
--
-- Not logged for Undo, like the rest of onboarding (20261212170000_onboarding).

alter table public.onboarding
  add column started_on text check (started_on in ('phone', 'computer')),
  add column checklist_done text[] not null default '{}'
    check (checklist_done <@ array['home_screen', 'notifications', 'extension', 'connector']),
  add column checklist_dismissed_at timestamptz;

-- Written only through update_onboarding, which keeps started_on to its first value and only
-- adds to checklist_done; the direct grants match the table's other columns.
grant update (started_on, checklist_done, checklist_dismissed_at) on public.onboarding to authenticated;

-- Latest definition: 20261212170000_onboarding, plus three keys:
--   started_on: 'phone' or 'computer'; kept if already set.
--   checklist_tick: a list of items to add to checklist_done.
--   checklist_dismissed: true stamps checklist_dismissed_at (once), false clears it.
create or replace function public.update_onboarding(p_changes jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_key text;
  v_row public.onboarding;
begin
  if v_user is null then
    raise exception 'update_onboarding: no user' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'object' then
    return jsonb_build_object('status', 'invalid', 'detail', 'Changes must be an object.');
  end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in ('step', 'path', 'tabs', 'banner', 'nudge_hour', 'started_on', 'checklist_tick', 'checklist_dismissed') then
      return jsonb_build_object('status', 'invalid', 'detail', format('Unknown field %s.', v_key));
    end if;
  end loop;
  if p_changes ? 'tabs' and (jsonb_typeof(p_changes->'tabs') <> 'array' or exists (
    select 1 from jsonb_array_elements(p_changes->'tabs') t
    where jsonb_typeof(t) <> 'string' or t #>> '{}' !~ '^[a-z_]{1,40}$'
  )) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Tabs must be a list of tab keys.');
  end if;
  if p_changes ? 'nudge_hour' and jsonb_typeof(p_changes->'nudge_hour') not in ('null', 'number') then
    return jsonb_build_object('status', 'invalid', 'detail', 'The nudge hour must be 0-23, or null.');
  end if;
  if p_changes ? 'checklist_tick' and (jsonb_typeof(p_changes->'checklist_tick') <> 'array' or exists (
    select 1 from jsonb_array_elements(p_changes->'checklist_tick') t
    where jsonb_typeof(t) <> 'string' or t #>> '{}' not in ('home_screen', 'notifications', 'extension', 'connector')
  )) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Checklist ticks must be a list of checklist items.');
  end if;
  if p_changes ? 'checklist_dismissed' and jsonb_typeof(p_changes->'checklist_dismissed') <> 'boolean' then
    return jsonb_build_object('status', 'invalid', 'detail', 'checklist_dismissed must be true or false.');
  end if;

  insert into public.onboarding (user_id) values (v_user) on conflict (user_id) do nothing;
  update public.onboarding set
    step = coalesce(p_changes->>'step', step),
    done_at = case when p_changes->>'step' = 'done' then coalesce(done_at, now()) else done_at end,
    path = coalesce(p_changes->>'path', path),
    tabs = case when p_changes ? 'tabs' then array(select jsonb_array_elements_text(p_changes->'tabs')) else tabs end,
    banner = coalesce(p_changes->>'banner', banner),
    nudge_hour = case when p_changes ? 'nudge_hour' then (p_changes->>'nudge_hour')::smallint else nudge_hour end,
    started_on = coalesce(started_on, p_changes->>'started_on'),
    checklist_done = case when p_changes ? 'checklist_tick' then array(
      select distinct i from unnest(checklist_done || array(select jsonb_array_elements_text(p_changes->'checklist_tick'))) i order by i
    ) else checklist_done end,
    checklist_dismissed_at = case
      when p_changes->'checklist_dismissed' = 'true'::jsonb then coalesce(checklist_dismissed_at, now())
      when p_changes->'checklist_dismissed' = 'false'::jsonb then null
      else checklist_dismissed_at end
  where user_id = v_user
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.update_onboarding(jsonb) from public, anon;
grant execute on function public.update_onboarding(jsonb) to authenticated;

-- ---- The new order: notifications before the first log ---------------------------------------
-- Setup now runs season, tabs, notifications (phones only), first_log, then 'finish': the
-- phone's "Finish on your laptop" card, or the computer's QR code for the phone. 'finish' is a
-- stored step of its own so a reopen lands back on it. Rows stored at 'notifications' by the
-- old order (where it came after the first log) are moved forward by the screens: a computer,
-- which has no notifications step, goes on to first_log, or to finish once it has logged.
alter table public.onboarding drop constraint onboarding_step_check;
alter table public.onboarding add constraint onboarding_step_check
  check (step in ('season', 'tabs', 'notifications', 'first_log', 'finish', 'done'));

-- Latest definition: 20261212170000_onboarding. The first entry was seen: when (the first time
-- only) and by which path. A user on the first-log step moves past it, to finish. Nobody else
-- moves: not back from finish or done, and not forward from an earlier step, which would skip
-- a phone's notifications step unseen (the first-log screen finds the entry when they reach
-- it, and offers to go on).
create or replace function public.record_first_log(p_path text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_row public.onboarding;
begin
  if v_user is null then
    raise exception 'record_first_log: no user' using errcode = '42501';
  end if;
  insert into public.onboarding (user_id) values (v_user) on conflict (user_id) do nothing;
  update public.onboarding set
    path = p_path,
    first_log_at = coalesce(first_log_at, now()),
    step = case when step = 'first_log' then 'finish' else step end
  where user_id = v_user
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.record_first_log(text) from public, anon;
grant execute on function public.record_first_log(text) to authenticated;

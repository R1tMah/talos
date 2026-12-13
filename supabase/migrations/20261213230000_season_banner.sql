-- Season moves out of blocking onboarding into a post-first-log banner on the TALOS page.
--
--   season_banner_dismissed_at: stamped when the user dismisses the CREATE YOUR SEASON banner.
--   onboarding_step_check keeps 'season' valid for any in-flight rows (the screens route 'season'
--   straight to 'tabs'). onboarding_events adds 'season_banner' while keeping 'season_created'
--   and 'season_written' (still logged when the user creates a season from the banner).
--
-- Not logged for Undo, like the rest of onboarding (20261212170000_onboarding).

alter table public.onboarding
  add column season_banner_dismissed_at timestamptz;

grant update (season_banner_dismissed_at) on public.onboarding to authenticated;

alter table public.onboarding_events drop constraint onboarding_events_name_check;
alter table public.onboarding_events add constraint onboarding_events_name_check
  check (name in ('install_page_viewed', 'signed_up', 'intent_chosen', 'season_created', 'season_written',
    'season_banner', 'tabs_set', 'first_log', 'notifications', 'second_path_banner', 'quick_log_redirect'));

-- Latest definition: 20261213180000_onboarding_intent, plus one key:
--   season_banner_dismissed: true stamps season_banner_dismissed_at (once), false clears it.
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
    if v_key not in (
      'step', 'path', 'tabs', 'banner', 'nudge_hour', 'started_on', 'checklist_tick',
      'checklist_dismissed', 'intents', 'intent_other', 'season_banner_dismissed'
    ) then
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
  if p_changes ? 'season_banner_dismissed' and jsonb_typeof(p_changes->'season_banner_dismissed') <> 'boolean' then
    return jsonb_build_object('status', 'invalid', 'detail', 'season_banner_dismissed must be true or false.');
  end if;
  if p_changes ? 'intents' and (jsonb_typeof(p_changes->'intents') <> 'array' or jsonb_array_length(p_changes->'intents') = 0 or exists (
    select 1 from jsonb_array_elements(p_changes->'intents') t
    where jsonb_typeof(t) <> 'string' or t #>> '{}' not in ('shape', 'job', 'journal', 'habits', 'other')
  )) then
    return jsonb_build_object('status', 'invalid', 'detail', 'Pick at least one reason.');
  end if;
  if p_changes ? 'intent_other' and jsonb_typeof(p_changes->'intent_other') not in ('null', 'string') then
    return jsonb_build_object('status', 'invalid', 'detail', 'intent_other must be text, or null.');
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
      else checklist_dismissed_at end,
    season_banner_dismissed_at = case
      when p_changes->'season_banner_dismissed' = 'true'::jsonb then coalesce(season_banner_dismissed_at, now())
      when p_changes->'season_banner_dismissed' = 'false'::jsonb then null
      else season_banner_dismissed_at end,
    intents = case when p_changes ? 'intents' then array(
      select distinct i from jsonb_array_elements_text(p_changes->'intents') i order by i
    ) else intents end,
    intent_other = case when p_changes ? 'intent_other' then nullif(btrim(p_changes->>'intent_other'), '') else intent_other end
  where user_id = v_user
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.update_onboarding(jsonb) from public, anon;
grant execute on function public.update_onboarding(jsonb) to authenticated;

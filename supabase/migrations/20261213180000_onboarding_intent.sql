-- Onboarding asks "What brings you here?" first: one multi-select screen, step 'intent', before
-- the season. The answers pre-check tabs on the tab step and pick the first-log examples, and
-- they're logged (intent_chosen) because they show what people come to Talos for.
--
--   intents: the keys picked, sorted, at least one once the screen is done. 'other' is
--     "Something else".
--   intent_other: what was typed for "Something else", trimmed; null when nothing was. Never
--     copied into the event.
--
-- New users start at 'intent' (the column default and provision_user). Nobody who exists is
-- moved: a row at 'season' or later is mid-onboarding or done, and stays where it is, with no
-- intents (the tab step then starts from Long Term, as before).
--
-- Not logged for Undo, like the rest of onboarding (20261212170000_onboarding).

alter table public.onboarding
  add column intents text[] not null default '{}'
    check (intents <@ array['shape', 'job', 'journal', 'habits', 'other']),
  add column intent_other text check (char_length(intent_other) <= 500);

-- Written only through update_onboarding; the direct grant matches the table's other columns.
grant update (intents, intent_other) on public.onboarding to authenticated;

alter table public.onboarding drop constraint onboarding_step_check;
alter table public.onboarding add constraint onboarding_step_check
  check (step in ('intent', 'season', 'tabs', 'notifications', 'first_log', 'finish', 'done'));
alter table public.onboarding alter column step set default 'intent';

alter table public.onboarding_events drop constraint onboarding_events_name_check;
alter table public.onboarding_events add constraint onboarding_events_name_check
  check (name in ('install_page_viewed', 'signed_up', 'intent_chosen', 'season_created', 'season_written', 'tabs_set',
    'first_log', 'notifications', 'second_path_banner', 'quick_log_redirect'));

-- Latest definition: 20261213120000_onboarding_devices, plus two keys:
--   intents: a non-empty list of the keys above; stored sorted, without repeats.
--   intent_other: text or null; trimmed, and blank stores null.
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
    if v_key not in ('step', 'path', 'tabs', 'banner', 'nudge_hour', 'started_on', 'checklist_tick', 'checklist_dismissed', 'intents', 'intent_other') then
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

-- Latest definition: 20261213130000_watch_no_defaults, with a new user's onboarding row at
-- 'intent' instead of 'season' and nothing else changed.
create or replace function public.provision_user(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new boolean;
  v_plans jsonb;
begin
  if p_user is null then
    raise exception 'provision_user: no user' using errcode = '22004';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('provision_user:' || p_user::text, 0));

  insert into public.settings (user_id) values (p_user) on conflict do nothing;
  v_new := found;
  insert into public.push_settings (user_id) values (p_user) on conflict do nothing;
  insert into public.inbox_scan (user_id) values (p_user) on conflict do nothing;
  insert into public.weekly_email (user_id) values (p_user) on conflict do nothing;
  insert into public.mock_settings (user_id) values (p_user) on conflict do nothing;
  insert into public.home_cards (user_id) values (p_user) on conflict do nothing;
  insert into public.about_edits (user_id) values (p_user) on conflict do nothing;
  -- Switches: all off, all on for the owner. Never turned back on or off here once they exist.
  insert into public.user_features (user_id, feature, enabled)
  select p_user, f, public.is_owner_user(p_user) from unnest(public.feature_names()) f
  on conflict do nothing;
  insert into public.onboarding (user_id, step, done_at)
  select p_user, 'done', now() where public.is_owner_user(p_user)
  union all
  select p_user, 'intent', null where not public.is_owner_user(p_user)
  on conflict do nothing;

  if not v_new then
    return jsonb_build_object('status', 'skipped');
  end if;

  insert into public.spend_categories (user_id, name, key, position) values
    (p_user, 'Food & drink', 'food', 1), (p_user, 'Groceries', 'groceries', 2), (p_user, 'Transport', 'transport', 3),
    (p_user, 'Shopping', 'shopping', 4), (p_user, 'Entertainment', 'entertainment', 5), (p_user, 'School', 'school', 6),
    (p_user, 'Health', 'health', 7), (p_user, 'Other', 'other', 8);

  insert into public.application_statuses (user_id, name, key, position) values
    (p_user, 'Applied', 'applied', 1), (p_user, 'OA Stage', 'oa', 2), (p_user, 'Interview', 'interview', 3),
    (p_user, 'Offer', 'offer', 4), (p_user, 'Rejected', 'rejected', 5);

  insert into public.experience_categories (user_id, name, position) values
    (p_user, 'Books', 1), (p_user, 'Podcasts', 2), (p_user, 'Movies & TV', 3), (p_user, 'Music', 4),
    (p_user, 'Restaurants & Dining', 5), (p_user, 'Travel Experiences', 6), (p_user, 'Physical Hobbies', 7),
    (p_user, 'Wellness Routines', 8), (p_user, 'Career Strategies', 9), (p_user, 'Financial Vehicles', 10);

  insert into public.exercises (user_id, name, aliases) values
    (p_user, 'Incline dumbbell bench (strict)', array['bench', 'incline bench', 'incline dumbbell bench', 'incline db bench', 'db bench']),
    (p_user, 'Chest fly',                       array['fly', 'flys', 'flies', 'cable fly', 'cable chest fly', 'machine chest fly', 'machine fly', 'pec fly']),
    (p_user, 'Shoulder press',                  array['shoulder presses', 'ohp', 'overhead press']),
    (p_user, 'Lateral raise',                   array['lateral raises', 'lat raise', 'lat raises', 'laterals', 'side raises']),
    (p_user, 'Tricep pushdown',                 array['tricep pushdowns', 'triceps pushdown', 'pushdown', 'pushdowns']),
    (p_user, 'Lat pulldown',                    array['lat pulldowns', 'pulldown', 'pulldowns']),
    (p_user, 'T-bar row',                       array['t bar row', 'tbar row', 't-bar rows', 't bar rows']),
    (p_user, 'Row',                             array['rows', 'cable row', 'machine row', 'seated row']),
    (p_user, 'Rear delt fly (one arm, isolated)', array['rear delt fly', 'rear delt flys', 'rear delts', 'reverse fly']),
    (p_user, 'Hammer curl',                     array['hammer curls']),
    (p_user, 'Bicep curl',                      array['bicep curls', 'biceps curl', 'curl', 'curls']),
    (p_user, 'Hack squat',                      array['hack squats']),
    (p_user, 'Calf extension',                  array['calf extensions', 'calf raise', 'calf raises', 'calves']),
    (p_user, 'Leg curl',                        array['leg curls', 'hamstring curl', 'hamstring curls']),
    (p_user, 'Leg extension',                   array['leg extensions']),
    (p_user, 'Hanging leg raise',               array['hanging leg raises', 'leg raise', 'leg raises']),
    (p_user, 'Machine crunch',                  array['machine crunches', 'crunch', 'crunches', 'ab crunch']);

  insert into public.plans (user_id, name) values (p_user, 'Push'), (p_user, 'Pull'), (p_user, 'Legs + abs');

  insert into public.plan_exercises (user_id, plan_id, exercise_id, position)
  select p_user, p.id, e.id, x.pos
  from (values
    ('Push', 'Incline dumbbell bench (strict)', 1), ('Push', 'Chest fly', 2), ('Push', 'Shoulder press', 3),
    ('Push', 'Lateral raise', 4), ('Push', 'Tricep pushdown', 5),
    ('Pull', 'Lat pulldown', 1), ('Pull', 'T-bar row', 2), ('Pull', 'Row', 3),
    ('Pull', 'Rear delt fly (one arm, isolated)', 4), ('Pull', 'Hammer curl', 5), ('Pull', 'Bicep curl', 6),
    ('Legs + abs', 'Hack squat', 1), ('Legs + abs', 'Calf extension', 2), ('Legs + abs', 'Leg curl', 3),
    ('Legs + abs', 'Leg extension', 4), ('Legs + abs', 'Hanging leg raise', 5), ('Legs + abs', 'Machine crunch', 6)
  ) as x(plan, exercise, pos)
  join public.plans p on p.user_id = p_user and p.name = x.plan
  join public.exercises e on e.user_id = p_user and e.name = x.exercise;

  insert into public.eod_questions (user_id, position, prompt, target) values
    (p_user, 0, 'Work journal: what got done, learned, or decided today?', 'journal'),
    (p_user, 1, 'Personal journal: what''s on your mind?', 'personal'),
    (p_user, 2, 'Any cash or Venmo spending today?', 'spending');

  return jsonb_build_object('status', 'saved');
end;
$$;

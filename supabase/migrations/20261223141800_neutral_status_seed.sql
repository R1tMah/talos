-- New accounts start with profession-neutral application statuses. Existing accounts keep
-- theirs: provision_user seeds lists only for a user it is creating (v_new), so nobody's
-- current statuses, labels or applications change.
--
-- A migration of its own because it rewrites provision_user (sign-up provisioning): it can be
-- held back without holding back 20261223141700_opportunity_foundation, which it needs.
--
-- Same as 20261214220000_archivable_weight_nutrition.sql, apart from the status seed (marked).

create or replace function public.provision_user(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new boolean;
begin
  if p_user is null then
    raise exception 'provision_user: no user' using errcode = '22004';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('provision_user:' || p_user::text, 0));

  insert into public.settings (user_id, archived_tabs) values (p_user, array['chess', 'journal', 'content']) on conflict do nothing;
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

  -- Changed: 'Assessment' where 'OA Stage' was (same key, so code that writes 'OA Stage' lands
  -- on it), and three closed statuses with their closure reasons.
  insert into public.application_statuses (user_id, name, key, position) values
    (p_user, 'Applied', 'applied', 1), (p_user, 'Assessment', 'oa', 2), (p_user, 'Interview', 'interview', 3),
    (p_user, 'Offer', 'offer', 4), (p_user, 'Rejected', 'rejected', 5), (p_user, 'Withdrawn', null, 6),
    (p_user, 'No response', null, 7), (p_user, 'Accepted', null, 8);

  insert into public.application_status_stages (user_id, status_id, stage, closure_reason)
  select p_user, s.id, 'closed', x.reason
  from (values ('Withdrawn', 'withdrawn'), ('No response', 'no_response'), ('Accepted', 'accepted')) as x(name, reason)
  join public.application_statuses s on s.user_id = p_user and s.name = x.name and s.deleted_at is null;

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
    (p_user, 0, 'Personal journal: what''s on your mind?', 'personal'),
    (p_user, 1, 'Any cash or Venmo spending today?', 'spending');

  return jsonb_build_object('status', 'saved');
end;
$$;


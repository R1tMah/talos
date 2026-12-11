-- Onboarding on the server: where each user is in onboarding (public.onboarding), what they did
-- on the way (public.onboarding_events), and who may sign up at all (public.invites). Until
-- now the onboarding screens kept their state in the browser (lib/onboarding/
-- localOnboardingStore.ts), so it didn't follow a user to a second device.
--
-- Not logged for Undo: like set_feature, these are the account's progress and settings, not
-- entries, so none of these tables is in undoable_table().
--
-- Invite-only is enforced by Supabase Auth: public.before_user_created is a "before user
-- created" auth hook, which refuses an email with no invite. It does nothing until the owner
-- turns it on in the dashboard (Authentication > Hooks). check_invite is only the screen's
-- courtesy check, so a refused person is told before a code is sent.

-- ---- Where each user is ---------------------------------------------------------------------
-- 'install' and 'signup' happen signed out, so they're never stored.
create table public.onboarding (
  user_id uuid primary key default public.default_user_id() references auth.users(id),
  step text not null default 'season' check (step in ('season', 'tabs', 'first_log', 'notifications', 'done')),
  path text check (path in ('chat', 'connector')),
  tabs text[] not null default '{}' check (cardinality(tabs) <= 30),
  first_log_at timestamptz,
  -- The "nothing logged yet today" push, at this hour in the user's timezone. Null: none.
  nudge_hour smallint check (nudge_hour between 0 and 23),
  banner text not null default 'unseen' check (banner in ('unseen', 'shown', 'dismissed')),
  started_at timestamptz not null default now(),
  done_at timestamptz
);

alter table public.onboarding enable row level security;
revoke all on public.onboarding from anon, authenticated;
grant select on public.onboarding to authenticated;
grant insert (user_id) on public.onboarding to authenticated;
grant update (step, path, tabs, first_log_at, nudge_hour, banner, done_at) on public.onboarding to authenticated;
create policy own_read on public.onboarding for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on public.onboarding for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on public.onboarding for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Changes the caller's onboarding: any of step, path, tabs, banner and nudge_hour. The checks
-- on the table refuse a bad value. Reaching 'done' stamps done_at once. Security invoker, so
-- RLS keeps it to the caller's own row; the insert covers a user from before provisioning
-- made the row.
create function public.update_onboarding(p_changes jsonb)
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
    if v_key not in ('step', 'path', 'tabs', 'banner', 'nudge_hour') then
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

  insert into public.onboarding (user_id) values (v_user) on conflict (user_id) do nothing;
  update public.onboarding set
    step = coalesce(p_changes->>'step', step),
    done_at = case when p_changes->>'step' = 'done' then coalesce(done_at, now()) else done_at end,
    path = coalesce(p_changes->>'path', path),
    tabs = case when p_changes ? 'tabs' then array(select jsonb_array_elements_text(p_changes->'tabs')) else tabs end,
    banner = coalesce(p_changes->>'banner', banner),
    nudge_hour = case when p_changes ? 'nudge_hour' then (p_changes->>'nudge_hour')::smallint else nudge_hour end
  where user_id = v_user
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.update_onboarding(jsonb) from public, anon;
grant execute on function public.update_onboarding(jsonb) to authenticated;

-- The first entry was seen: when (the first time only) and by which path. Moves a user still
-- before notifications on to it, and never anyone back from it or from done.
create function public.record_first_log(p_path text)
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
    step = case when step in ('season', 'tabs', 'first_log') then 'notifications' else step end
  where user_id = v_user
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.record_first_log(text) from public, anon;
grant execute on function public.record_first_log(text) to authenticated;

-- ---- What happened on the way ---------------------------------------------------------------
-- Append-only. user_id is null only for install_page_viewed, which happens signed out; that is
-- why this one table's user_id may be null. Only the owner reads them.
create table public.onboarding_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  name text not null check (name in ('install_page_viewed', 'signed_up', 'season_created', 'tabs_set',
    'first_log', 'notifications', 'second_path_banner')),
  value jsonb check (value is null or (jsonb_typeof(value) = 'object' and octet_length(value::text) <= 2000)),
  created_at timestamptz not null default now(),
  check (user_id is not null or name = 'install_page_viewed')
);
create index onboarding_events_user_id on public.onboarding_events (user_id, created_at);

alter table public.onboarding_events enable row level security;
revoke all on public.onboarding_events from anon, authenticated;
grant insert (user_id, name, value) on public.onboarding_events to anon, authenticated;
grant select on public.onboarding_events to authenticated;
create policy owner_read on public.onboarding_events for select to authenticated using ((select public.is_owner()));
create policy own_insert on public.onboarding_events for insert to authenticated with check (user_id = (select auth.uid()));
create policy signed_out_insert on public.onboarding_events for insert to anon
  with check (user_id is null and name = 'install_page_viewed');

create function public.log_onboarding_event(p_name text, p_value jsonb default null)
returns void
language sql
set search_path = ''
as $$
  insert into public.onboarding_events (user_id, name, value) values (auth.uid(), p_name, p_value)
$$;

revoke execute on function public.log_onboarding_event(text, jsonb) from public;
grant execute on function public.log_onboarding_event(text, jsonb) to anon, authenticated;

-- ---- Who may sign up ------------------------------------------------------------------------
-- The owner's list. user_id is who invited (the owner). An email is invited once, whoever
-- invited it, so its unique index isn't per user. The code is for a friend signing up with
-- another address than the one invited: typed on the signup screen, it moves the invite to the
-- typed email (check_invite). Soft-deleted when the owner removes one.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  email text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  code text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  invited_at timestamptz not null default now(),
  used_at timestamptz,
  deleted_at timestamptz
);
create unique index invites_email on public.invites (email) where deleted_at is null;
create unique index invites_code on public.invites (code);
create index invites_user_id on public.invites (user_id);

alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
grant select on public.invites to authenticated;
grant insert (user_id, email) on public.invites to authenticated;
grant update (deleted_at) on public.invites to authenticated;
create policy owner_read on public.invites for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_owner()));
create policy owner_insert on public.invites for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_owner()));
create policy owner_update on public.invites for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_owner()))
  with check (user_id = (select auth.uid()) and (select public.is_owner()));

create function public.add_invite(p_email text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_row public.invites;
begin
  if not coalesce(public.is_owner(), false) then
    return jsonb_build_object('status', 'refused', 'detail', 'Only the owner invites.');
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('status', 'invalid', 'detail', 'That email doesn''t look right.');
  end if;
  if exists (select 1 from public.invites where email = v_email and deleted_at is null) then
    return jsonb_build_object('status', 'unchanged', 'detail', 'Already invited.');
  end if;
  insert into public.invites (email) values (v_email) returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.add_invite(text) from public, anon;
grant execute on function public.add_invite(text) to authenticated;

create function public.remove_invite(p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  update public.invites set deleted_at = now() where id = p_id and deleted_at is null;
  return jsonb_build_object('status', case when found then 'saved' else 'not_found' end);
end;
$$;

revoke execute on function public.remove_invite(uuid) from public, anon;
grant execute on function public.remove_invite(uuid) to authenticated;

-- Signed out, before a code is sent: may this email sign in or up? 'invited' or 'not_invited',
-- nothing else, the same answer for "invited" and "already has an account" (the screen is sign
-- in too). A typed code for an invite nobody has signed up with moves that invite to this email.
-- Security definer: it reads invites and auth.users, which no session can. One indexed lookup
-- each, so it stays cheap behind Supabase's API rate limits.
create function public.check_invite(p_email text, p_code text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_code text := upper(nullif(btrim(p_code), ''));
begin
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return 'not_invited';
  end if;
  if exists (select 1 from public.invites where email = v_email and deleted_at is null)
     or exists (select 1 from auth.users where lower(email) = v_email) then
    return 'invited';
  end if;
  if v_code is not null then
    update public.invites set email = v_email
    where code = v_code and used_at is null and deleted_at is null;
    if found then
      return 'invited';
    end if;
  end if;
  return 'not_invited';
end;
$$;

revoke execute on function public.check_invite(text, text) from public;
grant execute on function public.check_invite(text, text) to anon, authenticated;

-- Supabase Auth's "before user created" hook: runs before any new account (email code or
-- Google), and refuses one whose email has no invite. Marks the invite used. Called by Auth as
-- supabase_auth_admin; nobody else may call it.
create function public.before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(event->'user'->>'email'));
begin
  update public.invites set used_at = coalesce(used_at, now())
  where email = v_email and deleted_at is null;
  if found then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Talos is invite-only for now.'));
end;
$$;

revoke execute on function public.before_user_created(jsonb) from public, anon, authenticated, service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created(jsonb) to supabase_auth_admin;

-- ---- The nudge: a fourth push kind ----------------------------------------------------------
alter table public.push_log drop constraint push_log_kind_check;
alter table public.push_log add constraint push_log_kind_check check (kind in ('overdue', 'digest', 'chess', 'nudge'));

-- ---- Provisioning ---------------------------------------------------------------------------
-- Latest definition: 20261212110000_user_features, plus the onboarding row. It goes in before
-- the "already provisioned" return, like the switches. The owner starts done.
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
  select p_user, 'season', null where not public.is_owner_user(p_user)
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

  insert into public.watch_sources (user_id, kind, title, position, every_minutes, config) values
    (p_user, 'transit', 'Green Line B', 0, 15, '{
      "route": "Green-B",
      "timezone": "America/New_York",
      "switch_at": "12:00",
      "before_switch": {"label": "To Government Center", "board_stop": "Packard''s Corner", "destination": "Government Center"},
      "after_switch": {"label": "To Boston College", "board_stop": "Government Center", "destination": "Boston College"},
      "departures_shown": 3,
      "show_alerts_for": "Green-B",
      "manual_flip_toggle": true,
      "cache_seconds": 20
    }'),
    (p_user, 'weather', 'Weather', 1, 30, '{"place": "Allston", "lat": 42.3519, "lon": -71.1252, "timezone": "America/New_York"}'),
    (p_user, 'espn_team', 'Trail Blazers', 2, 30, '{"sport": "basketball", "league": "nba", "team": "por"}'),
    (p_user, 'espn_news', 'NFL', 3, 60, '{"sport": "football", "league": "nfl", "limit": 15}'),
    (p_user, 'headlines', 'Tech', 4, 60, '{"hn": true, "feeds": [], "limit": 15}'),
    (p_user, 'jobs', 'New-grad jobs', 5, 240, '{"categories": ["Software", "Software Engineering", "AI/ML/Data"], "locations": [], "exclude": []}');

  insert into public.eod_questions (user_id, position, prompt, target) values
    (p_user, 0, 'Work journal: what got done, learned, or decided today?', 'journal'),
    (p_user, 1, 'Personal journal: what''s on your mind?', 'personal'),
    (p_user, 2, 'Any cash or Venmo spending today?', 'spending');

  return jsonb_build_object('status', 'saved');
end;
$$;

-- Everyone who exists: the owner is done; anyone else who already has an entry is done too
-- (they were using Talos before onboarding existed); the rest start at the season step.
insert into public.onboarding (user_id, step, done_at)
select u.id,
  case when done then 'done' else 'season' end,
  case when done then now() end
from auth.users u
cross join lateral (
  select public.is_owner_user(u.id)
    or exists (select 1 from public.weights where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.food_log where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.leetcode_log where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.runs where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.applications where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.callbacks where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.notes where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.spending where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.subscriptions where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.life_experiences where user_id = u.id and deleted_at is null)
    or exists (select 1 from public.workout_log where user_id = u.id and deleted_at is null) as done
) d
on conflict do nothing;

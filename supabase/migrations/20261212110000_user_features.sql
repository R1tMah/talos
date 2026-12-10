-- Multi-user, phase 3, part 2: per-user feature switches, instead of "is this the owner".
--
-- public.user_features holds one row per user and feature: google (Gmail Inbox scan, Calendar,
-- the weekly email and letter emails), plaid (Finances and its bank sync), portfolio (the
-- owner's own website) and custom_tools (the connector's tool builder). The app checks the
-- switch before it does any of these, on the server; lib/features has the TypeScript side.
--
-- Who turns a switch on:
--   google, plaid: the user, with set_feature(). Each still needs the user's own Google
--     sign-in or Plaid Link afterwards, so turning it on grants nothing by itself.
--   portfolio, custom_tools: only ever on for the owner. The portfolio is the owner's site
--     (one set of credentials on the server) and a custom tool runs as service_role. A
--     trigger refuses them for anyone else, whoever writes: set_feature, the service key, a
--     migration.
-- A user reads their own switches (RLS) and writes them only through set_feature().
--
-- Chess isn't a switch: it's on when settings.chess_username is set (a chess.com username
-- is all it needs). The owner's is the one lib/chess.ts had hardcoded.
--
-- Provisioning gives a new user every switch off, the owner every switch on, and the backfill
-- at the bottom does the same for everyone who exists. It never changes a switch that's there.

-- The owner's id, as is_owner() has it, for code that names a user rather than the caller.
create function public.is_owner_user(p_user uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_user is not distinct from '440421a2-aa8b-4990-875e-f1433dd8be01'::uuid
$$;

revoke execute on function public.is_owner_user(uuid) from public, anon, authenticated;

-- The switches, in Settings' order. Owner-only: feature_owner_only().
create function public.feature_names()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['google', 'plaid', 'portfolio', 'custom_tools']
$$;

create function public.feature_owner_only(p_feature text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_feature in ('portfolio', 'custom_tools')
$$;

create table public.user_features (
  user_id uuid not null default public.default_user_id() references auth.users(id),
  feature text not null check (feature = any (public.feature_names())),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, feature)
);

alter table public.user_features enable row level security;
revoke all on public.user_features from anon, authenticated;
grant select on public.user_features to authenticated;
create policy own_read on public.user_features for select to authenticated using (user_id = (select auth.uid()));

create function public.user_features_owner_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.enabled and public.feature_owner_only(new.feature) and not public.is_owner_user(new.user_id) then
    raise exception '% is only for the owner', new.feature using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.user_features_owner_only() from public, anon, authenticated;

create trigger user_features_owner_only before insert or update on public.user_features
for each row execute function public.user_features_owner_only();

-- Turns one of the caller's switches on or off. Security definer, as the table takes no
-- writes from a session, so it names the caller in every row. Not logged for Undo: like
-- connecting Google, it's a setting of the account, not an entry.
create function public.set_feature(p_feature text, p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_row public.user_features;
begin
  if v_user is null then
    raise exception 'set_feature: no user' using errcode = '42501';
  end if;
  if p_feature is null or not (p_feature = any (public.feature_names())) or p_on is null then
    return jsonb_build_object('status', 'invalid', 'detail', 'Unknown feature.');
  end if;
  if p_on and public.feature_owner_only(p_feature) and not public.is_owner_user(v_user) then
    return jsonb_build_object('status', 'refused', 'detail', 'That feature is only for the owner.');
  end if;
  insert into public.user_features (user_id, feature, enabled, updated_at)
  values (v_user, p_feature, p_on, now())
  on conflict (user_id, feature) do update set enabled = excluded.enabled, updated_at = excluded.updated_at
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'feature', v_row.feature, 'enabled', v_row.enabled);
end;
$$;

revoke execute on function public.set_feature(text, boolean) from public, anon;
grant execute on function public.set_feature(text, boolean) to authenticated;

-- Whether one of the caller's switches is on. Security invoker: RLS shows only theirs.
create function public.feature_on(p_feature text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select f.enabled from public.user_features f
                   where f.user_id = (select auth.uid()) and f.feature = p_feature), false)
$$;

revoke execute on function public.feature_on(text) from public, anon;
grant execute on function public.feature_on(text) to authenticated, service_role;

-- For the security definer functions below, which name the user.
create function public.user_feature_on(p_user uuid, p_feature text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select f.enabled from public.user_features f where f.user_id = p_user and f.feature = p_feature), false)
$$;

revoke execute on function public.user_feature_on(uuid, text) from public, anon, authenticated;

-- ---- Chess: the user's own chess.com username -------------------------------------------------
-- chess.com usernames are 3 to 25 letters, digits, _ or -. Null: chess is off.
alter table public.settings add column chess_username text
  constraint settings_chess_username_check check (chess_username ~ '^[A-Za-z0-9_-]{3,25}$');

update public.settings set chess_username = 'ChessM12326' where public.is_owner_user(user_id);

-- Latest definition: 20261211100100_user_scoped_functions. Adds chess_username ('' turns
-- chess off).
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
  v_chess text := nullif(btrim(p_changes->>'chess_username'), '');
begin
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in ('rest_seconds', 'context_blurb', 'confidence_threshold', 'timezone', 'eod_from_hour', 'chess_username') then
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
  if v_chess is not null and v_chess !~ '^[A-Za-z0-9_-]{3,25}$' then
    return jsonb_build_object('status', 'invalid', 'detail', 'A chess.com username is 3 to 25 letters, digits, _ or -.');
  end if;

  select * into v_before from public.settings where user_id = (select public.default_user_id()) for update;

  update public.settings set
    rest_seconds = coalesce((p_changes->>'rest_seconds')::int, rest_seconds),
    context_blurb = case when p_changes ? 'context_blurb' then nullif(p_changes->>'context_blurb', '') else context_blurb end,
    confidence_threshold = coalesce((p_changes->>'confidence_threshold')::numeric, confidence_threshold),
    timezone = coalesce(p_changes->>'timezone', timezone),
    eod_from_hour = coalesce((v_hour::numeric)::smallint, eod_from_hour),
    chess_username = case when p_changes ? 'chess_username' then v_chess else chess_username end
  where user_id = (select public.default_user_id())
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'settings', null, to_jsonb(v_before), to_jsonb(v_row));

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', null);
end;
$function$;

-- ---- Google and Plaid status: the switch, not is_owner() --------------------------------------
-- Latest definitions: 20261211100100_user_scoped_functions.
CREATE OR REPLACE FUNCTION public.google_status()
 RETURNS TABLE(email text, scope text, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select g.email, g.scope, g.updated_at from public.google_auth g
  where g.user_id = (select auth.uid()) and public.user_feature_on(g.user_id, 'google')
$function$;

CREATE OR REPLACE FUNCTION public.plaid_status()
 RETURNS TABLE(id uuid, env text, kind text, institution_name text, status text, error_code text, last_synced_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.env, p.kind, p.institution_name, p.status, p.error_code, p.last_synced_at
  from public.plaid_items p
  where p.user_id = (select auth.uid()) and public.user_feature_on(p.user_id, 'plaid')
  order by p.created_at
$function$;

-- ---- Crons that only ping: ping when someone with Google on has work ------------------------
-- Latest definition: 20261211120000_service_scope. /api/inbox/scan scans each user whose scan
-- and Google are both on.
create or replace function public.inbox_scan_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.inbox_scan s where s.enabled and public.user_feature_on(s.user_id, 'google')) then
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
$$;

-- Latest definition: 20261211120000_service_scope. An opened letter is emailed through its
-- writer's own Gmail, so only for a user with Google on (the owner only, before).
create or replace function public.future_letters_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  -- Nothing to do: no request.
  if not exists (
    select 1 from public.future_letters
    where (opened_at is null and deliver_at <= now())
       or (opened_at is not null and emailed_at is null and public.user_feature_on(user_id, 'google'))
  ) and not exists (
    select 1 from public.future_letter_ids where deleted_at is not null and pictures_removed_at is null
  ) then
    return null;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'watch_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'watch_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := replace(v_url, '/api/watch/refresh', '/api/letters/deliver'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

-- ---- Provisioning ---------------------------------------------------------------------------
-- Latest definition: 20261211120000_service_scope, plus the switches. They go in before the
-- "already provisioned" return, so calling it again for an existing user adds them.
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

-- Everyone who already exists: the owner gets every switch on, anyone else every switch off.
select public.provision_user(id) from auth.users;

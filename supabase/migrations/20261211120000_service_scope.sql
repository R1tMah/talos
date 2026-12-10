-- Multi-user phase 2, part 1 of 2: what the service-key paths need to act for one user.
-- Additive: everything here works with the owner fallback still in default_user_id(), so it can
-- go up before the app that uses it. 20261211130000_no_owner_fallback.sql removes the fallback.
--
-- The app now acts *as* a user (a JWT it signs for them, utils/supabase/userClient.ts), so RLS
-- and auth.uid() scope every table and function, as they do for the user's own session. What
-- stays on the service key is listed in .builder/progress.md; this migration covers its needs:
--  * the extension maps a token to its user before it can act as them;
--  * new users get their single-row tables and starting lists (provision_user);
--  * the database's own crons (finance_snapshot, inbox_scan_tick) don't assume one user.

-- ---- Extension tokens: which user a token belongs to ---------------------------------------
-- The service role could read only (id, token_hash, revoked_at). The token's user is who the
-- request then acts as.
grant select (user_id) on public.extension_tokens to service_role;

-- ---- New users: their own rows to start from ----------------------------------------------
-- The single-row tables every screen reads with .eq("id", 1), and the lists the app expects
-- to be non-empty. The lists copy what the migrations seeded for the owner (not the owner's
-- current rows, which are personal): 20261208160000 (spend categories), 20261208180000
-- (application statuses, experience categories), 20261012015650 (exercises and plans),
-- 20261023042818 (Watch sources; the 'prep' card was retired in 20261107010000) and
-- 20261106230000 (end-of-day questions).
--
-- Exactly once: the single rows are inserted if missing, every time; the lists only by the call
-- that created the user's settings row, so a user who later empties a list doesn't get it back.
-- An advisory lock per user makes two calls at once take turns.
--
-- Security definer: it runs from the auth.users trigger, with no user signed in, so it names
-- the user in every row and touches no one else's. Not callable from the API.
create function public.provision_user(p_user uuid)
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

revoke execute on function public.provision_user(uuid) from public, anon, authenticated, service_role;

create function public.provision_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.provision_user(new.id);
  return new;
end;
$$;

revoke execute on function public.provision_new_user() from public, anon, authenticated, service_role;

create trigger provision_new_user after insert on auth.users
for each row execute function public.provision_new_user();

-- Everyone who already exists. The owner has every row already, so for them this is a no-op.
select public.provision_user(id) from auth.users;

-- ---- finance_snapshot: every user, one at a time --------------------------------------------
-- pg_cron calls it with no user. Each user's snapshot is its own block, so one that fails (a
-- missing settings row, say) is reported and the rest still run. Otherwise the body is the
-- latest definition (20261211100100_user_scoped_functions.sql) per user.
create or replace function public.finance_snapshot()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_day date;
  v_checking numeric;
  v_vanguard numeric;
begin
  -- Security definer, so RLS doesn't apply: every read names the user.
  for v_user in
    select distinct u.user_id from (
      select c.user_id from public.checking_balances c where c.deleted_at is null
      union all
      select h.user_id from public.vanguard_holdings h where h.deleted_at is null
    ) u
  loop
    begin
      select (now() at time zone s.timezone - interval '4 hours')::date into v_day from public.settings s where s.user_id = v_user;
      if v_day is null then
        raise exception 'no settings row';
      end if;

      select balance into v_checking from public.checking_balances
      where user_id = v_user and deleted_at is null order by logical_date desc, created_at desc limit 1;

      select sum(value) into v_vanguard from public.vanguard_holdings where user_id = v_user and deleted_at is null;

      if v_checking is null and v_vanguard is null then
        continue;
      end if;

      insert into public.net_worth_snapshots (user_id, snapshot_date, checking, vanguard, total)
      values (v_user, v_day, v_checking, v_vanguard, coalesce(v_checking, 0) + coalesce(v_vanguard, 0))
      on conflict (user_id, snapshot_date) do update
      set checking = excluded.checking, vanguard = excluded.vanguard, total = excluded.total, created_at = now();
    exception when others then
      raise warning 'finance_snapshot for %: %', v_user, sqlerrm;
    end;
  end loop;
end;
$$;

-- ---- inbox_scan_tick: anyone's scan on ------------------------------------------------------
-- It only decides whether to ping the app; /api/inbox/scan decides whose inbox to read (the
-- owner's only, until Gmail is per user). Latest definition: 20261211100100.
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
  if not exists (select 1 from public.inbox_scan where enabled) then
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

-- ---- Scheduled reminders: for a named user ------------------------------------------------
-- pg_cron has no user, so the one-argument version only worked through the owner fallback.
-- This one names the user in every row. The old one stays until the next migration moves the
-- cron jobs over and drops it. Otherwise the body is the latest definition (20261211100100).
create function public.add_scheduled_reminder(p_body text, p_user uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_day date;
  v_row public.reminders;
  v_action uuid;
begin
  if p_user is null then
    raise exception 'add_scheduled_reminder: no user' using errcode = '22004';
  end if;
  -- Today's logical date in the user's timezone (4am rule).
  select (now() at time zone s.timezone - interval '4 hours')::date into v_day from public.settings s where s.user_id = p_user;

  if exists (select 1 from public.reminders where user_id = p_user and body = p_body and done_at is null and deleted_at is null) then
    return jsonb_build_object('status', 'skipped');
  end if;

  insert into public.reminders (user_id, noted_date, body, due_date) values (p_user, v_day, p_body, v_day) returning * into v_row;
  insert into public.actions (user_id, tool, table_name, row_id, before, after)
  values (p_user, 'schedule', 'reminders', v_row.id, null, to_jsonb(v_row)) returning id into v_action;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.add_scheduled_reminder(text, uuid) from public, anon, authenticated;
grant execute on function public.add_scheduled_reminder(text, uuid) to service_role;

-- ---- future_letters_tick: only the owner's letters are emailed ------------------------------
-- /api/letters/deliver opens everyone's due letters, but emails through the owner's Gmail, so
-- only the owner's letters ever get emailed_at (until phase 3). Without this, another user's
-- opened letter would ping the app every 15 minutes forever. Latest definition: 20261127100000.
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
       or (opened_at is not null and emailed_at is null and user_id = '440421a2-aa8b-4990-875e-f1433dd8be01'::uuid)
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

-- Beta spending cap: every Claude API call is billed to the owner's key, so each other user
-- gets a dollar cap per day and per month (lib/claude/callClaude.ts checks it before each call).
--
-- public.api_caps has at most one row per user, written only by the owner (Settings > Users):
-- no row means the default caps ($2 a day, $20 a month); a row's null means no cap of that
-- kind. The owner has no row and is never capped. Not part of Undo: it's a setting, and the
-- owner changes it back the same way.
--
-- Prices stay in the app (lib/claude/PRICES.ts), the one place they're kept. api_budget()
-- returns token sums, grouped finely enough for the app to price them exactly: by model, by
-- whether the call's prompt was over the model's long-prompt threshold (passed in from
-- PRICES), and by whether it was today.

create table public.api_caps (
  user_id uuid primary key default public.default_user_id() references auth.users(id),
  daily_usd numeric(10, 2) check (daily_usd >= 0),
  monthly_usd numeric(10, 2) check (monthly_usd >= 0),
  updated_at timestamptz not null default now()
);

alter table public.api_caps enable row level security;
revoke all on public.api_caps from anon, authenticated;
grant select on public.api_caps to authenticated;
create policy own_or_owner_read on public.api_caps for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_owner()));

-- A month of one user's calls, summed per check.
create index api_usage_user_created on public.api_usage (user_id, created_at);

-- Sets a user's caps; null is no cap. Security definer because the owner writes another user's
-- row and users have no write grant at all: the owner check is the guard, and the write names
-- p_user. (A security-invoker function with an owner-only RLS write policy would do the same,
-- but would also need insert/update grants that a user could then try directly.)
create function public.set_api_caps(p_user uuid, p_daily numeric, p_monthly numeric)
returns public.api_caps
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.api_caps;
begin
  if not public.is_owner() then
    raise exception 'only the owner can set spending caps' using errcode = '42501';
  end if;
  if public.is_owner_user(p_user) then
    raise exception 'the owner is never capped' using errcode = '22023';
  end if;
  insert into public.api_caps (user_id, daily_usd, monthly_usd)
  values (p_user, p_daily, p_monthly)
  on conflict (user_id) do update
    set daily_usd = excluded.daily_usd, monthly_usd = excluded.monthly_usd, updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.set_api_caps(uuid, numeric, numeric) from public, anon;
grant execute on function public.set_api_caps(uuid, numeric, numeric) to authenticated;

-- One user's caps and their Claude usage this month, for the check before a call and for
-- Settings. The day is the user's logical day (from 4am in their timezone, as user_today());
-- the month is the calendar month of that day, also from 4am. p_user defaults to the caller
-- (a session, or a server client acting as the user); only the owner may name someone else.
-- Security definer to read the owner flag and, for the owner, other users' rows.
--
-- Returns { user_id, owner, timezone, custom, daily_cap, monthly_cap, day_start, day_end, month_start,
-- month_end, usage: [{ model, long, today, calls, input_tokens, output_tokens,
-- cache_creation_input_tokens, cache_read_input_tokens }] }. Caps are null for no cap.
create function public.api_budget(p_user uuid default null, p_long_above jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
  v_owner boolean;
  v_tz text;
  v_today date;
  v_month date;
  v_day_start timestamptz;
  v_month_start timestamptz;
  v_caps public.api_caps;
  v_usage jsonb;
begin
  if v_user is null then
    raise exception 'no user' using errcode = '42501';
  end if;
  if v_user is distinct from auth.uid() and not public.is_owner() then
    raise exception 'only the owner can read another user''s budget' using errcode = '42501';
  end if;
  v_owner := public.is_owner_user(v_user);

  select s.timezone into v_tz from public.settings s where s.user_id = v_user;
  v_tz := coalesce(v_tz, 'America/New_York');
  v_today := (now() at time zone v_tz - interval '4 hours')::date;
  v_month := date_trunc('month', v_today)::date;
  v_day_start := (v_today + time '04:00') at time zone v_tz;
  v_month_start := (v_month + time '04:00') at time zone v_tz;

  select * into v_caps from public.api_caps c where c.user_id = v_user;

  select coalesce(jsonb_agg(jsonb_build_object(
      'model', g.model, 'long', g.long, 'today', g.today, 'calls', g.calls,
      'input_tokens', g.input_tokens, 'output_tokens', g.output_tokens,
      'cache_creation_input_tokens', g.cache_creation_input_tokens, 'cache_read_input_tokens', g.cache_read_input_tokens)), '[]'::jsonb)
    into v_usage
  from (
    select au.model,
      coalesce(au.input_tokens + au.cache_creation_input_tokens + au.cache_read_input_tokens > (p_long_above ->> au.model)::bigint, false) as long,
      au.created_at >= v_day_start as today,
      count(*) as calls,
      sum(au.input_tokens) as input_tokens, sum(au.output_tokens) as output_tokens,
      sum(au.cache_creation_input_tokens) as cache_creation_input_tokens, sum(au.cache_read_input_tokens) as cache_read_input_tokens
    from public.api_usage au
    where au.user_id = v_user and au.created_at >= v_month_start
    group by 1, 2, 3
  ) g;

  return jsonb_build_object(
    'user_id', v_user,
    'owner', v_owner,
    'timezone', v_tz,
    'custom', v_caps.user_id is not null,
    'daily_cap', case when v_owner then null when v_caps.user_id is not null then v_caps.daily_usd else 2 end,
    'monthly_cap', case when v_owner then null when v_caps.user_id is not null then v_caps.monthly_usd else 20 end,
    'day_start', v_day_start,
    'day_end', ((v_today + 1) + time '04:00') at time zone v_tz,
    'month_start', v_month_start,
    'month_end', ((v_month + interval '1 month')::date + time '04:00') at time zone v_tz,
    'usage', v_usage);
end;
$$;

revoke execute on function public.api_budget(uuid, jsonb) from public, anon;
grant execute on function public.api_budget(uuid, jsonb) to authenticated, service_role;

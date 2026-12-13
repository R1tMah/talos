-- No-AI mode: the owner can switch Claude off for one user, to test whether Talos keeps someone
-- logging with no model at all. With it off, the app makes no Claude call for that user and
-- sends nothing they write to Anthropic: chat answers from its rules alone ("Quick log"), and
-- the connector, the label scan, food estimates and Inbox updates are refused and hidden.
--
-- The flag is account_access.ai_enabled, not a user_features switch. account_access is already
-- the owner's per-user admin row: written only by the owner's functions, read by the user (so
-- the app can adapt) and read on every session, connector request and token exchange
-- (lib/access/accountAccess.ts), with an unreadable row refused for everyone but the owner. No
-- row already means "nothing restricted", which is what AI on is. user_features, by contrast,
-- are switches a user flips (set_feature) and that start off, the opposite default.
--
-- An invite carries the setting to signup: invites.ai_enabled (default true), applied by a
-- trigger on auth.users when the account is made, so onboarding starts in no-AI mode.
--
-- api_budget() returns ai_enabled, so the check before every Claude call (lib/claude/
-- assertUnderCap.ts) costs no extra read. Not part of Undo: the owner flips it back.

alter table public.account_access add column ai_enabled boolean not null default true;

-- Latest definition: 20261212150000_account_access. The owner's AI is never switched off either:
-- an owner with no AI couldn't use the features they're testing others without.
create or replace function public.account_access_not_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.disabled_at is not null and public.is_owner_user(new.user_id) then
    raise exception 'the owner''s account can''t be disabled' using errcode = '42501';
  end if;
  if not new.ai_enabled and public.is_owner_user(new.user_id) then
    raise exception 'the owner''s AI can''t be switched off' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Turns a user's AI on or off. Security definer like set_account_disabled: the owner writes
-- another user's row and users have no write grant, so the owner check is the guard.
create function public.set_user_ai(p_user uuid, p_on boolean)
returns public.account_access
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.account_access;
begin
  if not public.is_owner() then
    raise exception 'only the owner can switch a user''s AI' using errcode = '42501';
  end if;
  if p_user is null or p_on is null then
    raise exception 'set_user_ai: user and on/off are required' using errcode = '22004';
  end if;
  insert into public.account_access (user_id, ai_enabled)
  values (p_user, p_on)
  on conflict (user_id) do update set ai_enabled = excluded.ai_enabled, updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.set_user_ai(uuid, boolean) from public, anon;
grant execute on function public.set_user_ai(uuid, boolean) to authenticated;

-- ---- Invites --------------------------------------------------------------------------------
alter table public.invites add column ai_enabled boolean not null default true;
grant insert (ai_enabled) on public.invites to authenticated;

-- Latest definition: 20261212170000_onboarding. Adds the AI setting the person starts with.
drop function public.add_invite(text);
create function public.add_invite(p_email text, p_ai_enabled boolean default true)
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
  insert into public.invites (email, ai_enabled) values (v_email, coalesce(p_ai_enabled, true)) returning * into v_row;
  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row));
end;
$$;

revoke execute on function public.add_invite(text, boolean) from public, anon;
grant execute on function public.add_invite(text, boolean) to authenticated;

-- A new account invited with AI off starts with it off. The invite is found by email, as
-- before_user_created finds it (check_invite has already moved a code's invite to the email
-- used). Its own trigger rather than a line in provision_user, so this branch doesn't redefine
-- that function alongside others that do. An account with no such invite gets no row: AI on.
create function public.invite_ai_to_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner_user(new.id) and exists (
    select 1 from public.invites i
    where i.email = lower(btrim(new.email)) and i.deleted_at is null and not i.ai_enabled
  ) then
    insert into public.account_access (user_id, ai_enabled) values (new.id, false)
    on conflict (user_id) do update set ai_enabled = false, updated_at = now();
  end if;
  return new;
end;
$$;

revoke execute on function public.invite_ai_to_account() from public, anon, authenticated, service_role;

create trigger invite_ai_to_account after insert on auth.users
for each row execute function public.invite_ai_to_account();

-- ---- Chat's redirect, counted ---------------------------------------------------------------
-- Quick log's "Use the + button to log that" reply, one row each, with the tab it pointed to
-- (never the message).
alter table public.onboarding_events drop constraint onboarding_events_name_check;
alter table public.onboarding_events add constraint onboarding_events_name_check check (name in (
  'install_page_viewed', 'signed_up', 'season_created', 'season_written', 'tabs_set', 'first_log', 'notifications',
  'second_path_banner', 'quick_log_redirect'));

-- ---- api_budget: and whether the user's AI is on --------------------------------------------
-- Latest definition: 20261213100000_api_caps. Adds ai_enabled (true for the owner, and for a
-- user with no account_access row).
create or replace function public.api_budget(p_user uuid default null, p_long_above jsonb default '{}')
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
  v_ai boolean;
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
  select a.ai_enabled into v_ai from public.account_access a where a.user_id = v_user;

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
    'usage', v_usage,
    'ai_enabled', v_owner or coalesce(v_ai, true));
end;
$$;

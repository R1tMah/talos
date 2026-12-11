-- Beta cut-off: the owner can cut a user off in one place (Settings > Users), and undo it.
--
-- public.account_access has at most one row per user, written only by the owner:
--   tokens_revoked_at: connector tokens (OAuth access and refresh tokens) and Chrome extension
--     tokens issued before it are refused. OAuth tokens are stateless (lib/oauth), so this time
--     is the only way to kill one before it expires. The app itself stays usable.
--   disabled_at: the account is paused. Every API route that goes through the session refuses
--     the user at once, without waiting for their JWT to expire; crons skip them; the connector
--     and extension refuse them. The app also bans the auth user (Supabase admin ban_duration),
--     so their session can't be refreshed and they can't sign in again.
-- No row means neither. A user reads their own row (so the app can say "your account is
-- paused"), the owner reads every row, and writes go only through revoke_user_tokens() and
-- set_account_disabled(). Not part of Undo: Re-enable is the undo.

create table public.account_access (
  user_id uuid primary key default public.default_user_id() references auth.users(id),
  disabled_at timestamptz,
  tokens_revoked_at timestamptz,
  reason text check (char_length(reason) <= 500),
  updated_at timestamptz not null default now()
);

alter table public.account_access enable row level security;
revoke all on public.account_access from anon, authenticated;
grant select on public.account_access to authenticated;
create policy own_or_owner_read on public.account_access for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_owner()));

-- Whoever writes (the functions below, the service key, a migration), the owner's own account
-- is never disabled: that would lock out the only person who can re-enable it. Security
-- definer only to call is_owner_user(), which isn't granted to authenticated.
create function public.account_access_not_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.disabled_at is not null and public.is_owner_user(new.user_id) then
    raise exception 'the owner''s account can''t be disabled' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.account_access_not_owner() from public, anon, authenticated;

create trigger account_access_not_owner before insert or update on public.account_access
  for each row execute function public.account_access_not_owner();

-- Revokes every connector and extension token the user has now: OAuth tokens by the time,
-- extension tokens by marking them revoked, as Settings > Extension does, so the user sees
-- them gone. Security definer, because the owner writes another user's rows: the owner check
-- is the guard, and every write names p_user.
create function public.revoke_user_tokens(p_user uuid)
returns public.account_access
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.account_access;
begin
  if not public.is_owner() then
    raise exception 'only the owner can revoke tokens' using errcode = '42501';
  end if;
  insert into public.account_access (user_id, tokens_revoked_at)
  values (p_user, now())
  on conflict (user_id) do update set tokens_revoked_at = now(), updated_at = now()
  returning * into v_row;
  update public.extension_tokens set revoked_at = now() where user_id = p_user and revoked_at is null;
  return v_row;
end;
$$;

revoke execute on function public.revoke_user_tokens(uuid) from public, anon;
grant execute on function public.revoke_user_tokens(uuid) to authenticated;

-- Disables (and revokes the tokens of) or re-enables an account. Re-enabling leaves
-- tokens_revoked_at alone: tokens from before stay dead, and the user signs in to the
-- connector again. The auth ban is set by the app (it needs the admin API). Security definer
-- for the same reason as revoke_user_tokens.
create function public.set_account_disabled(p_user uuid, p_disabled boolean, p_reason text default null)
returns public.account_access
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.account_access;
begin
  if not public.is_owner() then
    raise exception 'only the owner can disable an account' using errcode = '42501';
  end if;
  if p_disabled then
    insert into public.account_access (user_id, disabled_at, tokens_revoked_at, reason)
    values (p_user, now(), now(), nullif(trim(p_reason), ''))
    on conflict (user_id) do update
      set disabled_at = now(), tokens_revoked_at = now(), reason = excluded.reason, updated_at = now()
    returning * into v_row;
    update public.extension_tokens set revoked_at = now() where user_id = p_user and revoked_at is null;
  else
    update public.account_access set disabled_at = null, reason = null, updated_at = now()
    where user_id = p_user
    returning * into v_row;
  end if;
  return v_row;
end;
$$;

revoke execute on function public.set_account_disabled(uuid, boolean, text) from public, anon;
grant execute on function public.set_account_disabled(uuid, boolean, text) to authenticated;

-- Settings > Users: every account, its access row, when it was last active (signed in or
-- logged anything) and its Claude API tokens since p_since by model, priced in the app
-- (lib/apiUsage.ts). Security definer, to read auth.users and every user's rows: it refuses
-- anyone but the owner.
create function public.owner_user_overview(p_since timestamptz)
returns table (
  user_id uuid,
  email text,
  joined_at timestamptz,
  last_active_at timestamptz,
  disabled_at timestamptz,
  tokens_revoked_at timestamptz,
  reason text,
  usage jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'only the owner can list users' using errcode = '42501';
  end if;
  return query
  select
    u.id,
    u.email::text,
    u.created_at,
    greatest(u.last_sign_in_at, (select max(a.created_at) from public.actions a where a.user_id = u.id)),
    acc.disabled_at,
    acc.tokens_revoked_at,
    acc.reason,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'model', m.model, 'calls', m.calls, 'input_tokens', m.input_tokens, 'output_tokens', m.output_tokens,
        'cache_creation_input_tokens', m.cache_creation_input_tokens, 'cache_read_input_tokens', m.cache_read_input_tokens))
      from (
        select au.model, count(*) as calls, sum(au.input_tokens) as input_tokens, sum(au.output_tokens) as output_tokens,
          sum(au.cache_creation_input_tokens) as cache_creation_input_tokens, sum(au.cache_read_input_tokens) as cache_read_input_tokens
        from public.api_usage au
        where au.user_id = u.id and au.created_at >= p_since
        group by au.model
      ) m
    ), '[]'::jsonb)
  from auth.users u
  left join public.account_access acc on acc.user_id = u.id
  order by u.created_at;
end;
$$;

revoke execute on function public.owner_user_overview(timestamptz) from public, anon;
grant execute on function public.owner_user_overview(timestamptz) to authenticated;

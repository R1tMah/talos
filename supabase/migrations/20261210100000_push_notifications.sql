-- Push notifications (Web Push, to the installed app on the owner's iPhone and desktop
-- Chrome). Three kinds: overdue reminders, repeating every N hours while overdue; a daily
-- digest of the to-apply list; and each chess.com game the owner finishes.
--
-- pg_cron ticks every 5 minutes and the app decides what's due (lib/push/runTick.ts), the
-- same way the weekly email does, with the same Vault secrets. None of these tables are
-- the owner's entries, so Undo doesn't touch them and nothing here logs an actions row.

-- One row: which kinds are on, and when. Times are "HH:MM" in settings.timezone.
create table public.push_settings (
  id int primary key default 1 check (id = 1),
  overdue_on boolean not null default true,
  digest_on boolean not null default true,
  chess_on boolean not null default true,
  repeat_hours int not null default 4 check (repeat_hours between 1 and 24),
  quiet_start text not null default '22:00' check (quiet_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_end text not null default '08:00' check (quiet_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  digest_at text not null default '18:00' check (digest_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- The end time (unix seconds) of the newest chess game already accounted for. Null until
  -- the first tick with chess on, which records the newest game without notifying, so the
  -- owner's history doesn't fire. Set back to null while chess is off, for the same reason.
  chess_since bigint,
  updated_at timestamptz not null default now()
);
insert into public.push_settings default values;

alter table public.push_settings enable row level security;
grant select on public.push_settings to authenticated;
-- The owner changes the settings; only the server moves chess_since.
grant update (overdue_on, digest_on, chess_on, repeat_hours, quiet_start, quiet_end, digest_at, updated_at)
  on public.push_settings to authenticated;
create policy owner_read on public.push_settings for select to authenticated using ((select public.is_owner()));
create policy owner_update on public.push_settings for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- One row per device that said yes. A push service answering 404 or 410 means the device
-- is gone: the server soft-deletes the row. Turning it off on the device does the same.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null check (endpoint ~ '^https://' and length(endpoint) <= 2048),
  p256dh text not null check (btrim(p256dh) <> '' and length(p256dh) <= 512),
  auth text not null check (btrim(auth) <> '' and length(auth) <= 512),
  device text check (length(device) <= 300),  -- the browser's user agent, to tell devices apart
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,  -- the last send the push service accepted
  deleted_at timestamptz
);
create unique index push_subscriptions_endpoint on public.push_subscriptions (endpoint) where deleted_at is null;

alter table public.push_subscriptions enable row level security;
grant select, insert, update on public.push_subscriptions to authenticated;
create policy owner_all on public.push_subscriptions for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- What was sent, so a repeat waits its interval, the digest goes once a day and a chess game
-- is announced once. item_key: a reminder id, the digest's date, a game's URL.
create table public.push_log (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('overdue', 'digest', 'chess')),
  item_key text not null check (btrim(item_key) <> ''),
  sent_at timestamptz not null default now()
);
create index push_log_item on public.push_log (kind, item_key, sent_at desc);

alter table public.push_log enable row level security;
grant select on public.push_log to authenticated;
create policy owner_read on public.push_log for select to authenticated using ((select public.is_owner()));

-- Enable on this device: saves the subscription, or refreshes the keys of the live row with
-- the same endpoint (a browser can hand out new keys for the same endpoint).
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_row public.push_subscriptions;
begin
  update public.push_subscriptions
  set p256dh = p_p256dh, auth = p_auth, device = left(p_device, 300)
  where endpoint = p_endpoint and deleted_at is null
  returning * into v_row;
  if not found then
    insert into public.push_subscriptions (endpoint, p256dh, auth, device)
    values (p_endpoint, p_p256dh, p_auth, left(p_device, 300))
    returning * into v_row;
  end if;
  return jsonb_build_object('status', 'saved', 'id', v_row.id);
end;
$$;

revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- Turn off on this device.
create function public.remove_push_subscription(p_endpoint text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  update public.push_subscriptions set deleted_at = now() where endpoint = p_endpoint and deleted_at is null;
  return jsonb_build_object('status', case when found then 'saved' else 'not_found' end);
end;
$$;

revoke execute on function public.remove_push_subscription(text) from public, anon;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- One tick: ask the app what's due. Null until the Watch secrets are set.
create function public.push_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'watch_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'watch_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := replace(v_url, '/api/watch/refresh', '/api/push/tick'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function public.push_tick() from public, anon, authenticated;

select cron.schedule('push-tick', '*/5 * * * *', 'select public.push_tick()');

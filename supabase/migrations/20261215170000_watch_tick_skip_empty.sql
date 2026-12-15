-- Skip waking /api/watch/refresh when no enabled active user has a scheduled Watch source due.
-- Mirrors refreshWatch's 2-minute slack and disabled-account filter (plus transit exclusion).
create or replace function public.watch_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (
    select 1 from public.watch_sources s
    where s.enabled
      and s.kind in ('espn_team', 'espn_news', 'headlines', 'jobs', 'weather', 'newsletter', 'calendar')
      and (
        s.tried_at is null
        or now() >= s.tried_at + make_interval(mins => s.every_minutes) - interval '2 minutes'
      )
      and not exists (
        select 1 from public.account_access a
        where a.user_id = s.user_id and a.disabled_at is not null
      )
  ) then
    return null;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'watch_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'watch_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function public.watch_tick() from public, anon, authenticated;

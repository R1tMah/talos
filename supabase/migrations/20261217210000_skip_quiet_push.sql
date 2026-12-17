create or replace function public.push_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  candidate record;
  local_time time;
  needs_route boolean := false;
begin
  -- Match the route's union of active devices and chess users. Missing
  -- settings must reach runTick for diagnostics rather than hide an error.
  for candidate in
    with devices as (
      select distinct user_id from public.push_subscriptions where deleted_at is null
    )
    select d.user_id is not null as has_device, s.timezone, p.chess_since,
           p.quiet_start::time as starts, p.quiet_end::time as ends
    from devices d full join public.settings s using (user_id)
    left join public.push_settings p using (user_id)
    left join public.account_access a using (user_id)
    where a.disabled_at is null
      and (d.user_id is not null or s.chess_username is not null)
  loop
    if candidate.timezone is null or candidate.starts is null or candidate.ends is null then
      needs_route := true;
    elsif not candidate.has_device then
      -- runTick clears a disconnected player's baseline before checking quiet hours.
      needs_route := candidate.chess_since is not null;
    else
      begin
        local_time := (now() at time zone candidate.timezone)::time;
        needs_route := case
          when candidate.starts < candidate.ends then
            local_time < candidate.starts or local_time >= candidate.ends
          when candidate.starts > candidate.ends then
            local_time >= candidate.ends and local_time < candidate.starts
          else true
        end;
      exception when invalid_parameter_value then
        needs_route := true;
      end;
    end if;
    exit when needs_route;
  end loop;
  if not needs_route then
    return null;
  end if;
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

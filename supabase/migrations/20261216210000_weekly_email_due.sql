create or replace function public.weekly_email_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  candidate record;
  local_now timestamp;
  due boolean := false;
begin
  -- The route rechecks eligibility and records successful sends. Unsent mail
  -- remains eligible on the next tick, including after a failed HTTP request.
  for candidate in
    select w.send_day, w.send_hour, w.last_sent_on, s.timezone
    from public.weekly_email w
    join public.settings s using (user_id)
    where w.enabled and not exists (
      select 1 from public.account_access a
      where a.user_id = w.user_id and a.disabled_at is not null
    )
  loop
    begin
      local_now := now() at time zone candidate.timezone;
    exception when invalid_parameter_value then
      continue;
    end;
    -- send_hour is constrained to 04–23, so eligible hours always fall
    -- on the same calendar date as the app's 4 AM logical day.
    if extract(dow from local_now) = candidate.send_day
       and extract(hour from local_now) >= candidate.send_hour
       and candidate.last_sent_on is distinct from local_now::date then
      due := true;
      exit;
    end if;
  end loop;
  if not due then
    return null;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'watch_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'watch_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := replace(v_url, '/api/watch/refresh', '/api/email/weekly'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function public.weekly_email_tick() from public, anon, authenticated;

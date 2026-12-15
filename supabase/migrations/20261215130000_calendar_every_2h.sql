-- Slow background Google Calendar refresh from every 5 minutes to every 2 hours (0 */2 * * *).
-- Updates triggered inside Talos (Watch calendar card, Chat add_event, Chat Undo) already call
-- refreshWatch(..., { force: true }) immediately, and opening Watch refreshes stale calendars.
-- Skip the HTTP request altogether when no enabled active account has a source of that kind.
create or replace function public.watch_tick_kind(p_kind text)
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
      and s.kind = p_kind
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
    body := jsonb_build_object('kind', p_kind),
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function public.watch_tick_kind(text) from public, anon, authenticated;

update public.watch_sources
set every_minutes = 120
where kind = 'calendar' and every_minutes < 120;

select cron.schedule('watch-calendar', '0 */2 * * *', $$select public.watch_tick_kind('calendar')$$);

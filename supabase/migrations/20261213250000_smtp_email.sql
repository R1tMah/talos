-- Future letters now email via SMTP to every active user's account email rather than
-- through per-user Gmail OAuth, so future_letters_tick() no longer gates opened letters on
-- user_feature_on(user_id, 'google') (and skips disabled accounts so they don't wake the tick).
-- Latest definition: 20261212110000_user_features.sql.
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
    select 1 from public.future_letters l
    where (l.opened_at is null and l.deliver_at <= now())
       or (
         l.opened_at is not null
         and l.emailed_at is null
         and not exists (
           select 1 from public.account_access a
           where a.user_id = l.user_id and a.disabled_at is not null
         )
       )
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

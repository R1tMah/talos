-- The end-of-season email's schedule. On its own, apart from the table it reads
-- (20261231130000_season_endings.sql), because it sends real email within minutes of reaching prod.
--
-- Risky categories (CLAUDE.md > Staging): 3, a new pg_cron tick that sends email. Nothing else:
-- no shared function rewritten, no policy changed, no rows touched.
--
-- Who gets one, decided in one place (season_end_email_due), which both the tick and
-- /api/email/season-end read, so they can't disagree:
--   - the user's current season (the newest, not deleted) has an end date;
--   - the switch in Settings > Weekly email is on, and the account isn't disabled;
--   - 'first': their logical day (4 AM rule, their timezone) is 1 to 7 days after that end
--     date, it's 9 AM or later there, and for that season and end date no email has gone out
--     and the recap hasn't been seen (someone who already looked back needs no email). The 7-day
--     window keeps a season that ended long ago, or an end date moved far into the past, from
--     emailing about it;
--   - 'nudge': the first went out 7 or more days ago, the recap still hasn't been seen, no nudge
--     has gone out, and it's 9 AM or later there. One nudge, never more.
-- Keyed on the end date: a moved end date has no row yet, so it emails again when it passes.
-- A timezone Postgres doesn't know is skipped rather than failing the whole read.

create function public.season_end_email_due(p_now timestamptz default now())
returns table (user_id uuid, season_id uuid, season_name text, starts_on date, ends_on date, kind text, today date)
language sql
stable
security definer
set search_path = ''
as $$
  with cur as (
    select distinct on (s.user_id) s.user_id, s.id, s.name, s.starts_on, s.ends_on
    from public.seasons s
    where s.deleted_at is null
    order by s.user_id, s.position desc, s.created_at desc
  ),
  candidates as (
    -- The case, not a where clause, guards the conversion: the planner may evaluate select-list
    -- expressions before a filter, and one unknown timezone would fail the read for everyone.
    select c.*,
           case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = st.timezone)
                then p_now at time zone st.timezone end as local_now
    from cur c
    join public.settings st on st.user_id = c.user_id
    join public.weekly_email w on w.user_id = c.user_id
    where c.ends_on is not null
      and w.season_end_email
      and not exists (
        select 1 from public.account_access a
        where a.user_id = c.user_id and a.disabled_at is not null
      )
  ),
  timed as (
    -- Only 9 AM or later ever sends, and then the calendar date is the app's 4 AM logical day.
    select c.*, c.local_now::date as today, extract(hour from c.local_now) >= 9 as after_nine
    from candidates c
    where c.local_now is not null
  )
  select t.user_id, t.id, t.name, t.starts_on, t.ends_on,
         case when e.emailed_at is null then 'first' else 'nudge' end, t.today
  from timed t
  left join public.season_endings e
    on e.user_id = t.user_id and e.season_id = t.id and e.ends_on = t.ends_on and e.deleted_at is null
  where t.after_nine
    and e.recap_seen_at is null
    and (
      (e.emailed_at is null and t.today between t.ends_on + 1 and t.ends_on + 7)
      or (e.emailed_at is not null and e.nudged_at is null and p_now >= e.emailed_at + interval '7 days')
    )
$$;

revoke execute on function public.season_end_email_due(timestamptz) from public, anon, authenticated;
grant execute on function public.season_end_email_due(timestamptz) to service_role;

-- Calls Vercel only when someone is due; the route reads the same list and stamps each send.
create function public.season_end_email_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.season_end_email_due()) then
    return null;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'watch_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'watch_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := replace(v_url, '/api/watch/refresh', '/api/email/season-end'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function public.season_end_email_tick() from public, anon, authenticated;

select cron.schedule('season-end-email', '7-59/15 * * * *', 'select public.season_end_email_tick()');

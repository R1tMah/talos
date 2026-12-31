-- End of season: when the current season's end date passes, TALOS shows a recap once and sends
-- one email (lib/email/seasonEnd.ts). This migration only adds what new code reads; the pg_cron
-- tick that sends the email is in the next migration, on its own.
--
--   season_endings              one row per (season, end date) the end of season has reached:
--                               when its recap was seen, when its email and its one nudge went
--                               out. Keyed on the end date, so moving a season's end date leaves
--                               the old row behind and the new date starts with nothing: the
--                               recap and the email fire again when that date passes. Never holds
--                               any Season text.
--   weekly_email.season_end_email  the user's on/off switch for that email (Settings > Weekly
--                               email), on by default. Every account has its weekly_email row
--                               (provision_user), so no provisioning change is needed.
--
-- Risky categories (CLAUDE.md > Staging): none. A new table, and a new column with a default that
-- no current code writes (prod's WeeklyEmailSettings selects * and updates named columns, so it
-- keeps working). Seeing a recap is not logged as an action: it changes no record of the user's,
-- and Undo bringing a recap back would be noise.

create table public.season_endings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.default_user_id() references auth.users(id),
  season_id uuid not null references public.seasons (id),
  ends_on date not null,
  recap_seen_at timestamptz,
  emailed_at timestamptz,
  nudged_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index season_endings_season_end on public.season_endings (user_id, season_id, ends_on);

alter table public.season_endings enable row level security;
revoke all on public.season_endings from anon, authenticated;
grant select on public.season_endings to authenticated;
-- The user only ever records that a recap was seen; the email columns are the server's (service key).
grant insert (season_id, ends_on, recap_seen_at) on public.season_endings to authenticated;
grant update (recap_seen_at) on public.season_endings to authenticated;
create policy own_rows on public.season_endings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.weekly_email add column season_end_email boolean not null default true;
grant update (season_end_email) on public.weekly_email to authenticated;

-- Marks a season's recap seen for one end date. Security invoker, so RLS keeps it to the user's
-- own seasons and rows. 'not_found' when the season isn't theirs or was deleted.
create function public.mark_season_recap_seen(p_season_id uuid, p_ends_on date)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_ends_on is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not exists (select 1 from public.seasons where id = p_season_id and deleted_at is null) then
    return jsonb_build_object('status', 'not_found');
  end if;
  insert into public.season_endings (season_id, ends_on, recap_seen_at)
  values (p_season_id, p_ends_on, now())
  on conflict (user_id, season_id, ends_on) do update set recap_seen_at = coalesce(public.season_endings.recap_seen_at, excluded.recap_seen_at);
  return jsonb_build_object('status', 'saved');
end;
$$;

revoke execute on function public.mark_season_recap_seen(uuid, date) from public, anon;
grant execute on function public.mark_season_recap_seen(uuid, date) to authenticated;

-- Multi-user phase 2, part 2 of 2: no more owner fallback. Apply it after the app that acts
-- as each user (utils/supabase/userClient.ts) is deployed: before that, the connector, the
-- extension and the crons write with the bare service key and rely on the fallback.
--
-- default_user_id() is every user-owned table's user_id default and the "whose row" of the
-- functions that have no row to go by. It now gives the signed-in user only, so a write with
-- no user fails (user_id is not null) instead of landing as the owner, and a lookup with no
-- user finds nothing. The name stays: 76 column defaults and ~20 functions call it.
create or replace function public.default_user_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select auth.uid()
$$;

-- pg_cron jobs run with no user. The owner's scheduled reminders name them instead
-- (add_scheduled_reminder(text, uuid), 20261211120000). Only jobs that still exist are moved,
-- each keeping its schedule ('sunday-sysdesign-mock' was unscheduled in 20261107010000). Any
-- other job still calling the old function stops the migration rather than breaking quietly.
do $$
declare
  v_schedule text;
begin
  select schedule into v_schedule from cron.job where jobname = 'friday-work-journal';
  if found then
    perform cron.schedule('friday-work-journal', v_schedule,
      $job$select public.add_scheduled_reminder('Update your work journal', '440421a2-aa8b-4990-875e-f1433dd8be01')$job$);
  end if;
  select schedule into v_schedule from cron.job where jobname = 'sunday-sysdesign-mock';
  if found then
    perform cron.schedule('sunday-sysdesign-mock', v_schedule,
      $job$select public.add_scheduled_reminder('System design mock today. Paste the summary into System Design Mocks after.', '440421a2-aa8b-4990-875e-f1433dd8be01')$job$);
  end if;
  if exists (select 1 from cron.job where command like '%add_scheduled_reminder%' and command not like '%440421a2-aa8b-4990-875e-f1433dd8be01%') then
    raise exception 'a cron job still calls add_scheduled_reminder(text): move it to add_scheduled_reminder(text, uuid) first';
  end if;
end;
$$;

drop function public.add_scheduled_reminder(text);

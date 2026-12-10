-- The Friday work-journal reminder: added once, not stacked while it's still open.
-- The function is only for pg_cron (not callable by the app), so this runs as the owner role.
-- pg_cron has no user, so the job names one (20261211120000_service_scope).
reset role;

select pg_temp.ok('the scheduled reminder is added, due today',
  (select public.add_scheduled_reminder('zz test: update your work journal', '440421a2-aa8b-4990-875e-f1433dd8be01')->>'status' = 'saved'));
select pg_temp.ok('it is due on the day it was added',
  (select due_date = noted_date from public.reminders where body = 'zz test: update your work journal'));
select pg_temp.ok('it and its action are the named user''s',
  (select bool_and(r.user_id = '440421a2-aa8b-4990-875e-f1433dd8be01' and a.user_id = r.user_id)
   from public.reminders r join public.actions a on a.row_id = r.id where r.body = 'zz test: update your work journal'));
select pg_temp.ok('while it is still open, the next run adds no second copy',
  (select public.add_scheduled_reminder('zz test: update your work journal', '440421a2-aa8b-4990-875e-f1433dd8be01')->>'status' = 'skipped'));
update public.reminders set done_at = now() where body = 'zz test: update your work journal';
select pg_temp.ok('once done, the next week adds a fresh one',
  (select public.add_scheduled_reminder('zz test: update your work journal', '440421a2-aa8b-4990-875e-f1433dd8be01')->>'status' = 'saved'));
select pg_temp.ok('with no user it refuses',
  pg_temp.err($$select public.add_scheduled_reminder('zz test: nobody', null)$$) = '22004');
select pg_temp.ok('the app cannot call it',
  (select not has_function_privilege('authenticated', 'public.add_scheduled_reminder(text, uuid)', 'execute')));

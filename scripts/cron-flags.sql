-- Run on the intended project as the scheduler owner. Set enabled to true
-- to resume, or narrow the names to test one job. Schedules stay intact.
do $$
declare
  enabled constant boolean := false;
  job record;
begin
  for job in
    select jobid from cron.job
    where active is distinct from enabled and jobname in (
      'finance-snapshot', 'friday-work-journal', 'future-letters',
      'inbox-scan', 'plaid-daily-sync', 'push-tick', 'recurring-reminders', 'season-end-email',
      'watch-calendar', 'watch-refresh', 'weekly-email'
    )
  loop
    perform cron.alter_job(job.jobid, active => enabled);
  end loop;
end $$;

select jobname, active, schedule from cron.job order by jobname;

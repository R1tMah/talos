-- Preserve the active flag on push. Staging has all scheduled work paused.
select cron.alter_job(jobid, schedule => '*/15 * * * *')
from cron.job where jobname = 'push-tick';

select cron.alter_job(jobid, active => false)
from cron.job where jobname in ('watch-calendar', 'watch-refresh');

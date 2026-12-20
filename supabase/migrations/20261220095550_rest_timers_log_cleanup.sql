-- The rest-timers job runs every 5 seconds and logs each run (about 17,000 a day). Keep a
-- day of those logs, cleared nightly.
select cron.schedule('rest-timers-log-cleanup', '37 3 * * *',
  $$delete from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'rest-timers') and end_time < now() - interval '1 day'$$);

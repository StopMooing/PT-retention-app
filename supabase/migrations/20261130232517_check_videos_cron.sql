-- Checks every library exercise video once a week (Monday 3:41 am UTC) and hides any that
-- YouTube no longer serves (functions/check-videos). The key is the public anon key.
select cron.schedule(
  'unfnshd-check-videos',
  '41 3 * * 1',
  $$select net.http_post(
      url := 'https://ksataubrattfspjpftlk.supabase.co/functions/v1/check-videos',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtzYXRhdWJyYXR0ZnNwanBmdGxrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY5MjcxNTksImV4cCI6MjA5MjUwMzE1OX0.Aq_aDRG5Op4lAii5Fk_7Mxe37Stf7MPfAxcU_6GYCSY'),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
  )$$
);

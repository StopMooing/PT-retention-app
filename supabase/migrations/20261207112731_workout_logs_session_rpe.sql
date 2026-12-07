-- How hard a session felt, 1 to 10 (session RPE), from the slider on the finished screen.
-- Older sessions keep their 1 to 5 session_rating; screens read sessionEffort(), which
-- uses session_rpe and falls back to session_rating doubled.
alter table public.workout_logs add column if not exists session_rpe smallint check (session_rpe between 1 and 10);
grant insert (session_rpe), update (session_rpe) on public.workout_logs to authenticated;

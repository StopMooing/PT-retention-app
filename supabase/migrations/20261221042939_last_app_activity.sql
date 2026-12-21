-- Each client's latest day of using the app outside workouts: a daily check-in, a weigh-in
-- or a food log. Feeds "last active" and the client status, so showing up counts.
-- p_before: also the latest such day on or before this date (Insights judges last week too).
-- Runs as the caller, so row security decides which clients anyone can see (none when signed out).
create or replace function public.last_app_activity(p_client_ids uuid[], p_before date default null)
returns table (client_id uuid, last_day date, last_day_before date)
language sql
stable
set search_path to ''
as $$
  select x.client_id, max(x.d) as last_day, max(x.d) filter (where x.d <= p_before) as last_day_before
  from (
    select d.client_id, d.checkin_date as d from public.daily_checkins d where d.client_id = any(p_client_ids)
    union all
    select b.client_id, b.logged_date from public.body_weight_logs b where b.client_id = any(p_client_ids)
    union all
    select f.client_id, f.logged_at from public.food_logs f where f.client_id = any(p_client_ids)
  ) x
  group by x.client_id
$$;


-- Each client's latest finished session in one call (the Clients list and Overview asked
-- once per client before). Security invoker: the caller's own row rules apply.
create or replace function public.last_completed_logs(p_client_ids uuid[])
returns table (client_id uuid, logged_at timestamptz, completed boolean, scheduled_workout_id uuid)
language sql stable security invoker set search_path = ''
as $$
  select distinct on (w.client_id) w.client_id, w.logged_at, w.completed, w.scheduled_workout_id
  from public.workout_logs w
  where w.client_id = any(p_client_ids) and w.completed
  order by w.client_id, w.logged_at desc
$$;
grant execute on function public.last_completed_logs(uuid[]) to authenticated;

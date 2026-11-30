-- private.run_reminders: same as 20261130081815_weekly_recap_push, plus a 7 am push on the
-- days a check-in task is due. Follows the check-in reminders setting.
create or replace function private.run_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- Sessions today, 7 am their time.
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select distinct on (c.user_id) c.user_id, 'workout_reminder',
    'Today: ' || coalesce(pw.name, 'your session'), 'It''s on your plan. Tap to start when you''re ready.',
    '/my-workout?tab=train', lt::date::text
  from public.clients c
  join (select distinct user_id from public.push_subscriptions) ps on ps.user_id = c.user_id
  left join public.notification_settings ns on ns.user_id = c.user_id
  cross join lateral (select now() at time zone coalesce(ns.tz, 'Australia/Adelaide') as lt) t
  join public.scheduled_workouts sw on sw.client_id = c.id and sw.scheduled_date = t.lt::date
  left join public.program_workouts pw on pw.id = sw.program_workout_id
  where c.archived_at is null and extract(hour from t.lt) = 7 and coalesce(ns.workout_reminders, true)
    and not (c.paused_at is not null and (c.pause_until is null or c.pause_until > t.lt::date))
    and not exists (select 1 from public.workout_logs wl where wl.scheduled_workout_id = sw.id and wl.completed)
  order by c.user_id, sw.created_at
  on conflict (user_id, kind, dedupe_key) do nothing;

  -- Weekly check-in due, 6 pm their time.
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select c.user_id, 'checkin_reminder', 'Your weekly check-in is due',
    'Two minutes to tell ' || private.first_name(p.full_name) || ' how the week went.', '/my-workout?tab=home', t.lt::date::text
  from public.clients c
  join (select distinct user_id from public.push_subscriptions) ps on ps.user_id = c.user_id
  join public.profiles p on p.id = c.pt_id
  left join public.notification_settings ns on ns.user_id = c.user_id
  cross join lateral (select now() at time zone coalesce(ns.tz, 'Australia/Adelaide') as lt) t
  cross join lateral (
    select (t.lt::date - max((ci.submitted_at at time zone coalesce(ns.tz, 'Australia/Adelaide'))::date)) as since
    from public.checkins ci where ci.client_id = c.id
  ) last
  where c.archived_at is null and extract(hour from t.lt) = 18 and coalesce(ns.checkin_reminders, true)
    and not (c.paused_at is not null and (c.pause_until is null or c.pause_until > t.lt::date))
    and last.since >= 7 and (last.since - 7) % 3 = 0
  on conflict (user_id, kind, dedupe_key) do nothing;

  -- Coaches, 8 am their time: what is waiting.
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select x.pt_id, 'daily_summary', 'Your clients today',
    concat_ws(', ',
      case when x.replies > 0 then x.replies || case when x.replies = 1 then ' check-in' else ' check-ins' end || ' to reply to' end,
      case when x.msgs > 0 then x.msgs || case when x.msgs = 1 then ' new message' else ' new messages' end end),
    '/dashboard', x.d::text
  from (
    select c.pt_id, t.lt::date as d,
      count(*) filter (where lc.coach_reply is null and lc.id is not null) as replies,
      coalesce(sum((select count(*) from public.coach_messages m where m.client_id = c.id and m.sender_id = c.user_id and m.read_at is null)), 0) as msgs
    from public.clients c
    join (select distinct user_id from public.push_subscriptions) ps on ps.user_id = c.pt_id
    left join public.notification_settings ns on ns.user_id = c.pt_id
    cross join lateral (select now() at time zone coalesce(ns.tz, 'Australia/Adelaide') as lt) t
    left join lateral (select ci.id, ci.coach_reply from public.checkins ci where ci.client_id = c.id order by ci.submitted_at desc limit 1) lc on true
    where c.archived_at is null and extract(hour from t.lt) = 8 and coalesce(ns.daily_summary, true)
    group by c.pt_id, t.lt::date
  ) x
  where x.replies > 0 or x.msgs > 0
  on conflict (user_id, kind, dedupe_key) do nothing;

  -- Weekly recap, Sunday 5 pm their time, only when something happened this week (the
  -- Home card counts the same things: weekRecap in src/client/metrics.js). Uses the
  -- workout reminders setting.
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select x.user_id, 'weekly_recap', 'Your week',
    concat_ws(', ',
      case when x.sessions > 0 then x.sessions || case when x.sessions = 1 then ' session' else ' sessions' end end,
      case when x.bests > 0 then x.bests || case when x.bests = 1 then ' new best' else ' new bests' end end,
      case when x.daily > 0 then x.daily || case when x.daily = 1 then ' daily check-in' else ' daily check-ins' end end)
      || '.' || coalesce(' Next up: ' || x.next_name || ' on ' || trim(to_char(x.next_date, 'FMDay')) || '.', ''),
    '/my-workout?tab=home', x.d::text
  from (
    select c.user_id, t.lt::date as d,
      (select count(*) from public.workout_logs wl where wl.client_id = c.id and wl.completed
         and (wl.logged_at at time zone t.tz)::date between t.lt::date - 6 and t.lt::date) as sessions,
      (select count(distinct pb.exercise_id) from public.personal_bests pb where pb.client_id = c.id and pb.pb_type = '1rm'
         and (pb.achieved_at at time zone t.tz)::date between t.lt::date - 6 and t.lt::date) as bests,
      (select count(*) from public.daily_checkins dc where dc.client_id = c.id
         and dc.checkin_date between t.lt::date - 6 and t.lt::date) as daily,
      nx.name as next_name, nx.scheduled_date as next_date
    from public.clients c
    join (select distinct user_id from public.push_subscriptions) ps on ps.user_id = c.user_id
    left join public.notification_settings ns on ns.user_id = c.user_id
    cross join lateral (select coalesce(ns.tz, 'Australia/Adelaide') as tz, now() at time zone coalesce(ns.tz, 'Australia/Adelaide') as lt) t
    left join lateral (
      select coalesce(pw.name, sv.name, 'your next session') as name, sw.scheduled_date
      from public.scheduled_workouts sw
      left join public.program_workouts pw on pw.id = sw.program_workout_id
      left join public.saved_workouts sv on sv.id = sw.custom_workout_id
      where sw.client_id = c.id and sw.scheduled_date > t.lt::date and sw.scheduled_date <= t.lt::date + 7
        and not exists (select 1 from public.workout_logs wl where wl.scheduled_workout_id = sw.id and wl.completed)
      order by sw.scheduled_date, sw.created_at limit 1
    ) nx on true
    where c.archived_at is null and extract(isodow from t.lt) = 7 and extract(hour from t.lt) = 17
      and coalesce(ns.workout_reminders, true)
      and not (c.paused_at is not null and (c.pause_until is null or c.pause_until > t.lt::date))
  ) x
  where x.sessions > 0 or x.bests > 0 or x.daily > 0
  on conflict (user_id, kind, dedupe_key) do nothing;

  -- Check-in tasks due today (client_tasks), 7 am their time. One push per task.
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select c.user_id, 'task_reminder',
    case ct.kind when 'photos' then 'Progress photos are due today' when 'weigh_in' then 'Weigh-in day' else 'Measurements are due today' end,
    case ct.kind
      when 'photos' then 'Front, side and back, same spot and light as last time. They go straight to ' || private.first_name(p.full_name) || '.'
      when 'weigh_in' then 'First thing in the morning, before you eat or drink. Takes ten seconds.'
      else 'Waist, hips, chest, arm and thigh. Two minutes with a tape measure.' end,
    '/my-workout?tab=progress', ct.id::text || ':' || t.lt::date::text
  from public.client_tasks ct
  join public.clients c on c.id = ct.client_id
  join (select distinct user_id from public.push_subscriptions) ps on ps.user_id = c.user_id
  left join public.profiles p on p.id = c.pt_id
  left join public.notification_settings ns on ns.user_id = c.user_id
  cross join lateral (select now() at time zone coalesce(ns.tz, 'Australia/Adelaide') as lt) t
  where ct.active and c.archived_at is null and extract(hour from t.lt) = 7
    and coalesce(ns.checkin_reminders, true)
    and not (c.paused_at is not null and (c.pause_until is null or c.pause_until > t.lt::date))
    and t.lt::date >= ct.start_date and (t.lt::date - ct.start_date) % ct.every_days = 0
  on conflict (user_id, kind, dedupe_key) do nothing;
end $function$;

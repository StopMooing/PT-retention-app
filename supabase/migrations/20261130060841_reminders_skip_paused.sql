-- Reminders skip clients whose coaching is paused (30 Nov 2026). Same function as before,
-- with one extra line in each client reminder: no "session today" or "check-in due" push
-- while a client is on a break. A pause with no end date lasts until the coach ends it.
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
end $function$;

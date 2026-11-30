-- private.start_queued_programs (hourly): a queued program whose start_date has arrived in
-- the client's time zone becomes the active one; the current one stops (ended_at set) and
-- the client gets a "new block starts today" notification.
create or replace function private.start_queued_programs()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare q record;
begin
  for q in
    select pa.id, pa.client_id, c.user_id, pr.name as program_name
    from public.program_assignments pa
    join public.clients c on c.id = pa.client_id
    left join public.programs pr on pr.id = pa.program_id
    left join public.notification_settings ns on ns.user_id = c.user_id
    where pa.queued and pa.start_date <= (now() at time zone coalesce(ns.tz, 'Australia/Adelaide'))::date
  loop
    update public.program_assignments set is_active = false, ended_at = now() where client_id = q.client_id and is_active;
    update public.program_assignments set is_active = true, queued = false where id = q.id;
    if q.user_id is not null then
      perform private.notify(q.user_id, 'program', 'New block starts today: ' || coalesce(q.program_name, 'your next program'),
        'Your sessions are on the Training tab.', '/my-workout?tab=train', q.id::text);
    end if;
  end loop;
end $function$;

select cron.schedule('unfnshd-start-queued-programs', '5 * * * *', 'select private.start_queued_programs()');

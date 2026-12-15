-- The queued-program notification says "program", like the rest of the app (was "block").
CREATE OR REPLACE FUNCTION private.start_queued_programs()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      perform private.notify(q.user_id, 'program', 'New program starts today: ' || coalesce(q.program_name, 'your next program'),
        'Your sessions are on the Training tab.', '/my-workout?tab=train', q.id::text);
    end if;
  end loop;
end $function$;

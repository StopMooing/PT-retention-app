-- One way to give a client a program, all in one step (nothing half done on a dropped
-- connection). Used by Programs > Assign, the profile's Change and New block.
-- p_source: program to copy (null = a blank block). A program that is already this client's
--   is used as it is, unless p_copy (New block always copies).
-- p_start after p_today: lined up (queued); the hourly job switches it on that day, the
--   current block's end moves to the day before and its sessions from p_start come off.
--   Otherwise it replaces the current block now (ended today) and the current block's
--   sessions from today that aren't done come off.
-- p_sessions: [{"week": n, "day": n, "date": "YYYY-MM-DD"}], matched to the copy's days.
-- Returns {"program_id", "assignment_id", "queued"}.
create or replace function public.assign_block(
  p_client uuid, p_source uuid, p_name text, p_start date, p_end date, p_today date,
  p_sessions jsonb default '[]'::jsonb, p_copy boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  src record;
  prog uuid;
  cur record;
  queued boolean := p_start > p_today;
  asg uuid;
  clear_from date;
begin
  if me is null or not exists (select 1 from public.clients c where c.id = p_client and c.pt_id = me) then
    raise exception 'not_your_client' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception 'bad_dates';
  end if;

  if p_source is null then
    insert into public.programs (name, created_by, client_id, is_on_demand, kind)
    values (coalesce(nullif(btrim(p_name), ''), 'New block'), me, p_client, false, 'program')
    returning id into prog;
  else
    select id, client_id into src from public.programs where id = p_source;
    if not found then raise exception 'not_found'; end if;
    if src.client_id = p_client and not p_copy then
      prog := src.id;
    else
      prog := public.copy_program_for_client(p_source, p_client);
    end if;
    if nullif(btrim(p_name), '') is not null then
      update public.programs set name = btrim(p_name) where id = prog;
    end if;
  end if;

  select pa.id, pa.program_id into cur
    from public.program_assignments pa
   where pa.client_id = p_client and pa.is_active
   order by pa.start_date desc limit 1;

  if queued then
    insert into public.program_assignments (client_id, program_id, assigned_by, start_date, end_date, is_active, queued)
    values (p_client, prog, me, p_start, p_end, false, true)
    returning id into asg;
    if cur.id is not null then
      update public.program_assignments
         set end_date = greatest(start_date, p_start - 1)
       where id = cur.id and (end_date is null or end_date >= p_start);
    end if;
    clear_from := p_start;
  else
    update public.program_assignments set is_active = false, ended_at = now()
     where client_id = p_client and is_active;
    insert into public.program_assignments (client_id, program_id, assigned_by, start_date, end_date, is_active, queued)
    values (p_client, prog, me, p_start, p_end, true, false)
    returning id into asg;
    clear_from := p_today;
  end if;

  if cur.program_id is not null and cur.program_id <> prog then
    delete from public.scheduled_workouts s
     using public.program_workouts pw
     where pw.id = s.program_workout_id and pw.program_id = cur.program_id
       and s.client_id = p_client and s.scheduled_date >= clear_from
       and not exists (select 1 from public.workout_logs l where l.scheduled_workout_id = s.id and l.completed);
  end if;

  insert into public.scheduled_workouts (client_id, program_workout_id, scheduled_date, created_by)
  select p_client, pw.id, (x->>'date')::date, me
    from jsonb_array_elements(coalesce(p_sessions, '[]'::jsonb)) x
    join public.program_workouts pw
      on pw.program_id = prog
     and pw.day_number = (x->>'day')::int
     and coalesce(pw.week_number, 1) = coalesce((x->>'week')::int, 1)
   where not exists (
     select 1 from public.scheduled_workouts e
      where e.client_id = p_client and e.program_workout_id = pw.id and e.scheduled_date = (x->>'date')::date);

  return jsonb_build_object('program_id', prog, 'assignment_id', asg, 'queued', queued);
end;
$function$;

grant execute on function public.assign_block(uuid, uuid, text, date, date, date, jsonb, boolean) to authenticated;
revoke execute on function public.assign_block(uuid, uuid, text, date, date, date, jsonb, boolean) from anon, public;

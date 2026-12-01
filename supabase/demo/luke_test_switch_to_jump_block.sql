-- Luke Test: finish the switch from "8-Week Push Pull Legs Upper Lower" to "8-Week Jump Block (6 days)".
-- Paste into the Supabase SQL Editor and Run. Only touches the Luke Test client.
begin;

-- 1. End the old program and start the new one now (the hourly job would do this anyway).
update public.program_assignments
   set is_active = false, ended_at = now()
 where id = '5ae4f1cd-a2bb-447f-8223-e9b0ef1cf1c7' and is_active;

update public.program_assignments
   set is_active = true, queued = false
 where client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and program_id = '97f7b065-abf0-42db-bf80-f3ad1a92ea77' and queued;

-- 2. Take the old program's sessions off the calendar from today on (done sessions stay).
delete from public.scheduled_workouts s
 using public.program_workouts pw
 where pw.id = s.program_workout_id
   and pw.program_id = 'cf15a398-792e-432c-9aca-1f8673da0553'
   and s.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and s.scheduled_date >= '2026-12-01'
   and not exists (select 1 from public.workout_logs l where l.scheduled_workout_id = s.id and l.completed);

-- Check: one active program, the Jump Block, and no old sessions ahead.
select p.name, pa.is_active, pa.queued,
       (select count(*) from public.scheduled_workouts s join public.program_workouts pw on pw.id = s.program_workout_id
         where pw.program_id = 'cf15a398-792e-432c-9aca-1f8673da0553' and s.client_id = pa.client_id and s.scheduled_date >= '2026-12-01') as old_sessions_ahead
  from public.program_assignments pa join public.programs p on p.id = pa.program_id
 where pa.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62' and (pa.is_active or pa.queued);

commit;

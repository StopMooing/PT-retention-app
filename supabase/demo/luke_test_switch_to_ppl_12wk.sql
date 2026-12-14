-- Luke Test: switch from the "8-Week Jump Block (6 days)" to the "12-Week Push Pull Legs Upper
-- Lower" (added 14 Dec 2026). Paste into the Supabase SQL Editor and Run; the "destructive
-- operations" warning is expected. Only touches the Luke Test client. Safe to run more than once.
-- Replaces luke_test_switch_to_jump_block.sql (its leftover sessions are cleared here too).
begin;

-- 1. The new block is the active one, the Jump Block is ended (the hourly job does the same
--    once it has run; after that these two lines change nothing).
update public.program_assignments
   set is_active = false, ended_at = coalesce(ended_at, now())
 where client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62' and is_active
   and program_id <> (select id from public.programs where client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62' and name = '12-Week Push Pull Legs Upper Lower');

update public.program_assignments
   set is_active = true, queued = false
 where client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and program_id = (select id from public.programs where client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62' and name = '12-Week Push Pull Legs Upper Lower');

-- 2. Every session of the Jump Block and the old 8-Week Push Pull Legs Upper Lower that was
--    never finished comes off the calendar. Finished sessions stay in the history.
delete from public.scheduled_workouts s
 using public.program_workouts pw
 where pw.id = s.program_workout_id
   and pw.program_id in ('97f7b065-abf0-42db-bf80-f3ad1a92ea77', 'cf15a398-792e-432c-9aca-1f8673da0553')
   and s.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and not exists (select 1 from public.workout_logs l where l.scheduled_workout_id = s.id and l.completed);

commit;

-- Check: one active program (the 12-week block), 60 sessions, nothing left from the old ones.
select p.name, pa.is_active, pa.queued,
       (select count(*) from public.scheduled_workouts s join public.program_workouts pw on pw.id = s.program_workout_id
         where pw.program_id = p.id and s.client_id = pa.client_id) as sessions_on_calendar
  from public.program_assignments pa join public.programs p on p.id = pa.program_id
 where pa.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
 order by pa.is_active desc, p.name;

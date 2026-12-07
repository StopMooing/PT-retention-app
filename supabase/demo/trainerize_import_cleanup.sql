-- Clean-up after moving Luke's Trainerize clients into UNFNSHD (7 Dec 2026).
-- Paste into the Supabase SQL Editor and Run. The "destructive operations" warning is expected.
-- 1. Takes out the 20 made-up sample clients (only @sample.unfnshd.app addresses), with their
--    logged data, program copies and logins. Luke Test, Luke MV, Jane and the 36 imported
--    clients are not touched.
-- 2. Removes 124 empty "Other workouts" programs the import made by mistake. Only ones with
--    no sessions and no logs go; the 13 that hold real workouts stay.
begin;

create temp table sample_programs on commit drop as
  select p.id from public.programs p
  join public.clients c on c.id = p.client_id
  where c.pt_id = '4e069296-5e11-4be3-9dc9-1e046f734f89' and c.email like '%@sample.unfnshd.app';

delete from public.clients
where pt_id = '4e069296-5e11-4be3-9dc9-1e046f734f89' and email like '%@sample.unfnshd.app';

delete from public.programs where id in (select id from sample_programs);

delete from auth.users where email like '%@sample.unfnshd.app';

delete from public.programs p
where p.name = 'Other workouts'
  and p.description = 'From Trainerize: workouts logged outside a program'
  and p.created_by = '4e069296-5e11-4be3-9dc9-1e046f734f89'
  and not exists (
    select 1 from public.program_workouts pw
    join public.scheduled_workouts sw on sw.program_workout_id = pw.id
    where pw.program_id = p.id)
  and not exists (
    select 1 from public.program_workouts pw
    join public.workout_logs wl on wl.program_workout_id = pw.id
    where pw.program_id = p.id);

commit;

-- After running, this should show 39 clients (36 imported + Luke Test, Luke MV, Jane) and 13:
select (select count(*) from public.clients where pt_id = '4e069296-5e11-4be3-9dc9-1e046f734f89') as luke_clients,
       (select count(*) from public.programs where name = 'Other workouts' and description like 'From Trainerize%') as other_workout_programs;

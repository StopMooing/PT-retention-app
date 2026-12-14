-- Luke Test only: tidy jumps and throws logged before they had their own box (14 Dec 2026).
-- Paste into the Supabase SQL Editor and Run; the "destructive operations" warning is expected.
-- 1. Broad jumps logged as "2.5 kg" become 2.50 m (distance_cm 250) with no weight.
-- 2. Session totals are worked out again without jumps and throws.
-- 3. Lifting bests on jumps and throws (an "estimated max" for a med ball slam) are removed.
-- Box and vertical jumps logged with a number in kg are left as they are until Luke says
-- whether those numbers were inches or centimetres.
begin;

update public.workout_set_logs sl
   set distance_cm = sl.weight_kg * 100, weight_kg = 0
  from public.exercises e
 where e.id = sl.exercise_id and e.name = 'Broad Jump'
   and sl.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and sl.weight_kg > 0 and sl.weight_kg < 5;

with jt as (
  select id from public.exercises
   where name !~* 'jump rope'
     and coalesce(equipment, '') not in ('barbell', 'trap_bar', 'dumbbell', 'kettlebell')
     and (equipment = 'medicine_ball' or name ~* 'medicine ball'
          or name ~* '\m(jumps?|hops?|bounds?|throws?|slams?|toss|chest pass)\M')
)
update public.workout_logs l
   set total_volume_kg = coalesce((
     select sum(coalesce(sl.weight_kg, 0) * coalesce(sl.reps_completed, 0))
       from public.workout_set_logs sl
      where sl.workout_log_id = l.id and sl.exercise_id not in (select id from jt)), 0)
 where l.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and exists (select 1 from public.workout_set_logs sl where sl.workout_log_id = l.id and sl.exercise_id in (select id from jt));

delete from public.personal_bests pb
 using public.exercises e
 where e.id = pb.exercise_id and pb.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and e.name !~* 'jump rope'
   and coalesce(e.equipment, '') not in ('barbell', 'trap_bar', 'dumbbell', 'kettlebell')
   and (e.equipment = 'medicine_ball' or e.name ~* 'medicine ball'
        or e.name ~* '\m(jumps?|hops?|bounds?|throws?|slams?|toss|chest pass)\M');

commit;

-- Check: today's Pull total without the jumps and throws, and the broad jumps in metres.
select l.logged_at::date as day, l.total_volume_kg from public.workout_logs l
 where l.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62' order by l.logged_at desc limit 3;

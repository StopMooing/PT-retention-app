-- Luke Test only: box and vertical jumps logged in the kg box were inches (Luke, 14 Dec 2026).
-- They become heights in centimetres (1 inch = 2.54 cm) with no weight. Run after
-- luke_test_jumps_tidy_2026-12-14.sql (either order works). The "destructive operations"
-- warning is expected.
begin;

update public.workout_set_logs sl
   set distance_cm = round(sl.weight_kg * 2.54, 1), weight_kg = 0
  from public.exercises e
 where e.id = sl.exercise_id and e.name in ('Box Jump', 'Vertical Jump')
   and sl.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62'
   and sl.weight_kg > 0;

commit;

-- Check: box jumps 76.2 and 91.4 cm, vertical jumps 30.5 cm.
select e.name, sl.distance_cm, sl.weight_kg, sl.logged_at::date
  from public.workout_set_logs sl join public.exercises e on e.id = sl.exercise_id
 where sl.client_id = 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62' and e.name in ('Box Jump', 'Vertical Jump', 'Broad Jump')
 order by sl.logged_at, e.name;

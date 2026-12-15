-- Copy chosen sessions (program days) from any program the coach can see, such as a partner's
-- program, into a program they are building: "Copy from a client" in the program builder.
-- Each day arrives whole (exercises, sets, week-by-week targets) at the end of week p_week of
-- the target, in the order picked. p_keep_weights false leaves every weight empty, so one
-- client's kilos are not handed to another; reps, rest and RPE stay. Runs as the caller, so
-- row level security decides what can be read and written. Returns how many days were added.
create or replace function public.copy_days(p_target uuid, p_week integer, p_days uuid[], p_keep_weights boolean default false)
returns integer
language plpgsql
set search_path to ''
as $function$
declare
  owner uuid;
  next_day integer;
  added integer := 0;
  d record;
  e record;
  new_day uuid;
  new_ex uuid;
begin
  select created_by into owner from public.programs where id = p_target;
  if owner is null or owner is distinct from (select auth.uid()) then raise exception 'not_allowed'; end if;
  select coalesce(max(day_number), 0) into next_day
  from public.program_workouts where program_id = p_target and coalesce(week_number, 1) = coalesce(p_week, 1);
  for d in
    select pw.* from unnest(p_days) with ordinality as pick(day_id, ord)
    join public.program_workouts pw on pw.id = pick.day_id
    order by pick.ord
  loop
    next_day := next_day + 1;
    insert into public.program_workouts (program_id, name, day_number, week_number)
    values (p_target, d.name, next_day, coalesce(p_week, 1))
    returning id into new_day;
    for e in select * from public.workout_exercises where program_workout_id = d.id order by order_index, created_at loop
      insert into public.workout_exercises (program_workout_id, exercise_id, sets, reps, rest_seconds, notes, superset_group, order_index)
      values (new_day, e.exercise_id, e.sets, e.reps, e.rest_seconds, e.notes, e.superset_group, e.order_index)
      returning id into new_ex;
      insert into public.workout_exercise_sets (workout_exercise_id, set_number, set_type, reps, weight_kg, rpe, rest_seconds)
      select new_ex, s.set_number, s.set_type, s.reps, case when p_keep_weights then s.weight_kg end, s.rpe, s.rest_seconds
      from public.workout_exercise_sets s where s.workout_exercise_id = e.id;
      insert into public.workout_exercise_week_sets (workout_exercise_id, week_number, set_number, set_type, reps, weight_kg, rpe, rest_seconds)
      select new_ex, w.week_number, w.set_number, w.set_type, w.reps, case when p_keep_weights then w.weight_kg end, w.rpe, w.rest_seconds
      from public.workout_exercise_week_sets w where w.workout_exercise_id = e.id;
    end loop;
    added := added + 1;
  end loop;
  return added;
end;
$function$;

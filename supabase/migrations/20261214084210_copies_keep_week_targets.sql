-- Copies keep their week-by-week targets, and remember the program they came from.
-- 1. programs.copied_from: the program a copy was made from (null for originals). Lets the
--    Programs page count how many clients have a copy of each program.
-- 2. copy_program also copies workout_exercise_week_sets, so a program with progressions
--    (weeks 2 to 12 of a wave, deload weeks) arrives whole when assigned or saved.
alter table public.programs add column if not exists copied_from uuid references public.programs(id) on delete set null;
create index if not exists programs_copied_from_idx on public.programs (copied_from);

create or replace function public.copy_program(p_program uuid)
returns uuid
language plpgsql
set search_path to ''
as $function$
declare
  src record;
  new_prog uuid;
  d record;
  e record;
  new_day uuid;
  new_ex uuid;
begin
  select * into src from public.programs where id = p_program;
  if not found then raise exception 'not_found'; end if;
  insert into public.programs (name, description, created_by, is_on_demand, kind, copied_from)
  values (src.name, src.description, (select auth.uid()), false, 'program', p_program)
  returning id into new_prog;
  for d in select * from public.program_workouts where program_id = p_program order by week_number, day_number loop
    insert into public.program_workouts (program_id, name, day_number, week_number)
    values (new_prog, d.name, d.day_number, d.week_number)
    returning id into new_day;
    for e in select * from public.workout_exercises where program_workout_id = d.id order by order_index, created_at loop
      insert into public.workout_exercises (program_workout_id, exercise_id, sets, reps, rest_seconds, notes, superset_group, order_index)
      values (new_day, e.exercise_id, e.sets, e.reps, e.rest_seconds, e.notes, e.superset_group, e.order_index)
      returning id into new_ex;
      insert into public.workout_exercise_sets (workout_exercise_id, set_number, set_type, reps, weight_kg, rpe, rest_seconds)
      select new_ex, s.set_number, s.set_type, s.reps, s.weight_kg, s.rpe, s.rest_seconds
      from public.workout_exercise_sets s where s.workout_exercise_id = e.id;
      insert into public.workout_exercise_week_sets (workout_exercise_id, week_number, set_number, set_type, reps, weight_kg, rpe, rest_seconds)
      select new_ex, w.week_number, w.set_number, w.set_type, w.reps, w.weight_kg, w.rpe, w.rest_seconds
      from public.workout_exercise_week_sets w where w.workout_exercise_id = e.id;
    end loop;
  end loop;
  return new_prog;
end;
$function$;

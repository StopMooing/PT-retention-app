-- Program blocks get a real end date, and each session can change week by week.
-- 1. program_assignments.end_date: the last day of the block (null for older blocks, which
--    keep their length from the program's weeks or name).
-- 2. workout_exercise_week_sets: set rows for one week of a block. A week with rows here
--    uses them; any other week uses the exercise's normal set rows (workout_exercise_sets).
--    Same rules as workout_exercise_sets: the program owner writes, anyone who may read the
--    program reads.
-- 3. save_week_sets(day, items): the Progress grid saves one session's weeks in one step.
alter table public.program_assignments add column if not exists end_date date;
alter table public.program_assignments add constraint program_assignments_end_after_start check (end_date is null or end_date >= start_date);

create table if not exists public.workout_exercise_week_sets (
  id uuid primary key default gen_random_uuid(),
  workout_exercise_id uuid not null references public.workout_exercises(id) on delete cascade,
  week_number smallint not null check (week_number between 1 and 52),
  set_number int not null check (set_number between 1 and 50),
  set_type text not null default 'normal' check (set_type in ('normal', 'warmup', 'drop', 'failure')),
  reps text check (char_length(reps) <= 30),
  weight_kg numeric check (weight_kg between 0 and 1000),
  rpe numeric check (rpe between 1 and 10),
  rest_seconds int check (rest_seconds between 0 and 1800),
  created_at timestamptz not null default now(),
  unique (workout_exercise_id, week_number, set_number)
);
alter table public.workout_exercise_week_sets enable row level security;
create policy "Read week targets of programs you may see" on public.workout_exercise_week_sets
  for select to authenticated using (private.can_read_workout_exercise(workout_exercise_id));
create policy "Owner adds week targets" on public.workout_exercise_week_sets
  for insert to authenticated with check (private.owns_workout_exercise(workout_exercise_id));
create policy "Owner changes week targets" on public.workout_exercise_week_sets
  for update to authenticated using (private.owns_workout_exercise(workout_exercise_id)) with check (private.owns_workout_exercise(workout_exercise_id));
create policy "Owner deletes week targets" on public.workout_exercise_week_sets
  for delete to authenticated using (private.owns_workout_exercise(workout_exercise_id));
grant select, insert, update, delete on public.workout_exercise_week_sets to authenticated;

-- items: [{ "workout_exercise_id": uuid, "week": n, "rows": [{set_type, reps, weight_kg, rpe, rest_seconds}] }]
-- rows null or empty: that week goes back to the normal set rows.
create or replace function public.save_week_sets(p_day uuid, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  it jsonb;
  s jsonb;
  n int;
  we uuid;
  wk int;
begin
  if not private.owns_program_workout(p_day) then
    raise exception 'not_allowed';
  end if;
  for it in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    we := (it->>'workout_exercise_id')::uuid;
    wk := (it->>'week')::int;
    if not exists (select 1 from public.workout_exercises where id = we and program_workout_id = p_day) then
      raise exception 'not_allowed';
    end if;
    delete from public.workout_exercise_week_sets where workout_exercise_id = we and week_number = wk;
    n := 0;
    for s in select value from jsonb_array_elements(coalesce(it->'rows', '[]'::jsonb)) loop
      n := n + 1;
      insert into public.workout_exercise_week_sets (workout_exercise_id, week_number, set_number, set_type, reps, weight_kg, rpe, rest_seconds)
      values (we, wk, n, coalesce(nullif(s->>'set_type', ''), 'normal'), nullif(btrim(coalesce(s->>'reps', '')), ''),
        nullif(s->>'weight_kg', '')::numeric, nullif(s->>'rpe', '')::numeric, nullif(s->>'rest_seconds', '')::int);
    end loop;
  end loop;
end;
$$;
grant execute on function public.save_week_sets(uuid, jsonb) to authenticated;

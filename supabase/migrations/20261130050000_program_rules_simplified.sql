-- Program rules made quick to work out (30 Nov 2026).
--
-- Who can see and change programs, their days, exercises and set targets is exactly the
-- same as before. What changes is how it is written: each table had four read rules full
-- of nested look-ups into other tables (each with their own rules), so a single program
-- query planned into hundreds of steps. On a fresh database connection that took seconds
-- (17 s on 30 Nov) and the app sat on its loading screen. Now each table has one read
-- rule that calls one helper, plus plain owner rules for adding, changing and deleting.
--
-- Drops policies, so it is run in the Supabase SQL Editor (see CLAUDE.md), then checked
-- with supabase/tests/access_check.sql and recorded in supabase_migrations.

-- Read: the program's owner, any signed-in member for on-demand programs, a client the
-- program is assigned to, or the coach of the client who made it.
create or replace function private.can_read_program(p_program_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.programs p
    where p.id = p_program_id
      and (select auth.uid()) is not null
      and (
        p.created_by = (select auth.uid())
        or p.is_on_demand
        or exists (
          select 1
          from public.program_assignments pa
          join public.clients c on c.id = pa.client_id
          where pa.program_id = p.id and c.user_id = (select auth.uid())
        )
        or exists (
          select 1
          from public.clients c
          where c.user_id = p.created_by and c.pt_id = (select auth.uid())
        )
      )
  );
$$;

create or replace function private.can_read_program_workout(p_program_workout_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select private.can_read_program(pw.program_id)
    from public.program_workouts pw
    where pw.id = p_program_workout_id
  ), false);
$$;

create or replace function private.can_read_workout_exercise(p_workout_exercise_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select private.can_read_program(pw.program_id)
    from public.workout_exercises we
    join public.program_workouts pw on pw.id = we.program_workout_id
    where we.id = p_workout_exercise_id
  ), false);
$$;

-- Change: only the program's owner (private.owns_program already exists).
create or replace function private.owns_program_workout(p_program_workout_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.program_workouts pw
    join public.programs p on p.id = pw.program_id
    where pw.id = p_program_workout_id and p.created_by = (select auth.uid())
  );
$$;

create or replace function private.owns_workout_exercise(p_workout_exercise_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workout_exercises we
    join public.program_workouts pw on pw.id = we.program_workout_id
    join public.programs p on p.id = pw.program_id
    where we.id = p_workout_exercise_id and p.created_by = (select auth.uid())
  );
$$;

revoke all on function private.can_read_program(uuid), private.can_read_program_workout(uuid),
  private.can_read_workout_exercise(uuid), private.owns_program_workout(uuid),
  private.owns_workout_exercise(uuid) from public, anon;
grant execute on function private.can_read_program(uuid), private.can_read_program_workout(uuid),
  private.can_read_workout_exercise(uuid), private.owns_program_workout(uuid),
  private.owns_workout_exercise(uuid) to authenticated;

-- programs
drop policy "PT can manage own programs" on public.programs;
drop policy "Clients can read their assigned programs" on public.programs;
drop policy "Coaches read programs their clients made" on public.programs;
drop policy "Members can read on-demand programs" on public.programs;
create policy "Read programs you may see" on public.programs
  for select to authenticated using (private.can_read_program(id));
create policy "Owner adds programs" on public.programs
  for insert to authenticated with check (created_by = (select auth.uid()));
create policy "Owner changes programs" on public.programs
  for update to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy "Owner deletes programs" on public.programs
  for delete to authenticated using (created_by = (select auth.uid()));

-- program_workouts
drop policy "PT can manage program workouts" on public.program_workouts;
drop policy "Clients can read program workouts" on public.program_workouts;
drop policy "Coaches read days of programs their clients made" on public.program_workouts;
drop policy "Members can read on-demand program workouts" on public.program_workouts;
create policy "Read days of programs you may see" on public.program_workouts
  for select to authenticated using (private.can_read_program(program_id));
create policy "Owner adds days" on public.program_workouts
  for insert to authenticated with check (private.owns_program(program_id));
create policy "Owner changes days" on public.program_workouts
  for update to authenticated using (private.owns_program(program_id)) with check (private.owns_program(program_id));
create policy "Owner deletes days" on public.program_workouts
  for delete to authenticated using (private.owns_program(program_id));

-- workout_exercises
drop policy "PT can manage workout exercises" on public.workout_exercises;
drop policy "Clients can read workout exercises" on public.workout_exercises;
drop policy "Coaches read exercises of programs their clients made" on public.workout_exercises;
drop policy "Members can read on-demand workout exercises" on public.workout_exercises;
create policy "Read exercises of programs you may see" on public.workout_exercises
  for select to authenticated using (private.can_read_program_workout(program_workout_id));
create policy "Owner adds exercises" on public.workout_exercises
  for insert to authenticated with check (private.owns_program_workout(program_workout_id));
create policy "Owner changes exercises" on public.workout_exercises
  for update to authenticated using (private.owns_program_workout(program_workout_id)) with check (private.owns_program_workout(program_workout_id));
create policy "Owner deletes exercises" on public.workout_exercises
  for delete to authenticated using (private.owns_program_workout(program_workout_id));

-- workout_exercise_sets
drop policy "Program owner manages set targets" on public.workout_exercise_sets;
drop policy "Clients read set targets of assigned programs" on public.workout_exercise_sets;
drop policy "Coaches read set targets of programs their clients made" on public.workout_exercise_sets;
drop policy "Members read set targets of on-demand programs" on public.workout_exercise_sets;
create policy "Read set targets of programs you may see" on public.workout_exercise_sets
  for select to authenticated using (private.can_read_workout_exercise(workout_exercise_id));
create policy "Owner adds set targets" on public.workout_exercise_sets
  for insert to authenticated with check (private.owns_workout_exercise(workout_exercise_id));
create policy "Owner changes set targets" on public.workout_exercise_sets
  for update to authenticated using (private.owns_workout_exercise(workout_exercise_id)) with check (private.owns_workout_exercise(workout_exercise_id));
create policy "Owner deletes set targets" on public.workout_exercise_sets
  for delete to authenticated using (private.owns_workout_exercise(workout_exercise_id));

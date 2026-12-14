-- A coach's change to one session on one day: an exercise swapped for another, for that
-- scheduled session only. The block is never changed. The client's app applies it when the
-- session opens (as a swap), and the logged sets record it as usual.
create table if not exists public.session_changes (
  id uuid primary key default gen_random_uuid(),
  scheduled_workout_id uuid not null references public.scheduled_workouts(id) on delete cascade,
  workout_exercise_id uuid not null references public.workout_exercises(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (scheduled_workout_id, workout_exercise_id)
);
create index if not exists session_changes_workout_exercise_idx on public.session_changes (workout_exercise_id);
create index if not exists session_changes_exercise_idx on public.session_changes (exercise_id);
alter table public.session_changes enable row level security;

-- The client whose session it is, and their coach, may read it.
create policy "Client and coach read session changes" on public.session_changes
  for select to authenticated using (exists (
    select 1 from public.scheduled_workouts sw join public.clients c on c.id = sw.client_id
     where sw.id = session_changes.scheduled_workout_id
       and (c.user_id = (select auth.uid()) or c.pt_id = (select auth.uid()))));
-- Only the coach changes it.
create policy "Coach adds session changes" on public.session_changes
  for insert to authenticated with check (created_by = (select auth.uid()) and exists (
    select 1 from public.scheduled_workouts sw join public.clients c on c.id = sw.client_id
     where sw.id = session_changes.scheduled_workout_id and c.pt_id = (select auth.uid())));
create policy "Coach updates session changes" on public.session_changes
  for update to authenticated using (exists (
    select 1 from public.scheduled_workouts sw join public.clients c on c.id = sw.client_id
     where sw.id = session_changes.scheduled_workout_id and c.pt_id = (select auth.uid())))
  with check (exists (
    select 1 from public.scheduled_workouts sw join public.clients c on c.id = sw.client_id
     where sw.id = session_changes.scheduled_workout_id and c.pt_id = (select auth.uid())));
create policy "Coach removes session changes" on public.session_changes
  for delete to authenticated using (exists (
    select 1 from public.scheduled_workouts sw join public.clients c on c.id = sw.client_id
     where sw.id = session_changes.scheduled_workout_id and c.pt_id = (select auth.uid())));
grant select, insert, update, delete on public.session_changes to authenticated;

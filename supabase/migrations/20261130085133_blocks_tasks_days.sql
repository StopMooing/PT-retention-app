-- Program history and queued blocks, check-in tasks, training days (30 Nov 2026). Additive.
--
-- program_assignments.queued: a program lined up to start after the current one. It is
-- inactive until its start_date, when private.start_queued_programs (next migration) makes
-- it the active program. ended_at: when an assignment stopped being active (new rows only;
-- older rows have none and their end is worked out from the next block's start).
alter table public.program_assignments
  add column queued boolean not null default false,
  add column ended_at timestamptz;

create index program_assignments_queued_idx on public.program_assignments (start_date) where queued;

-- The weekdays a client can train (1 Monday .. 7 Sunday), from the starting questions.
alter table public.client_intake
  add column training_days smallint[] check (training_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]);

-- Check-in tasks: something a client should do every few weeks (progress photos, a
-- weigh-in, measurements). Due on start_date and every every_days after it. Done is worked
-- out from the client's own entries (src/lib/clientTasks.js), so nothing is ticked by hand.
create table public.client_tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null check (kind in ('photos', 'weigh_in', 'measurements')),
  every_days smallint not null check (every_days between 1 and 90),
  start_date date not null,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index client_tasks_client_idx on public.client_tasks (client_id) where active;
create unique index client_tasks_one_per_kind on public.client_tasks (client_id, kind) where active;

alter table public.client_tasks enable row level security;

create policy "Tasks: the client or their coach can read"
  on public.client_tasks for select to authenticated
  using (exists (
    select 1 from public.clients c
    where c.id = client_tasks.client_id
      and (c.user_id = (select auth.uid()) or c.pt_id = (select auth.uid()))
  ));

create policy "Tasks: the coach adds"
  on public.client_tasks for insert to authenticated
  with check (exists (select 1 from public.clients c where c.id = client_tasks.client_id and c.pt_id = (select auth.uid())));

create policy "Tasks: the coach changes"
  on public.client_tasks for update to authenticated
  using (exists (select 1 from public.clients c where c.id = client_tasks.client_id and c.pt_id = (select auth.uid())))
  with check (exists (select 1 from public.clients c where c.id = client_tasks.client_id and c.pt_id = (select auth.uid())));

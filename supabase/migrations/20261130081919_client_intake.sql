-- Starting questions a client answers after claiming their account, 30 Nov 2026.
-- One row per client. The client adds and edits their own answers; their coach reads them
-- on the client's profile. Additive only.
create table public.client_intake (
  client_id uuid primary key references public.clients(id) on delete cascade,
  goals text[] not null default '{}',
  goal_note text check (char_length(goal_note) <= 1000),
  injuries text check (char_length(injuries) <= 1000),
  days_per_week smallint check (days_per_week between 1 and 7),
  equipment text check (equipment in ('full_gym', 'home_gym', 'dumbbells', 'bodyweight')),
  experience text check (experience in ('new', 'some', 'experienced')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.client_intake enable row level security;

create policy "Intake: the client or their coach can read"
  on public.client_intake for select to authenticated
  using (exists (
    select 1 from public.clients c
    where c.id = client_intake.client_id
      and (c.user_id = (select auth.uid()) or c.pt_id = (select auth.uid()))
  ));

create policy "Intake: the client adds their own"
  on public.client_intake for insert to authenticated
  with check (exists (
    select 1 from public.clients c where c.id = client_intake.client_id and c.user_id = (select auth.uid())
  ));

create policy "Intake: the client changes their own"
  on public.client_intake for update to authenticated
  using (exists (
    select 1 from public.clients c where c.id = client_intake.client_id and c.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.clients c where c.id = client_intake.client_id and c.user_id = (select auth.uid())
  ));

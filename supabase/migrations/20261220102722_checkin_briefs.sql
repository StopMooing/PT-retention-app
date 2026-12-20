-- The AI summary of a weekly check-in, for the coach: made once per check-in (by
-- api/chat.js, mode checkin_brief, with the coach's own token) and kept, so it is not made
-- again each time the check-in is opened. Only the client's coach can read or write it;
-- the client never sees it.
create table public.checkin_briefs (
  checkin_id uuid primary key references public.checkins (id) on delete cascade,
  coach_id uuid not null references auth.users (id) on delete cascade,
  brief jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.checkin_briefs enable row level security;
grant select, insert on public.checkin_briefs to authenticated;
create policy "Coaches read briefs of their clients' check-ins" on public.checkin_briefs
  for select to authenticated
  using (exists (select 1 from public.checkins c join public.clients cl on cl.id = c.client_id
                 where c.id = checkin_id and cl.pt_id = (select auth.uid())));
create policy "Coaches save briefs of their clients' check-ins" on public.checkin_briefs
  for insert to authenticated
  with check (coach_id = (select auth.uid()) and exists (select 1 from public.checkins c join public.clients cl on cl.id = c.client_id
                 where c.id = checkin_id and cl.pt_id = (select auth.uid())));

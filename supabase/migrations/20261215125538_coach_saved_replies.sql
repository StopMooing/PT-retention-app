-- Replies a coach writes often ("Great work this week", "Send me a form video"), saved once
-- and dropped into any chat. Only the coach who saved them sees them.
create table public.coach_saved_replies (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index coach_saved_replies_coach_idx on public.coach_saved_replies (coach_id, created_at desc);
alter table public.coach_saved_replies enable row level security;
create policy "Coaches read their saved replies" on public.coach_saved_replies
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "Coaches add saved replies" on public.coach_saved_replies
  for insert to authenticated with check (coach_id = (select auth.uid()));
create policy "Coaches remove their saved replies" on public.coach_saved_replies
  for delete to authenticated using (coach_id = (select auth.uid()));
grant select, insert, delete on public.coach_saved_replies to authenticated;

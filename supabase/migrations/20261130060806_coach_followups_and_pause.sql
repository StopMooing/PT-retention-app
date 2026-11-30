-- Coach side, 30 Nov 2026: follow-up reminders, "came back" tracking and pausing a client.
-- Only adds things (a table, two columns, triggers, policies); nothing existing changes.

-- 1. A client can take a break: coaching paused until a date. Coaches set it (the
--    guard_client_update trigger already stops clients changing anything but their
--    targets and photo). Reminders skip paused clients (second migration).
alter table public.clients
  add column if not exists pause_until date,
  add column if not exists paused_at timestamptz;

-- 2. Every reach-out a coach sends (in the app or by text), with an optional "remind me if
--    no reply" date. came_back_at is set by the database the moment the client does
--    anything (a message, a check-in, a session), so the follow-up drops off by itself and
--    the coach's "came back after you reached out" number is worked out from real events.
--    closed_at: the coach dismissed the reminder or followed up.
create table if not exists public.reach_outs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'general'
    check (kind in ('missed', 'quiet', 'away', 'general', 'checkin', 'program', 'followup', 'welcome')),
  channel text not null default 'app' check (channel in ('app', 'text')),
  body text check (char_length(body) <= 4000),
  sent_at timestamptz not null default now(),
  remind_on date,
  came_back_at timestamptz,
  closed_at timestamptz
);
create index if not exists reach_outs_client_sent on public.reach_outs (client_id, sent_at desc);
create index if not exists reach_outs_coach_open on public.reach_outs (coach_id, remind_on)
  where came_back_at is null and closed_at is null;

alter table public.reach_outs enable row level security;

-- Coach-only: a client never sees the coach's reach-out log.
create policy "Coach reads own reach-outs" on public.reach_outs
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "Coach logs reach-outs to own clients" on public.reach_outs
  for insert to authenticated with check (
    coach_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.pt_id = (select auth.uid()))
  );
create policy "Coach updates own reach-outs" on public.reach_outs
  for update to authenticated
  using (coach_id = (select auth.uid()))
  with check (
    coach_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.pt_id = (select auth.uid()))
  );

-- 3. The client did something: every open reach-out to them counts as "came back".
create or replace function private.mark_came_back(p_client_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.reach_outs
     set came_back_at = now()
   where client_id = p_client_id and came_back_at is null;
$$;

create or replace function private.on_client_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'coach_messages' then
    -- Only the client's own messages, never the coach's.
    if new.sender_id is distinct from (select c.user_id from public.clients c where c.id = new.client_id) then
      return new;
    end if;
  elsif tg_table_name = 'workout_logs' then
    if not coalesce(new.completed, false) then
      return new;
    end if;
  end if;
  perform private.mark_came_back(new.client_id);
  return new;
end;
$$;

revoke all on function private.mark_came_back(uuid), private.on_client_activity() from public, anon, authenticated;

create trigger reach_outs_came_back_message after insert on public.coach_messages
  for each row execute function private.on_client_activity();
create trigger reach_outs_came_back_checkin after insert on public.checkins
  for each row execute function private.on_client_activity();
create trigger reach_outs_came_back_daily after insert on public.daily_checkins
  for each row execute function private.on_client_activity();
create trigger reach_outs_came_back_session after insert or update of completed on public.workout_logs
  for each row execute function private.on_client_activity();

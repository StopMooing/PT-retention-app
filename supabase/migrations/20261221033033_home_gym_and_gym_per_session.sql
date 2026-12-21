-- Home gym and gym per session. A client's home gym lives in leaderboard_members.gym_id
-- (chosen on first launch; joining the boards is still separate and needs the 18+ tick).
-- Each finished session can record the gym it was done at; older sessions, and sessions
-- saved without one, count at the client's home gym.
alter table public.workout_logs add column if not exists gym_id uuid references public.gyms(id) on delete set null;
create index if not exists workout_logs_gym_logged_idx on public.workout_logs (gym_id, logged_at) where gym_id is not null;

-- Who is on a board. Gym: everyone joined and sharing whose home gym it is, or who trained
-- there in the period. Friends: you and your accepted friends.
create or replace function private.board_pool2(p_scope text, p_gym uuid, p_since timestamptz)
returns table (client_id uuid) language sql stable security definer set search_path = '' as $$
  with me as (
    select m.* from public.leaderboard_members m
    where m.user_id = (select auth.uid()) and m.adult_confirmed_at is not null
  )
  select m.client_id from public.leaderboard_members m, me
  where m.adult_confirmed_at is not null and (
    (p_scope = 'gym' and p_gym is not null and me.show_on_gym and m.show_on_gym and (
      m.gym_id = p_gym or exists (
        select 1 from public.workout_logs w
        where w.client_id = m.client_id and w.completed and w.gym_id = p_gym and w.logged_at >= p_since)))
    or (p_scope = 'friends' and (m.user_id = me.user_id or exists (
      select 1 from public.friendships f where f.status = 'accepted'
        and ((f.requester = me.user_id and f.addressee = m.user_id) or (f.addressee = me.user_id and f.requester = m.user_id)))))
  )
$$;

-- Finished sessions that count on a board: for a gym, only those done there (a session
-- with no gym counts at the client's home gym).
create or replace function private.board_sessions(p_scope text, p_gym uuid, p_since timestamptz)
returns table (id uuid, client_id uuid) language sql stable security definer set search_path = '' as $$
  select w.id, w.client_id
  from public.workout_logs w
  join public.leaderboard_members lm on lm.client_id = w.client_id
  where w.completed and w.logged_at >= p_since
    and w.client_id in (select client_id from private.board_pool2(p_scope, p_gym, p_since))
    and (p_scope <> 'gym' or coalesce(w.gym_id, lm.gym_id) = p_gym)
$$;

-- p_gym: which gym's board (default: the caller's home gym). Top 50 plus the caller.
create or replace function public.board_rank(p_scope text, p_period text, p_kind text, p_exercise uuid default null, p_gym uuid default null)
returns table (place int, name text, value numeric, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with mine as (select m.client_id, m.gym_id from public.leaderboard_members m where m.user_id = (select auth.uid())),
  sessions as (
    select * from private.board_sessions(p_scope, coalesce(p_gym, (select gym_id from mine)), private.board_since(p_period))
  ),
  pool as (select client_id from private.board_pool2(p_scope, coalesce(p_gym, (select gym_id from mine)), private.board_since(p_period))),
  totals as (
    select p.client_id,
      case when p_kind = 'sessions' then (select count(*) from sessions s where s.client_id = p.client_id)::numeric
      when p_kind in ('total_kg', 'lift') then coalesce((
        select sum(s.weight_kg * s.reps_completed) from public.workout_set_logs s join sessions w on w.id = s.workout_log_id
        where w.client_id = p.client_id and s.weight_kg > 0 and s.weight_kg <= 500 and s.reps_completed between 1 and 50
          and (p_kind = 'total_kg' or s.exercise_id = p_exercise)), 0)
      else 0 end as v
    from pool p
  ),
  ranked as (select t.client_id, t.v, rank() over (order by t.v desc)::int as place from totals t where t.v > 0)
  select r.place, private.board_name(c.full_name), round(r.v), r.client_id in (select client_id from mine)
  from ranked r join public.clients c on c.id = r.client_id
  where r.place <= 50 or r.client_id in (select client_id from mine)
  order by r.place, 2
$$;

create or replace function public.board_lifts(p_scope text, p_period text, p_gym uuid default null)
returns table (exercise_id uuid, name text, people int)
language sql stable security definer set search_path = '' as $$
  with s as (
    select * from private.board_sessions(p_scope,
      coalesce(p_gym, (select m.gym_id from public.leaderboard_members m where m.user_id = (select auth.uid()))),
      private.board_since(p_period))
  )
  select e.id, e.name, count(distinct s.client_id)::int
  from s join public.workout_set_logs l on l.workout_log_id = s.id
  join public.exercises e on e.id = l.exercise_id
  where l.weight_kg > 0 and l.weight_kg <= 500 and l.reps_completed between 1 and 50
  group by e.id, e.name
  order by 3 desc, 2
  limit 40
$$;

-- Gyms the caller can pick a board for: their home gym and anywhere they've trained.
create or replace function public.my_gyms()
returns table (id uuid, name text, suburb text, home boolean)
language sql stable security definer set search_path = '' as $$
  with mine as (select m.client_id, m.gym_id from public.leaderboard_members m where m.user_id = (select auth.uid()))
  select g.id, g.name, g.suburb, g.id = (select gym_id from mine)
  from public.gyms g
  where g.id = (select gym_id from mine)
     or g.id in (select w.gym_id from public.workout_logs w where w.client_id = (select client_id from mine) and w.gym_id is not null)
  order by 4 desc, 2, 3
$$;

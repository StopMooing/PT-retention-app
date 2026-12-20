-- Gyms, opt-in leaderboards (gym and friends), friend codes, and a coach team view.
-- Privacy: a client is on a board only after they join and confirm they are 18 or over.
-- Boards show first name and last initial and a total; nobody can read anyone else's
-- sessions or sets. Sets over 500 kg or 50 reps are ignored as typing mistakes.

create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  suburb text not null check (char_length(btrim(suburb)) between 2 and 40),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index gyms_name_suburb_key on public.gyms (lower(btrim(name)), lower(btrim(suburb)));
alter table public.gyms enable row level security;
create policy "Signed-in users read gyms" on public.gyms for select to authenticated using (true);
create policy "Signed-in users add a gym" on public.gyms for insert to authenticated
  with check (created_by = (select auth.uid()));

insert into public.gyms (name, suburb) values
  ('Revo Fitness', 'Woodcroft'),
  ('Revo Fitness', 'Marion'),
  ('Goodlife Health Clubs', 'Marion'),
  ('Anytime Fitness', 'Unley');

create table public.leaderboard_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  client_id uuid not null unique references public.clients(id) on delete cascade,
  gym_id uuid references public.gyms(id) on delete set null,
  show_on_gym boolean not null default false,
  adult_confirmed_at timestamptz,
  friend_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_at timestamptz not null default now()
);
create index leaderboard_members_gym_idx on public.leaderboard_members (gym_id) where show_on_gym;
alter table public.leaderboard_members enable row level security;
create policy "Clients read their own board settings" on public.leaderboard_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Clients join boards" on public.leaderboard_members for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));
create policy "Clients change their own board settings" on public.leaderboard_members for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users(id) on delete cascade,
  addressee uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (requester <> addressee)
);
create unique index friendships_pair_key on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_addressee_idx on public.friendships (addressee);
alter table public.friendships enable row level security;
-- Read only; every change goes through the functions below.
create policy "People read their own friendships" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));

-- Coaches at the same gym can share summary numbers with each other.
create table public.coach_team (
  coach_id uuid primary key references auth.users(id) on delete cascade,
  gym_id uuid not null references public.gyms(id) on delete cascade,
  share_stats boolean not null default true,
  created_at timestamptz not null default now()
);
create index coach_team_gym_idx on public.coach_team (gym_id);
alter table public.coach_team enable row level security;
create policy "Coaches read their own team setting" on public.coach_team for select to authenticated
  using (coach_id = (select auth.uid()));
create policy "Coaches join a team" on public.coach_team for insert to authenticated
  with check (coach_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'pt'));
create policy "Coaches change their team setting" on public.coach_team for update to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));

-- "Sam Taylor" -> "Sam T."
create or replace function private.board_name(n text)
returns text language sql immutable set search_path = '' as $$
  select private.first_name(n) || coalesce(' ' || nullif(upper(left(
    case when position(' ' in btrim(coalesce(n, ''))) > 0 then regexp_replace(btrim(n), '^.*\s', '') else '' end, 1)), '') || '.', '')
$$;

-- Clients on the caller's board: their gym (both opted in) or their accepted friends and themself.
create or replace function private.board_pool(p_scope text)
returns table (client_id uuid) language sql stable security definer set search_path = '' as $$
  with me as (
    select m.* from public.leaderboard_members m
    where m.user_id = (select auth.uid()) and m.adult_confirmed_at is not null
  )
  select m.client_id from public.leaderboard_members m, me
  where m.adult_confirmed_at is not null and (
    (p_scope = 'gym' and me.show_on_gym and me.gym_id is not null and m.show_on_gym and m.gym_id = me.gym_id)
    or (p_scope = 'friends' and (m.user_id = me.user_id or exists (
      select 1 from public.friendships f where f.status = 'accepted'
        and ((f.requester = me.user_id and f.addressee = m.user_id) or (f.addressee = me.user_id and f.requester = m.user_id)))))
  )
$$;

-- Start of this week (Monday) or month in Adelaide; all time otherwise.
create or replace function private.board_since(p_period text)
returns timestamptz language sql stable set search_path = '' as $$
  select case p_period
    when 'week' then date_trunc('week', now() at time zone 'Australia/Adelaide') at time zone 'Australia/Adelaide'
    when 'month' then date_trunc('month', now() at time zone 'Australia/Adelaide') at time zone 'Australia/Adelaide'
    else '-infinity'::timestamptz end
$$;

-- p_kind: 'total_kg' (kg x reps over every set), 'sessions' (finished sessions), or 'lift'
-- (kg x reps for one exercise, p_exercise). Top 50 plus the caller.
create or replace function public.leaderboard(p_scope text, p_period text, p_kind text, p_exercise uuid default null)
returns table (place int, name text, value numeric, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with pool as (select client_id from private.board_pool(p_scope)),
  mine as (select m.client_id from public.leaderboard_members m where m.user_id = (select auth.uid())),
  sessions as (
    select w.id, w.client_id from public.workout_logs w
    where w.completed and w.client_id in (select client_id from pool) and w.logged_at >= private.board_since(p_period)
  ),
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

-- Lifts that someone on the board has done in the period, most people first.
create or replace function public.leaderboard_lifts(p_scope text, p_period text)
returns table (exercise_id uuid, name text, people int)
language sql stable security definer set search_path = '' as $$
  select e.id, e.name, count(distinct w.client_id)::int
  from public.workout_logs w
  join public.workout_set_logs s on s.workout_log_id = w.id
  join public.exercises e on e.id = s.exercise_id
  where w.completed and w.client_id in (select client_id from private.board_pool(p_scope))
    and w.logged_at >= private.board_since(p_period)
    and s.weight_kg > 0 and s.weight_kg <= 500 and s.reps_completed between 1 and 50
  group by e.id, e.name
  order by 3 desc, 2
  limit 40
$$;

create or replace function public.my_friends()
returns table (id uuid, name text, status text, incoming boolean)
language sql stable security definer set search_path = '' as $$
  select f.id, private.board_name(c.full_name), f.status, f.addressee = (select auth.uid())
  from public.friendships f
  join public.leaderboard_members m
    on m.user_id = case when f.requester = (select auth.uid()) then f.addressee else f.requester end
  join public.clients c on c.id = m.client_id
  where (select auth.uid()) in (f.requester, f.addressee)
  order by f.status desc, 2
$$;

-- Returns sent, accepted (they had already asked you), already, pending, not_found, self,
-- not_joined or too_many.
create or replace function public.send_friend_request(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_them uuid;
  v_row public.friendships;
begin
  if not exists (select 1 from public.leaderboard_members where user_id = v_me and adult_confirmed_at is not null) then
    return 'not_joined';
  end if;
  select user_id into v_them from public.leaderboard_members
  where friend_code = upper(btrim(coalesce(p_code, ''))) and adult_confirmed_at is not null;
  if v_them is null then return 'not_found'; end if;
  if v_them = v_me then return 'self'; end if;
  select * into v_row from public.friendships
  where least(requester, addressee) = least(v_me, v_them) and greatest(requester, addressee) = greatest(v_me, v_them);
  if found then
    if v_row.status = 'pending' and v_row.addressee = v_me then
      update public.friendships set status = 'accepted', accepted_at = now() where id = v_row.id;
      return 'accepted';
    end if;
    return case when v_row.status = 'accepted' then 'already' else 'pending' end;
  end if;
  if (select count(*) from public.friendships where requester = v_me and status = 'pending') >= 20 then
    return 'too_many';
  end if;
  insert into public.friendships (requester, addressee) values (v_me, v_them);
  return 'sent';
end
$$;

-- Accept an incoming request, or (p_accept false) decline it, cancel your own, or remove a friend.
create or replace function public.answer_friend_request(p_id uuid, p_accept boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_accept then
    update public.friendships set status = 'accepted', accepted_at = now()
    where id = p_id and addressee = auth.uid() and status = 'pending';
  else
    delete from public.friendships where id = p_id and auth.uid() in (requester, addressee);
  end if;
  return found;
end
$$;

-- Coach team view: every coach at the caller's gym who shares, with summary numbers only.
create or replace function public.team_summary()
returns table (coach_id uuid, name text, is_me boolean, active_clients int, trained_7d int,
  sessions_7d int, checkins_7d int, replied_2d int)
language sql stable security definer set search_path = '' as $$
  with me as (select t.gym_id from public.coach_team t where t.coach_id = (select auth.uid()) and t.share_stats),
  team as (select t.coach_id from public.coach_team t, me where t.gym_id = me.gym_id and t.share_stats),
  cl as (
    select c.id, c.pt_id from public.clients c
    where c.pt_id in (select coach_id from team) and c.archived_at is null and c.user_id is not null
      and (c.pause_until is null or c.pause_until < (now() at time zone 'Australia/Adelaide')::date)
  ),
  done as (
    select w.client_id from public.workout_logs w
    where w.completed and w.logged_at >= now() - interval '7 days' and w.client_id in (select id from cl)
  ),
  ck as (
    select k.client_id, k.replied_at, coalesce(k.submitted_at, k.created_at::timestamptz) as sent
    from public.checkins k where k.client_id in (select id from cl)
  )
  select t.coach_id, coalesce(nullif(btrim(p.full_name), ''), 'Coach'), t.coach_id = (select auth.uid()),
    (select count(*) from cl where cl.pt_id = t.coach_id)::int,
    (select count(distinct d.client_id) from done d join cl on cl.id = d.client_id where cl.pt_id = t.coach_id)::int,
    (select count(*) from done d join cl on cl.id = d.client_id where cl.pt_id = t.coach_id)::int,
    (select count(*) from ck join cl on cl.id = ck.client_id where cl.pt_id = t.coach_id and ck.sent >= now() - interval '7 days')::int,
    (select count(*) from ck join cl on cl.id = ck.client_id where cl.pt_id = t.coach_id and ck.sent >= now() - interval '7 days'
       and ck.replied_at is not null and ck.replied_at <= ck.sent + interval '2 days')::int
  from team t join public.profiles p on p.id = t.coach_id
  order by 3 desc, 2
$$;

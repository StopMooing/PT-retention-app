-- A lasting per-person limit on the AI helper (api/chat.js). Each request takes one
-- slot; a person gets at most 20 in any 10 minutes and 60 in a day. The table sits in
-- the private schema (not reachable through the API); the only way in is ai_take_quota,
-- which only ever counts and records the caller's own requests.
create table private.ai_calls (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
create index ai_calls_user_time_idx on private.ai_calls (user_id, created_at desc);
alter table private.ai_calls enable row level security;

create function public.ai_take_quota()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  last_10_min int;
  last_day int;
begin
  if uid is null then
    return false;
  end if;
  -- One request at a time per person, so parallel requests can't slip past the count.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select count(*) filter (where created_at > now() - interval '10 minutes'), count(*)
    into last_10_min, last_day
    from private.ai_calls
   where user_id = uid and created_at > now() - interval '1 day';
  if last_10_min >= 20 or last_day >= 60 then
    return false;
  end if;
  insert into private.ai_calls (user_id) values (uid);
  return true;
end;
$$;

revoke all on function public.ai_take_quota() from public, anon;
grant execute on function public.ai_take_quota() to authenticated;

-- Old rows are only needed for a day.
select cron.schedule('unfnshd-ai-calls-cleanup', '23 3 * * *',
  $job$delete from private.ai_calls where created_at < now() - interval '2 days'$job$);

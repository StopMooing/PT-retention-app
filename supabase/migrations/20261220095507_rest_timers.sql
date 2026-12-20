-- Rest timer alerts for when the app is closed or the phone is locked. While a rest runs,
-- the client keeps one row here with when it ends; every 5 seconds a job sends a "rest is
-- up" notification for rows that have ended (through the send-push function) and removes
-- them. The app removes its row itself if it is open when the rest ends, or on Skip.
create table public.rest_timers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ends_at timestamptz not null,
  body text check (char_length(body) <= 140),
  created_at timestamptz not null default now()
);
alter table public.rest_timers enable row level security;
grant select, insert, update, delete on public.rest_timers to authenticated;
create policy "People manage their own rest timer" on public.rest_timers
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function private.send_due_rest_timers()
returns void language plpgsql security definer set search_path = '' as $$
declare secret text; t record;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_hook_secret';
  for t in
    delete from public.rest_timers where ends_at <= now() returning user_id, ends_at, body
  loop
    -- Only fresh ones: a rest that ended over a minute ago (the job was paused) stays quiet.
    if secret is not null and t.ends_at > now() - interval '1 minute'
       and exists (select 1 from public.push_subscriptions where user_id = t.user_id) then
      perform net.http_post(
        url := 'https://ksataubrattfspjpftlk.supabase.co/functions/v1/send-push',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
        body := jsonb_build_object('rest', jsonb_build_object('user_id', t.user_id, 'body', t.body))
      );
    end if;
  end loop;
exception when others then
  raise warning 'rest timers failed: %', sqlerrm;
end $$;

select cron.schedule('rest-timers', '5 seconds', 'select private.send_due_rest_timers()');

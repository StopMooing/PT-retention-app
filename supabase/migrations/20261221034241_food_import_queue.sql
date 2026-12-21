-- Pages still to fetch for the label import. The import function adds the next page after
-- each one; a cron job sends up to 10 pages a minute (raised from 4 after the first run).
create table if not exists public.food_import_queue (
  id bigserial primary key,
  q text not null,
  page int not null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (q, page)
);
alter table public.food_import_queue enable row level security;

create or replace function private.run_food_import()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select id, q, page from public.food_import_queue where sent_at is null order by id limit 10 for update skip locked
  loop
    update public.food_import_queue set sent_at = now() where id = r.id;
    perform net.http_post(
      url := 'https://ksataubrattfspjpftlk.supabase.co/functions/v1/import-foods',
      headers := jsonb_build_object('content-type', 'application/json', 'x-import-key', (select value from public.food_import_secret limit 1)),
      body := jsonb_build_object('q', r.q, 'page', r.page),
      timeout_milliseconds := 120000);
  end loop;
end
$$;

-- The import key for the cron job (RLS on, no policies: not readable from the app).
-- The key itself is not kept in the repo; it was set when this was applied.
create table if not exists public.food_import_secret (value text not null);
alter table public.food_import_secret enable row level security;
insert into public.food_import_secret (value)
select '<import key, not stored here>' where not exists (select 1 from public.food_import_secret);

select cron.schedule('food-import', '* * * * *', 'select private.run_food_import()');

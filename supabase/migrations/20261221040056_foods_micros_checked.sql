-- Second pass for packaged foods: the full product record carries the micronutrients the
-- search feed leaves out. micros_checked_at marks foods already looked up.
alter table public.foods add column if not exists micros_checked_at timestamptz;
create index if not exists foods_micros_todo_idx on public.foods (id)
  where micros_checked_at is null and source = 'Open Food Facts (product label)';

create or replace function private.run_food_micros()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://ksataubrattfspjpftlk.supabase.co/functions/v1/enrich-foods',
    headers := jsonb_build_object('content-type', 'application/json', 'x-import-key', (select value from public.food_import_secret limit 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 140000);
end
$$;
select cron.schedule('food-micros', '* * * * *', 'select private.run_food_micros()');

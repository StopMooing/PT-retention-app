-- Calendar adds (7 Dec): a start day for a meal plan and for a habit, and recipes the coach
-- puts on a client's day.
-- client_meal_plans.starts_on: the plan shows in the client's app from this day (null: from
--   when it was chosen, as before).
-- habits.starts_on: the habit shows from this day (null: straight away, as before).
-- client_recipe_days: one recipe on one day of one client's food log, from their coach.
--   The coach adds, reads and removes; the client reads.
alter table public.client_meal_plans add column if not exists starts_on date;
alter table public.habits add column if not exists starts_on date;

create table if not exists public.client_recipe_days (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  day date not null,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists client_recipe_days_client_day_idx on public.client_recipe_days (client_id, day);
create index if not exists client_recipe_days_recipe_idx on public.client_recipe_days (recipe_id);
alter table public.client_recipe_days enable row level security;
create policy "Recipe days: the client or their coach can read" on public.client_recipe_days
  for select to authenticated using (exists (select 1 from public.clients c where c.id = client_recipe_days.client_id and (c.user_id = (select auth.uid()) or c.pt_id = (select auth.uid()))));
create policy "Recipe days: the coach adds" on public.client_recipe_days
  for insert to authenticated with check (created_by = (select auth.uid()) and exists (select 1 from public.clients c where c.id = client_recipe_days.client_id and c.pt_id = (select auth.uid())));
create policy "Recipe days: the coach removes" on public.client_recipe_days
  for delete to authenticated using (exists (select 1 from public.clients c where c.id = client_recipe_days.client_id and c.pt_id = (select auth.uid())));
grant select, insert, delete on public.client_recipe_days to authenticated;

-- Temporary working tables for the Trainerize import (7 Dec 2026). Service role only.
create table if not exists public.trainerize_exmap (name text primary key, exercise_id uuid, how text);
create table if not exists public.trainerize_clientmap (tid bigint primary key, client_id uuid not null, created boolean not null);
create table if not exists public.trainerize_pwmap (client_tid bigint not null, plan_id bigint not null, def_id bigint, name text not null, program_id uuid not null, program_workout_id uuid not null);
alter table public.trainerize_exmap enable row level security;
alter table public.trainerize_clientmap enable row level security;
alter table public.trainerize_pwmap enable row level security;
revoke all on public.trainerize_exmap, public.trainerize_clientmap, public.trainerize_pwmap from anon, authenticated;

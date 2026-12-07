-- Temporary drop-off for Luke's Trainerize export (7 Dec 2026). Only the service role can touch it.
create table if not exists public.trainerize_import (
  id bigserial primary key,
  client_tid bigint,
  kind text not null,
  part int not null default 0,
  payload jsonb not null,
  received_at timestamptz not null default now()
);
alter table public.trainerize_import enable row level security;
revoke all on public.trainerize_import from anon, authenticated;

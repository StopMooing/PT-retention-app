-- Keys for server-to-server jobs (the food label import). Only a SHA-256 hash is stored.
-- RLS on with no policies: only the service role (edge functions) can read it.
-- The key itself is not kept in the repo; it was set when this was applied.
create table if not exists public.import_keys (
  name text primary key,
  key_sha256 text not null,
  created_at timestamptz not null default now()
);
alter table public.import_keys enable row level security;
insert into public.import_keys (name, key_sha256)
values ('food-import', encode(extensions.digest('<import key, not stored here>', 'sha256'), 'hex'))
on conflict (name) do nothing;

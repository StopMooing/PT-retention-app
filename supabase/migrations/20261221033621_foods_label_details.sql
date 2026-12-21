-- Full label details for packaged foods: brand, barcode, pack and serving size, the
-- supermarkets that sell it, and the micronutrients printed on the label. All optional:
-- whole foods from the food composition tables keep what they have.
alter table public.foods
  add column if not exists brand text,
  add column if not exists barcode text,
  add column if not exists package_size text,
  add column if not exists serving_size_g numeric,
  add column if not exists stores text[],
  add column if not exists category text,
  add column if not exists trans_fat_g numeric,
  add column if not exists mono_fat_g numeric,
  add column if not exists poly_fat_g numeric,
  add column if not exists cholesterol_mg numeric,
  add column if not exists potassium_mg numeric,
  add column if not exists calcium_mg numeric,
  add column if not exists iron_mg numeric,
  add column if not exists magnesium_mg numeric,
  add column if not exists zinc_mg numeric,
  add column if not exists vitamin_c_mg numeric,
  add column if not exists vitamin_d_ug numeric,
  add column if not exists vitamin_b12_ug numeric,
  add column if not exists folate_ug numeric,
  add column if not exists label_checked_at timestamptz;
create index if not exists foods_barcode_idx on public.foods (barcode) where barcode is not null;
create index if not exists foods_stores_idx on public.foods using gin (stores) where stores is not null;

-- Progress of the label import (one row per run), read only by the service role.
create table if not exists public.food_import_runs (
  id bigserial primary key,
  source text not null,
  page int not null,
  fetched int not null default 0,
  kept int not null default 0,
  note text,
  created_at timestamptz not null default now()
);
alter table public.food_import_runs enable row level security;

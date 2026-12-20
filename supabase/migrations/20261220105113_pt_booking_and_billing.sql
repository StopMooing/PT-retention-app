-- PT session booking (weekly ongoing slots the coach books in, plus one-offs and attendance)
-- and Stripe billing records (written only by the stripe-webhook edge function).

-- A weekly slot: "Tuesdays 6:00 pm, 60 min". weekday 1 = Monday ... 7 = Sunday.
create table public.pt_slots (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  duration_min smallint not null default 60 check (duration_min between 15 and 240),
  location text check (char_length(location) <= 80),
  starts_on date not null default ((now() at time zone 'Australia/Adelaide')::date),
  ends_on date,
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index pt_slots_client_idx on public.pt_slots (client_id);
create index pt_slots_coach_idx on public.pt_slots (coach_id);
alter table public.pt_slots enable row level security;
create policy "Coaches manage their clients' PT slots" on public.pt_slots for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.pt_id = (select auth.uid())));
create policy "Clients read their PT slots" on public.pt_slots for select to authenticated
  using (exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));

-- One session: either one week of a slot (slot_id + date: attended, cancelled, no-show)
-- or a one-off (slot_id null).
create table public.pt_sessions (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  slot_id uuid references public.pt_slots(id) on delete set null,
  session_date date not null,
  start_time time not null,
  duration_min smallint not null default 60 check (duration_min between 15 and 240),
  location text check (char_length(location) <= 80),
  status text not null default 'booked' check (status in ('booked', 'attended', 'cancelled', 'no_show')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index pt_sessions_slot_day_key on public.pt_sessions (slot_id, session_date) where slot_id is not null;
create index pt_sessions_client_day_idx on public.pt_sessions (client_id, session_date);
create index pt_sessions_coach_day_idx on public.pt_sessions (coach_id, session_date);
alter table public.pt_sessions enable row level security;
create policy "Coaches manage their clients' PT sessions" on public.pt_sessions for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid())
    and exists (select 1 from public.clients c where c.id = client_id and c.pt_id = (select auth.uid())));
create policy "Clients read their PT sessions" on public.pt_sessions for select to authenticated
  using (exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));

-- Reminder the evening before (6 pm their time) for every booked session tomorrow.
create or replace function private.pt_session_reminders()
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select c.user_id, 'pt_session_reminder',
    'Tomorrow ' || to_char('2000-01-01'::date + s.start_time, 'FMHH12:MI am') || ': PT with ' || private.first_name(p.full_name),
    coalesce('At ' || nullif(btrim(s.location), '') || '. ', '') || 'See you there.',
    '/my-workout?tab=home', s.session_date::text || ' ' || s.start_time::text
  from (
    select sl.client_id, sl.coach_id, t.tomorrow as session_date, sl.start_time, sl.location
    from public.pt_slots sl
    cross join lateral (select ((now() at time zone 'Australia/Adelaide')::date + 1) as tomorrow) t
    where sl.weekday = extract(isodow from t.tomorrow) and sl.starts_on <= t.tomorrow
      and (sl.ends_on is null or sl.ends_on >= t.tomorrow)
      and not exists (select 1 from public.pt_sessions x where x.slot_id = sl.id and x.session_date = t.tomorrow and x.status = 'cancelled')
    union all
    select x.client_id, x.coach_id, x.session_date, x.start_time, x.location
    from public.pt_sessions x
    where x.slot_id is null and x.status = 'booked'
      and x.session_date = (now() at time zone 'Australia/Adelaide')::date + 1
  ) s
  join public.clients c on c.id = s.client_id
  join public.profiles p on p.id = s.coach_id
  left join public.notification_settings ns on ns.user_id = c.user_id
  where c.user_id is not null and c.archived_at is null
    and extract(hour from now() at time zone coalesce(ns.tz, 'Australia/Adelaide')) = 18
  on conflict (user_id, kind, dedupe_key) do nothing;
end
$$;
select cron.schedule('pt-session-reminders', '*/30 * * * *', 'select private.pt_session_reminders()');

-- Billing. The coach's weekly price; Stripe keys live in edge function secrets, never here.
create table public.coach_billing (
  coach_id uuid primary key references auth.users(id) on delete cascade,
  weekly_price_cents int not null default 3000 check (weekly_price_cents between 500 and 100000),
  updated_at timestamptz not null default now()
);
alter table public.coach_billing enable row level security;
create policy "Coaches read their price" on public.coach_billing for select to authenticated
  using (coach_id = (select auth.uid()));
create policy "Coaches set their price" on public.coach_billing for insert to authenticated
  with check (coach_id = (select auth.uid()));
create policy "Coaches change their price" on public.coach_billing for update to authenticated
  using (coach_id = (select auth.uid())) with check (coach_id = (select auth.uid()));
-- Clients see their coach's price before they subscribe.
create policy "Clients read their coach's price" on public.coach_billing for select to authenticated
  using (exists (select 1 from public.clients c where c.pt_id = coach_id and c.user_id = (select auth.uid())));

-- One row per client, kept in step with Stripe by the webhook. Read only in the app.
create table public.client_billing (
  client_id uuid primary key references public.clients(id) on delete cascade,
  coach_id uuid not null references auth.users(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  status text not null default 'none',
  price_cents int,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  last_payment_at timestamptz,
  last_payment_cents int,
  updated_at timestamptz not null default now()
);
create index client_billing_coach_idx on public.client_billing (coach_id);
alter table public.client_billing enable row level security;
create policy "Coaches read their clients' billing" on public.client_billing for select to authenticated
  using (coach_id = (select auth.uid()));
create policy "Clients read their billing" on public.client_billing for select to authenticated
  using (exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));

-- Every invoice paid or failed, for revenue.
create table public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  coach_id uuid not null references auth.users(id) on delete cascade,
  stripe_invoice_id text not null unique,
  amount_cents int not null,
  status text not null check (status in ('paid', 'failed')),
  paid_at timestamptz not null default now()
);
create index billing_payments_coach_idx on public.billing_payments (coach_id, paid_at desc);
create index billing_payments_client_idx on public.billing_payments (client_id, paid_at desc);
alter table public.billing_payments enable row level security;
create policy "Coaches read their payments" on public.billing_payments for select to authenticated
  using (coach_id = (select auth.uid()));
create policy "Clients read their payments" on public.billing_payments for select to authenticated
  using (exists (select 1 from public.clients c where c.id = client_id and c.user_id = (select auth.uid())));

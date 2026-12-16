-- Where a client is sore, from the daily check-in ("Anything sore?"). Empty or null means
-- all clear. The coach sees it on the client's profile. Same row rules as the rest of the
-- daily check-in: clients write their own, coaches read their clients'.
alter table public.daily_checkins add column if not exists sore_spots text[];
alter table public.daily_checkins add constraint daily_checkins_sore_spots_size check (sore_spots is null or cardinality(sore_spots) <= 8);

-- A coach's photo (profile-photos bucket, their own folder), shown to their clients in
-- Messages and Profile. The coach can change it; nothing else on profiles opens up.
alter table public.profiles add column if not exists photo_url text check (photo_url is null or char_length(photo_url) <= 500);
grant update (photo_url) on public.profiles to authenticated;

-- One YouTube video per library exercise, shown to every coach and client. A coach's own
-- video (exercise_media) wins over it. Filled by Claude (picked by title, channel and
-- preview frames, then spot-checked by Luke); the weekly check-videos job marks a link
-- not ok when YouTube no longer serves it, and the app then hides it.
create table public.exercise_library_videos (
  exercise_id uuid primary key references public.exercises(id) on delete cascade,
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  is_short boolean not null default true,
  channel text,
  title text,
  added_at timestamptz not null default now(),
  checked_at timestamptz,
  ok boolean not null default true
);

alter table public.exercise_library_videos enable row level security;

-- Anyone signed in may read; nobody writes from the app (only SQL and the checker job).
create policy "Signed in reads library videos" on public.exercise_library_videos
  for select to authenticated using (true);

grant select on public.exercise_library_videos to authenticated;
revoke insert, update, delete on public.exercise_library_videos from anon, authenticated;

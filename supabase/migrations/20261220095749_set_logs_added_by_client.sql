-- An exercise the client added to a session themselves (not in the coach's plan), so the
-- coach sees it marked as added.
alter table public.workout_set_logs add column added_by_client boolean not null default false;

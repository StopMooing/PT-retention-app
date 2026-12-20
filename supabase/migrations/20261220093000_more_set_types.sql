-- More kinds of set for the program builder: myo-reps, rest-pause, pause reps, AMRAP,
-- back-off, cluster and partial reps, next to working, warm-up, drop and to failure.
-- Only widens the list of allowed values; every existing set stays valid.
alter table public.workout_exercise_sets
  drop constraint workout_exercise_sets_set_type_check,
  add constraint workout_exercise_sets_set_type_check
    check (set_type = any (array['normal','warmup','drop','failure','myo','rest_pause','pause','amrap','backoff','cluster','partials']));

alter table public.workout_exercise_week_sets
  drop constraint workout_exercise_week_sets_set_type_check,
  add constraint workout_exercise_week_sets_set_type_check
    check (set_type = any (array['normal','warmup','drop','failure','myo','rest_pause','pause','amrap','backoff','cluster','partials']));

-- Jumps record how far or how high, not a weight: broad jumps and bounds in metres, box and
-- vertical jumps in centimetres on screen, stored here in centimetres either way.
alter table public.workout_set_logs
  add column if not exists distance_cm numeric(6,1) check (distance_cm is null or (distance_cm >= 0 and distance_cm <= 5000));

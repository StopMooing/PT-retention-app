-- Luke's 12-Week Push Pull Legs Upper Lower (from the doc of 14 Dec 2026) for his Luke Test client.
-- Insert only: a program owned by Luke and tied to Luke Test, 5 days, 39 exercises with their set
-- rows, week-by-week targets (main lifts: waves in weeks 2 to 12; everything else: deloads in
-- weeks 4, 8 and 12), a queued block from Mon 14 Dec 2026 to Fri 5 Mar 2027 (the hourly
-- start_queued_programs job makes it active and ends the Jump Block) and 60 sessions Mon to Fri.
-- Items: [day, day name, order, exercise, superset, sets, reps, rest s, rpe, note, role]
-- role main = the 12-week wave; power = jumps and throws; clean = hang clean; sec/acc = the rest.
do $b$
declare j jsonb := $j$[[1,"Push",0,"Chest Pass (Medicine Ball)",1,3,"5",0,null,"Start with 5 min easy bike. 4 to 6 kg ball into the wall, as hard as you can.","power"],[1,"Push",1,"Vertical Jump",1,3,"3",90,null,"Max height, reset between reps.","power"],[1,"Push",2,"Bench Press (Barbell)",null,4,"6",150,7,"Main lift. Warm up with the Warm-up and plates helper. RPE changes each week.","main"],[1,"Push",3,"Overhead Press (Barbell)",null,3,"6-8",120,8,null,"sec"],[1,"Push",4,"Incline Bench Press (Dumbbell)",2,3,"8-10",0,null,null,"acc"],[1,"Push",5,"Lateral Raise (Cable)",2,3,"12-15",90,null,null,"acc"],[1,"Push",6,"Chest Dip",3,3,"8-12",0,null,"Stop 2 reps short of failure.","acc"],[1,"Push",7,"Overhead Tricep Extension (Cable)",3,3,"10-12",60,null,null,"acc"],[2,"Pull",0,"Rotational Slam (Medicine Ball)",1,3,"4 each side",0,null,"Start with 5 min easy bike.","power"],[2,"Pull",1,"Broad Jump",1,3,"3",90,null,"Max distance, stick the landing.","power"],[2,"Pull",2,"Weighted Pull Up",null,4,"6",150,7,"Main lift. Log the added weight only. RPE changes each week.","main"],[2,"Pull",3,"Pendlay Row (Barbell)",null,3,"6-8",120,8,"Bar back to the floor each rep.","sec"],[2,"Pull",4,"Chest Supported Row (Dumbbell)",2,3,"10-12",0,null,null,"acc"],[2,"Pull",5,"Face Pull (Cable)",2,3,"15",90,null,null,"acc"],[2,"Pull",6,"Bayesian Curl (Cable)",3,3,"10-12",0,null,null,"acc"],[2,"Pull",7,"Hammer Curl (Dumbbell)",3,3,"10-12",60,null,null,"acc"],[3,"Legs",0,"Pogo Hop",1,3,"10",0,null,"Start with 5 min easy bike. Stiff ankles, fast contacts.","power"],[3,"Legs",1,"Box Jump",1,3,"3",90,null,"Max height, step down.","power"],[3,"Legs",2,"Back Squat (Barbell)",null,4,"6",150,7,"Main lift. Warm up with the Warm-up and plates helper. RPE changes each week.","main"],[3,"Legs",3,"Romanian Deadlift (Barbell)",null,3,"8",120,8,null,"sec"],[3,"Legs",4,"Bulgarian Split Squat",2,3,"8 each leg",0,null,"Dumbbells.","acc"],[3,"Legs",5,"Standing Calf Raise (Machine)",2,3,"10-12",90,null,"Pause at the bottom.","acc"],[3,"Legs",6,"Leg Extension (Machine)",3,3,"12-15",0,null,null,"acc"],[3,"Legs",7,"Hanging Leg Raise",3,3,"10-12",60,null,null,"acc"],[4,"Upper",0,"Rotational Scoop Toss (Medicine Ball)",1,3,"4 each side",0,null,"Start with 5 min easy bike. 4 to 6 kg ball, max speed. Train 3+ hours before pickleball.","power"],[4,"Upper",1,"Lateral Line Hop",1,3,"6 each way",90,null,"Quick and light.","power"],[4,"Upper",2,"Push Press (Barbell)",null,4,"6",150,7,"Main lift. Drive from the legs, lock out hard. RPE changes each week.","main"],[4,"Upper",3,"Incline Bench Press (Barbell)",null,3,"6-8",120,8,null,"sec"],[4,"Upper",4,"Chest Supported T-Bar Row",2,3,"8-10",0,null,null,"acc"],[4,"Upper",5,"Lat Pulldown (Neutral Grip)",2,3,"10-12",90,null,null,"acc"],[4,"Upper",6,"Bicep Curl (EZ Bar)",3,3,"10-12",0,null,null,"acc"],[4,"Upper",7,"Tricep Pushdown (Rope)",3,3,"12-15",60,null,null,"acc"],[5,"Lower",0,"Hang Clean (Barbell)",null,4,"3",120,null,"Start with 5 min easy bike. Fast and crisp, about 70 to 75% of your best clean.","clean"],[5,"Lower",1,"Deadlift (Barbell)",null,4,"6",180,7,"Main lift. Warm up with the Warm-up and plates helper. RPE changes each week.","main"],[5,"Lower",2,"Hack Squat (Machine)",null,3,"8-10",120,8,null,"sec"],[5,"Lower",3,"Hip Thrust (Barbell)",2,3,"8-10",0,null,null,"acc"],[5,"Lower",4,"Nordic Curl",2,3,"4-6",90,null,"Lower as slowly as you can.","acc"],[5,"Lower",5,"Seated Calf Raise (Machine)",3,3,"12-15",0,null,null,"acc"],[5,"Lower",6,"Ab Wheel Rollout",3,3,"8-12",60,null,null,"acc"]]$j$::jsonb;
  luke constant uuid := '4e069296-5e11-4be3-9dc9-1e046f734f89';
  client constant uuid := 'f3bdb8f2-ba6c-401f-afae-2d0fdb3a7b62';
  start constant date := '2026-12-14';
  -- week: sets, reps, rpe; week 11 is one double at RPE 9 then three triples at RPE 8
  wave constant jsonb := '{"1":[4,"6",7],"2":[4,"6",7.5],"3":[4,"6",8],"4":[2,"6",6],"5":[5,"4",7.5],"6":[5,"4",8],"7":[5,"4",8.5],"8":[2,"4",6],"9":[5,"3",8],"10":[4,"2",8.5],"11":[4,"3",8],"12":[2,"3",6]}';
  prog uuid := gen_random_uuid(); it jsonb; did uuid; weid uuid; day_ids uuid[] := array[]::uuid[];
  w int; k int; wv jsonb; missing text; role text;
begin
  if exists (select 1 from public.programs where client_id = client and name = '12-Week Push Pull Legs Upper Lower') then
    raise exception 'Already added';
  end if;
  select string_agg(x->>3, ', ') into missing from jsonb_array_elements(j) x
   where not exists (select 1 from public.exercises z where z.is_global and z.name = x->>3);
  if missing is not null then raise exception 'Missing exercises: %', missing; end if;

  insert into public.programs (id, name, description, created_by, is_on_demand, kind, client_id)
  values (prog, '12-Week Push Pull Legs Upper Lower',
    'Mon Push, Tue Pull, Wed Legs, Thu Upper, Fri Lower, 75 min max. Each session: 5 min easy bike, a jump or throw, one main lift, a secondary lift, two supersets. Main lifts in three waves: weeks 1 to 3 4 x 6 (RPE 7 to 8), weeks 5 to 7 5 x 4 (RPE 7.5 to 8.5), weeks 9 to 11 3s and 2s (RPE 8 to 9). Deloads in weeks 4, 8 and 12: 2 sets at RPE 6.',
    luke, false, 'program', client);

  for k in 1..5 loop
    insert into public.program_workouts (program_id, name, day_number, week_number)
    select prog, x->>1, k, 1 from jsonb_array_elements(j) x where (x->>0)::int = k limit 1
    returning id into did;
    day_ids := day_ids || did;
  end loop;

  for it in select value from jsonb_array_elements(j) loop
    role := it->>10;
    insert into public.workout_exercises (program_workout_id, exercise_id, sets, reps, rest_seconds, notes, superset_group, order_index)
    select day_ids[(it->>0)::int], z.id, (it->>5)::int, it->>6, (it->>7)::int, it->>9, (it->>4)::smallint, (it->>2)::int
      from public.exercises z where z.is_global and z.name = it->>3
    returning id into weid;
    -- normal set rows (week 1 and any week without its own rows)
    insert into public.workout_exercise_sets (workout_exercise_id, set_number, set_type, reps, rpe, rest_seconds)
    select weid, g.sn, 'normal', it->>6, (it->>8)::numeric, (it->>7)::int from generate_series(1, (it->>5)::int) g(sn);
    if role = 'main' then
      for w in 2..12 loop
        wv := wave->(w::text);
        insert into public.workout_exercise_week_sets (workout_exercise_id, week_number, set_number, set_type, reps, rpe, rest_seconds)
        select weid, w, g.sn, 'normal',
               case when w = 11 and g.sn = 1 then '2' else wv->>1 end,
               case when w = 11 and g.sn = 1 then 9 else (wv->>2)::numeric end,
               (it->>7)::int
          from generate_series(1, (wv->>0)::int) g(sn);
      end loop;
    else
      foreach w in array array[4, 8, 12] loop
        insert into public.workout_exercise_week_sets (workout_exercise_id, week_number, set_number, set_type, reps, rpe, rest_seconds)
        select weid, w, g.sn, 'normal', it->>6, case when role in ('power', 'clean') then null else 6 end, (it->>7)::int
          from generate_series(1, case when role = 'clean' then 3 else 2 end) g(sn);
      end loop;
    end if;
  end loop;

  insert into public.program_assignments (client_id, program_id, assigned_by, start_date, end_date, is_active, queued)
  values (client, prog, luke, start, date '2027-03-05', false, true);

  for w in 0..11 loop
    for k in 1..5 loop
      insert into public.scheduled_workouts (client_id, program_workout_id, scheduled_date, created_by)
      values (client, day_ids[k], start + w * 7 + (k - 1), luke);
    end loop;
  end loop;
  raise notice 'program %', prog;
end $b$;

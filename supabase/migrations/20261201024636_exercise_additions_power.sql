-- Exercise library additions from data/exercises/add/power.txt (tools/exercise-import/build_additions.py).
-- Additive only: new global exercises and other names. Safe to run twice.
insert into exercises (id, name, muscle_group, equipment, category, instructions, cues, is_global, created_by)
select (r->>'i')::uuid, r->>'n', r->>'m', r->>'e', r->>'c', r->>'h', array(select jsonb_array_elements_text(r->'q')), true, null
from jsonb_array_elements($j$[{"i":"d7cf00e9-eeb5-5e01-8f0a-f9515f231029","n":"Vertical Jump","m":"Legs","e":"bodyweight","c":"power","h":"Stand with feet hip width apart, arms by your sides.\nDip quickly into a quarter squat while swinging your arms back, then jump straight up as high as you can.\nLand softly through the balls of your feet with bent knees, reset, and repeat.","q":["Fast dip, no pause at the bottom.","Swing the arms up hard.","Land quiet, knees over toes."]},
{"i":"a4bb76fb-f1c7-579b-bf70-f0e0626ebbfa","n":"Jump Shrug (Barbell)","m":"Full Body","e":"barbell","c":"power","h":"Stand holding the bar at mid thigh with a clean grip, shoulders slightly over the bar.\nDip at the hips and knees, then extend explosively as if to jump, shrugging the shoulders up hard.\nLet your feet leave the floor, land softly, reset the bar at the thighs and repeat. The arms stay straight.","q":["Jump and shrug at the same moment.","Arms stay long, no pulling.","Light and fast, 30 to 45% of your clean."]},
{"i":"80891eb2-0459-595d-8ac9-480996c7e38f","n":"Lateral Line Hop","m":"Legs","e":"bodyweight","c":"power","h":"Stand beside a line on the floor with your feet together.\nHop sideways over the line and straight back, staying on the balls of your feet.\nKeep the hops small and quick for the set number each way.","q":["Quick, light contacts.","Hips stay level.","Small hops, fast feet."]},
{"i":"17d6a09c-6504-59b0-a64c-b3252403f731","n":"Rotational Scoop Toss (Medicine Ball)","m":"Core","e":"medicine_ball","c":"power","h":"Stand side on to a wall, about a metre away, holding the ball at your back hip.\nLoad into your back hip, then turn your hips and shoulders through and scoop the ball into the wall.\nCatch it, reset, and repeat before switching sides.","q":["Hips turn first, arms follow.","Pivot the back foot.","Throw at max speed."]},
{"i":"f9e45ac6-21d4-53fa-803a-f6be21dd3b80","n":"Side Plank Hip Dip","m":"Core","e":"bodyweight","c":"bodyweight","h":"Set up in a side plank on one forearm, elbow under your shoulder, body in a straight line.\nLower your hips towards the floor without touching, then lift them back up past straight.\nDo the set number, then switch sides.","q":["Elbow under the shoulder.","Slow on the way down.","Squeeze the top for a beat."]}]$j$::jsonb) r
on conflict (id) do nothing;
insert into exercise_aliases (exercise_id, alias)
select distinct on (e.id, lower(x.a)) e.id, x.a
from jsonb_to_recordset($j$[{"t":"Vertical Jump","a":"Countermovement Jump"},
{"t":"Vertical Jump","a":"CMJ"},
{"t":"Vertical Jump","a":"Jump and Reach"},
{"t":"Jump Shrug (Barbell)","a":"Hang Jump Shrug"},
{"t":"Jump Shrug (Barbell)","a":"Jump Shrug from Hang"},
{"t":"Lateral Line Hop","a":"Side to Side Line Hop"},
{"t":"Rotational Scoop Toss (Medicine Ball)","a":"Rotational Scoop Throw"},
{"t":"Side Plank Hip Dip","a":"Side Plank Hip Drop"},
{"t":"Side Plank Hip Dip","a":"Side Plank Hip Raise"},
{"t":"Skater Jump","a":"Lateral Skater Bound"},
{"t":"Skater Jump","a":"Skater Bound"},
{"t":"Pogo Hop","a":"Pogo Jumps"},
{"t":"Reverse Hyper","a":"Reverse Hyperextension"},
{"t":"Chest Supported Row (Dumbbell)","a":"Incline Bench Row"}]$j$::jsonb) x(t text, a text)
join exercises e on e.is_global and lower(e.name) = lower(x.t)
where not exists (select 1 from exercise_aliases k where k.exercise_id = e.id and lower(k.alias) = lower(x.a));

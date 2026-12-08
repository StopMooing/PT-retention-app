-- Trainerize follow-up fixes (9 Dec 2026). Paste into Supabase SQL Editor and Run.
-- The "destructive operations" warning is expected: these only update rows.
-- 1. Every imported block gets its real end date from the Trainerize plan.
-- 2. Ally's Phase 3 rotation and the two "weeks 1-4 / weeks 5-8" programs (Caleb, Craig K)
--    become week-by-week programs: each session goes in its week, and the week list comes
--    off its name.
begin;

with plans as (
  select (ti.payload->>'tid') as tid, (p->>'id')::bigint as plan_id, (p->>'end')::date as pend
  from public.trainerize_import ti, jsonb_array_elements(ti.payload->'plans') p
  where ti.kind = 'client'
), prog as (
  select distinct client_tid, plan_id, program_id from public.trainerize_pwmap where plan_id is not null
)
update public.program_assignments pa
set end_date = pl.pend
from prog
join plans pl on pl.plan_id = prog.plan_id and pl.tid = prog.client_tid::text
where pa.program_id = prog.program_id
  and pa.end_date is null
  and pl.pend >= pa.start_date;

-- Ally: Phase 3 - Rotation (3-week rotation: weeks 1,4,7,10 / 2,5,8,11 / 3,6,9,12)
update public.program_workouts set
  week_number = case
    when name ~ '(^|[^0-9])1,\s*4' then 1
    when name ~ '(^|[^0-9])2,\s*5' then 2
    when name ~ '(^|[^0-9])3,\s*6' then 3
    else week_number end,
  name = btrim(regexp_replace(name, '\s*-\s*(weeks?\s*)?[0-9]+(\s*,\s*[0-9]+)+\s*$', '', 'i'))
where program_id = '1cff1a8b-2726-41c3-b045-5bedf0ed5b5e';

-- Caleb (Phase 2 - PB retest) and Craig K (Phase 1 - Build): weeks 1-4, then weeks 5-8
update public.program_workouts set
  week_number = case when name ~* 'weeks?\s*5\s*-\s*8' then 5 else 1 end,
  name = btrim(regexp_replace(name, '\s*weeks?\s*[0-9]+\s*-\s*[0-9]+\s*$', '', 'i'))
where program_id in ('b6eeccd5-6b9a-40af-a295-927091a7e9b5', '1c2c8fc2-ce06-41e1-aaeb-54efdd8884d2');

commit;

"""Turn data/programs-import/*.txt (programs read from a coach's old app) into SQL that adds
them as that coach's programs. Format:
    # program: Name | Description
    day N | Day name
    [superset X |] Exercise name | SETS x REPS | rest SECONDS [| note: text]
Exercise names are matched to our library by name or other name when the SQL runs; a name
that doesn't match stops the whole import (nothing is saved).
Usage: python3 tools/exercise-import/programs.py COACH_UUID OUT.sql [names]
"""
import json, re, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from match import norm  # noqa: E402
from build_additions import load  # noqa: E402
ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / 'data' / 'programs-import'

def parse(path):
    prog, day = None, None
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith('# program:'):
            name, _, desc = line[10:].partition('|')
            prog = {'name': name.strip(), 'description': desc.strip(), 'days': []}
        elif line.startswith('day '):
            n, _, title = line[4:].partition('|')
            day = {'day': int(n), 'name': title.strip(), 'items': []}
            prog['days'].append(day)
        else:
            parts = [p.strip() for p in line.split('|')]
            group = None
            if parts[0].startswith('superset '):
                group = ord(parts[0].split()[1]) - 64
                parts = parts[1:]
            ex, sr = parts[0], parts[1]
            m = re.match(r'(\d+)\s*x\s*(.+)$', sr)
            rest = next((int(p[5:]) for p in parts[2:] if p.startswith('rest ')), None)
            note = next((p[5:].strip() for p in parts[2:] if p.startswith('note:')), None)
            day['items'].append({'exercise': ex, 'sets': int(m.group(1)), 'reps': m.group(2).strip(), 'rest': rest, 'note': note, 'group': group})
    return prog

if __name__ == '__main__':
    coach, out = sys.argv[1], sys.argv[2]
    progs = [parse(p) for p in sorted(SRC.glob('*.txt'))]
    # Their exercise names to ours, the same way the library import matched them.
    base, adds, alias_lines, _ = load()
    index = {}
    for e in list(base.values()) + list(adds.values()):
        for k in [e['name'], *(e.get('aka') or [])] + ([e['was']] if e.get('was') else []):
            index.setdefault(norm(k), e['name'])
    for a, b, _, _ in alias_lines:
        index.setdefault(norm(a), b)
    missing = set()
    for p in progs:
        for d in p['days']:
            for i in d['items']:
                ours = index.get(norm(i['exercise']))
                if not ours: missing.add(i['exercise'])
                i['exercise'] = ours or i['exercise']
    if missing:
        print('not matched:', sorted(missing)); sys.exit(1)
    if len(sys.argv) > 3:
        print(' | '.join(sorted({i['exercise'] for p in progs for d in p['days'] for i in d['items']})))
        sys.exit()
    data = json.dumps(progs, ensure_ascii=False)
    sql = f"""-- Luke's own programs from his old app (data/programs-import, tools/exercise-import/programs.py).
do $do$
declare
  coach uuid := '{coach}';
  pr jsonb; dy jsonb; it jsonb; pid uuid; did uuid; ex uuid; idx int;
begin
  for pr in select value from jsonb_array_elements($j${data}$j$::jsonb) loop
    if exists (select 1 from public.programs where created_by = coach and name = pr->>'name') then
      continue;
    end if;
    insert into public.programs (name, description, created_by) values (pr->>'name', nullif(pr->>'description', ''), coach) returning id into pid;
    for dy in select value from jsonb_array_elements(pr->'days') loop
      insert into public.program_workouts (program_id, day_number, name, week_number) values (pid, (dy->>'day')::int, dy->>'name', 1) returning id into did;
      idx := 0;
      for it in select value from jsonb_array_elements(dy->'items') loop
        select e.id into ex from public.exercises e
          where e.is_global and (lower(e.name) = lower(it->>'exercise')
            or exists (select 1 from public.exercise_aliases a where a.exercise_id = e.id and lower(a.alias) = lower(it->>'exercise')))
          order by (lower(e.name) = lower(it->>'exercise')) desc limit 1;
        if ex is null then raise exception 'No exercise called %', it->>'exercise'; end if;
        insert into public.workout_exercises (program_workout_id, exercise_id, sets, reps, rest_seconds, notes, superset_group, order_index)
        values (did, ex, (it->>'sets')::int, it->>'reps', nullif(it->>'rest', '')::int, nullif(it->>'note', ''), nullif(it->>'group', '')::smallint, idx);
        idx := idx + 1;
      end loop;
    end loop;
  end loop;
end
$do$;
"""
    pathlib.Path(out).write_text(sql)
    print(out, len(progs), 'programs', sum(len(p['days']) for p in progs), 'days')

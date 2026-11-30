"""New exercises added to the library after the November 2026 rebuild.

Source: data/exercises/add/*.txt, same entry format as data/exercises/*.txt:
    ## Name | Muscle group | equipment | category | aka other, names
    how: one step (2 to 4 lines)
    cue: one coaching cue (exactly 3)
plus alias lines that only add another name to an exercise that already exists:
    ## alias Other name > Existing Name

Usage:
    python3 tools/exercise-import/build_additions.py check            validate everything
    python3 tools/exercise-import/build_additions.py sql FILE OUT.sql  SQL for one add file
    python3 tools/exercise-import/build_additions.py cover LIST.txt    which names in another
                                                                      app's list are still not covered
Ids are fixed (uuid5 of the name, same namespace as data/exercises/build.py), inserts skip
rows that are already there, so a batch can be run twice safely.
"""
import re, sys, uuid, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from match import norm  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = ROOT / 'data' / 'exercises'
ADD = BASE / 'add'
NS = uuid.UUID('6b1f0c2e-9a7d-4c1e-8f3a-2d5e7b9c1a40')
MUSCLES = {'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core', 'Cardio', 'Full Body', 'Other'}
EQUIP = {'barbell', 'dumbbell', 'cable', 'machine', 'bodyweight', 'band', 'kettlebell', 'trx', 'sled', 'landmine', 'trap_bar',
         'functional', 'plate', 'medicine_ball', 'stability_ball', 'bosu', 'balance_board', 'slider', 'sandbag', 'battle_rope', 'foam_roller'}
CATS = {'strength', 'bodyweight', 'accessory', 'power', 'cardio', 'warmup', 'cooldown', 'mobility', 'yoga', 'pilates'}

def parse(path, errors):
    entries, aliases, entry = [], [], None
    for n, raw in enumerate(path.read_text().splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith('#!'):
            continue
        where = f'{path.name}:{n}'
        if '—' in line or '–' in line:
            errors.append(f'{where}: long dash')
        if line.startswith('## merge '):
            entry = None
            continue
        if line.startswith('## alias '):
            a, b = [s.strip() for s in line[9:].split('>')]
            aliases.append((a, b, where)); entry = None
        elif line.startswith('## '):
            parts = [p.strip() for p in line[3:].split('|')]
            if len(parts) < 4:
                errors.append(f'{where}: needs name | muscle | equipment | category'); entry = None; continue
            name, mg, eq, cat = parts[:4]
            aka, was = [], None
            for p in parts[4:]:
                if p.startswith('aka '): aka += [a.strip() for a in p[4:].split(',') if a.strip()]
                elif p.startswith('was '): was = p[4:].strip()
            entry = {'name': name, 'mg': mg, 'eq': eq, 'cat': cat, 'aka': aka, 'was': was, 'how': [], 'cues': [], 'where': where}
            entries.append(entry)
        elif line.startswith('how:') and entry:
            entry['how'].append(line[4:].strip())
        elif line.startswith('cue:') and entry:
            entry['cues'].append(line[4:].strip())
        else:
            errors.append(f'{where}: stray line {line[:50]}')
    return entries, aliases

def load():
    errors = []
    base, adds = {}, {}
    for f in sorted(BASE.glob('*.txt')):
        es, _ = parse(f, errors)
        for e in es: base[e['name'].lower()] = e
    errors = []  # the base files are checked by data/exercises/build.py
    alias_lines = []
    for f in sorted(ADD.glob('*.txt')):
        es, al = parse(f, errors)
        alias_lines += [(a, b, w, f.name) for a, b, w in al]
        for e in es:
            e['file'] = f.name
            k = e['name'].lower()
            if k in base or k in adds: errors.append(f"{e['where']}: {e['name']} already exists")
            if e['mg'] not in MUSCLES: errors.append(f"{e['where']}: muscle {e['mg']}")
            if e['eq'] not in EQUIP: errors.append(f"{e['where']}: equipment {e['eq']}")
            if e['cat'] not in CATS: errors.append(f"{e['where']}: category {e['cat']}")
            if not 2 <= len(e['how']) <= 4: errors.append(f"{e['where']}: {len(e['how'])} how lines")
            if len(e['cues']) != 3: errors.append(f"{e['where']}: {len(e['cues'])} cues")
            if e['was']: errors.append(f"{e['where']}: renames belong in data/exercises, not add/")
            if re.search(r'\s{2,}|\s$', e['name']): errors.append(f"{e['where']}: spacing in name")
            e['id'] = str(uuid.uuid5(NS, k))
            adds[k] = e
    for a, b, w, _ in alias_lines:
        if b.lower() not in base and b.lower() not in adds: errors.append(f'{w}: alias target {b} not found')
    return base, adds, alias_lines, errors

q = lambda s: "'" + s.replace("'", "''") + "'"
arr = lambda xs: 'array[' + ', '.join(q(x) for x in xs) + ']::text[]'

def sql(file, adds, alias_lines, base):
    import json
    mine = [e for e in adds.values() if e['file'] == file]
    rows = [{'i': e['id'], 'n': e['name'], 'm': e['mg'], 'e': e['eq'], 'c': e['cat'], 'h': '\n'.join(e['how']), 'q': e['cues']} for e in mine]
    pairs = [(e['name'], a) for e in mine for a in e['aka']] + [(b, a) for a, b, _, f in alias_lines if f == file]
    # Only names with a word the exercise's own name lacks: search already finds the rest.
    pairs = [{'t': t, 'a': a} for t, a in dict.fromkeys(pairs) if not set(norm(a).split()) <= set(norm(t).split())]
    j = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':')).replace('},{', '},\n{')
    out = [f'-- Exercise library additions from data/exercises/add/{file} (tools/exercise-import/build_additions.py).',
           '-- Additive only: new global exercises and other names. Safe to run twice.',
           'insert into exercises (id, name, muscle_group, equipment, category, instructions, cues, is_global, created_by)',
           "select (r->>'i')::uuid, r->>'n', r->>'m', r->>'e', r->>'c', r->>'h', array(select jsonb_array_elements_text(r->'q')), true, null",
           f'from jsonb_array_elements($j${j(rows)}$j$::jsonb) r',
           'on conflict (id) do nothing;',
           'insert into exercise_aliases (exercise_id, alias)',
           'select distinct on (e.id, lower(x.a)) e.id, x.a',
           f'from jsonb_to_recordset($j${j(pairs)}$j$::jsonb) x(t text, a text)',
           'join exercises e on e.is_global and lower(e.name) = lower(x.t)',
           'where not exists (select 1 from exercise_aliases k where k.exercise_id = e.id and lower(k.alias) = lower(x.a));']
    return '\n'.join(out) + '\n', len(mine), len(pairs)

if __name__ == '__main__':
    base, adds, alias_lines, errors = load()
    if errors:
        print('\n'.join(errors)); sys.exit(1)
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'check'
    if cmd == 'check':
        print(f'ok: {len(base)} existing, {len(adds)} new, {len(alias_lines)} alias lines')
    elif cmd == 'sql':
        text, n, a = sql(sys.argv[2], adds, alias_lines, base)
        open(sys.argv[3], 'w').write(text)
        print(f'{sys.argv[3]}: {n} exercises, {a} other names')
    elif cmd == 'cover':
        keys = set()
        for e in list(base.values()) + list(adds.values()):
            for k in [e['name'], *(e.get('aka') or [])] + ([e['was']] if e.get('was') else []):
                keys.add(norm(k))
        for a, b, _, _ in alias_lines: keys.add(norm(a))
        skip = set()
        sp = BASE / 'source' / 'skip.txt'
        if sp.exists(): skip = {l.strip() for l in sp.read_text().splitlines() if l.strip() and not l.startswith('#')}
        theirs = [l.strip() for l in open(sys.argv[2]) if l.strip()]
        left = [t for t in theirs if norm(t) not in keys and t not in skip]
        pat = sys.argv[3] if len(sys.argv) > 3 else None
        if pat: left = [t for t in left if re.search(pat, t, re.I)]
        print(f'{len(theirs)} names, {len(theirs) - len(left)} covered or skipped, {len(left)} left' + (f' matching {pat}' if pat else ''))
        if pat or len(sys.argv) > 4: print('\n'.join(left))

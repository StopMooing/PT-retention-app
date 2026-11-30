"""Builds 20 made-up sample clients for Luke's own coach account: supabase/demo/luke_sample_seed.sql.

Run: python3 tools/demo/build-luke-sample.py
Then paste the SQL into the Supabase SQL Editor and Run (it sets check-in dates, which the
safety check blocks elsewhere). Every date is relative to the day it is run (Adelaide).
supabase/demo/luke_sample_remove.sql takes it all out again.

Made-up people only. Their logins use @sample.unfnshd.app addresses and have no password,
so nobody can sign in as them. Each client gets their own copy of an on-demand program
(programs.client_id), the same way assigning works in the app, so blocks can be edited.
Covers every Needs you case: replies owed, unread messages, follow-up due, back from a
break, drifting, at risk, missed sessions, late check-in, program finishing, a block lined
up, a late check-in task, new personal bests, not set up yet, and one on a break.
"""
import hashlib, json, random, re, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COACH = '4e069296-5e11-4be3-9dc9-1e046f734f89'  # Luke
DOMAIN = '@sample.unfnshd.app'
NS = uuid.UUID('b7d2a9c4-1e3f-4c8a-9d21-6f0e5a7c3b11')
rnd = random.Random(20261201)
PROGRAMS = {p['name']: p for p in json.load(open(ROOT / 'tools/demo/programs.json'))}


def uid(*parts):
    return str(uuid.uuid5(NS, '|'.join(str(p) for p in parts)))


def day_copy(client_id, day_id):  # the client's copy of a program day: md5(client || day), same in SQL
    return str(uuid.UUID(hashlib.md5((client_id + day_id).encode()).hexdigest()))


class Raw:
    def __init__(self, s):
        self.s = s


def q(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, Raw):
        return v.s
    if isinstance(v, list):
        return "'{" + ','.join(str(x) for x in v) + "}'"
    return "'" + str(v).replace("'", "''") + "'"


def d(n):  # the date n days ago (Adelaide); negative is ahead
    return Raw(f'pg_temp.d({n})')


def ts(n, hhmm):
    return Raw(f"pg_temp.ts({n}, '{hhmm}')")


out = []


def insert(table, cols, rows):
    if not rows:
        return
    for i in range(0, len(rows), 400):
        vals = ',\n'.join('(' + ', '.join(q(v) for v in r) + ')' for r in rows[i:i + 400])
        out.append(f'insert into {table} ({", ".join(cols)}) values\n{vals};\n')


# ---------------------------------------------------------------- clients
# kind: engaged | quiet (nothing for `last` days) | missed (last two planned sessions not
# logged) | away (at risk) | paused (on a break now) | back (break ended yesterday) | new
C = [
    dict(n='Grace Turner', sex='F', kind='engaged', prog='6-Week Glute and Lower Body Builder', days=[0, 1, 3, 5], start=2, joined=10,
         goal='Grow her glutes and deadlift 100 kg', w=(68.5, -0.1), ci=1, await_=True, food=True, water=True, habit='protein',
         intake=(['strength', 'muscle'], [1, 2, 4, 6], 'full_gym', 'some'), task=('photos', 28, 0), meas=True,
         note='Comp prep next year. Loves heavy hinges, hates cardio.'),
    dict(n='Daniel Kim', sex='M', kind='engaged', prog='8-Week Powerbuilding', days=[0, 1, 3, 4, 5], start=3, joined=16, str=1.15,
         goal='Total 500 kg at his first meet', w=(88.0, 0.1), ci=2, food=True, meas=True, task=('measurements', 28, 27),
         intake=(['strength'], [1, 2, 4, 5, 6], 'full_gym', 'experienced')),
    dict(n='Ruby Evans', sex='F', kind='engaged', prog='4-Week Beginner Full Body', days=[0, 2, 4], start=1, joined=2, str=0.8,
         goal='Build a habit and feel fitter', w=(72.0, -0.3), ci=3, habit='steps',
         intake=(['fitness', 'confidence'], [1, 3, 5], 'full_gym', 'new')),
    dict(n='Marcus Hill', sex='M', kind='engaged', prog='8-Week Strength Peak', days=[0, 1, 3, 4], start=6, joined=30, str=1.3,
         goal='Bench 140 kg', w=(101.0, 0.0), ci=4, meas=True, note='Shoulder niggle on wide grip. Keep grip at index fingers.'),
    dict(n='Lily Chen', sex='F', kind='engaged', prog='6-Week Upper Lower Strength', days=[0, 1, 3, 4], start=5, joined=12,
         goal='Stronger posture and first chin-up', w=(58.4, 0.0), ci=2, water=True,
         intake=(['strength', 'move'], [1, 2, 4, 5], 'full_gym', 'some')),
    dict(n='Ben Foster', sex='M', kind='engaged', prog='6-Week Push Pull Legs Upper', days=[0, 1, 3, 5], start=5, joined=22,
         goal='Lean bulk to 85 kg', w=(80.2, 0.2), ci=3, food=True, queued='8-Week Push Pull Legs Upper Lower'),
    dict(n='Amelia Ward', sex='F', kind='engaged', prog='6-Week Strength and Conditioning', days=[0, 2, 4, 5], start=2, joined=8,
         goal='Half marathon in April and stay strong', w=(61.0, -0.05), ci=1, await_=True, habit='sleep'),
    dict(n='Oscar Reid', sex='M', kind='engaged', prog='8-Week Athletic Performance', days=[0, 2, 3, 5], start=4, joined=9,
         goal='Back to full fitness for footy preseason', w=(83.5, -0.1), ci=2,
         limits='Left hamstring strain in 2025. Build sprint volume slowly.'),
    dict(n='Chloe Bennett', sex='F', kind='engaged', prog='4-Week Beginner Glutes and Legs', days=[1, 3, 5], start=2, joined=3, str=0.85,
         goal='Drop 5 kg and tone up', w=(76.0, -0.45), ci=5, habit='steps', task=('measurements', 28, 5),
         intake=(['fat_loss', 'confidence'], [2, 4, 6], 'full_gym', 'new')),
    dict(n='Harrison Lane', sex='M', kind='engaged', prog='8-Week Push Pull Legs Upper Lower', days=[0, 1, 2, 3, 4], start=2, joined=5,
         goal='Put on 4 kg of muscle', w=(72.5, 0.25), ci=6, food=True),
    dict(n='Zara Ahmed', sex='F', kind='engaged', prog='4-Week Beginner Dumbbell Only', days=[0, 2, 4], start=3, joined=6, str=0.75,
         goal='Train at home and lose 6 kg', w=(84.0, -0.4), ci=2, await_=True, food=True,
         intake=(['fat_loss', 'fitness'], [1, 3, 5], 'dumbbells', 'new')),
    dict(n='Tyler Brooks', sex='M', kind='quiet', last=8, prog='6-Week Upper Lower Strength', days=[0, 1, 3, 4], start=3, joined=7,
         goal='Lose the work belly', w=(97.0, -0.35), ci=8, reach=('quiet', 4, 1)),
    dict(n='Emily Park', sex='F', kind='quiet', last=10, prog='4-Week Beginner Strength Basics', days=[1, 3, 5], start=3, joined=5, str=0.75,
         goal='Learn the big lifts', w=(63.0, 0.0), ci=10),
    dict(n='Jordan Mills', sex='M', kind='missed', prog='8-Week Powerbuilding', days=[0, 1, 3, 4, 5], start=2, joined=9,
         goal='Get back to his old squat', w=(90.0, 0.0), ci=2, await_=True),
    dict(n="Sarah O'Neill", sex='F', kind='missed', prog='6-Week Glute and Lower Body Builder', days=[0, 2, 4, 5], start=3, joined=6,
         goal='Feel strong after two years off', w=(70.0, -0.2), ci=10),
    dict(n='Nathan Wood', sex='M', kind='away', last=18, prog='6-Week Upper Lower Strength', days=[0, 1, 3, 4], start=4, joined=12,
         goal='Drop to 90 kg for his wedding', w=(99.0, -0.4), ci=18),
    dict(n='Kate Morrison', sex='F', kind='away', last=27, prog='6-Week Strength and Conditioning', days=[0, 2, 4], start=5, joined=9, str=0.8,
         goal='More energy for the kids', w=(74.0, -0.2), ci=27),
    dict(n='Will Carter', sex='M', kind='paused', last=12, prog='8-Week Strength Peak', days=[0, 1, 3, 4], start=4, joined=20, str=1.1,
         goal='Stay strong through a busy year', w=(86.0, 0.0), ci=12, pause=(12, -9)),
    dict(n='Ella Hughes', sex='F', kind='back', last=15, prog='6-Week Strength and Conditioning', days=[0, 2, 4, 5], start=4, joined=14,
         goal='Back into it after Bali', w=(65.0, 0.0), ci=15, pause=(15, 1)),
    dict(n='Sam Patel', sex='M', kind='new', joined=0, goal='Start lifting and lose 4 kg'),
]

# DRY=1: three clients only and a rollback at the end, to test the SQL (writes nothing).
import os
DRY = bool(os.environ.get('DRY'))
if DRY:
    C = [c for c in C if c['n'] in ('Grace Turner', 'Ben Foster', 'Tyler Brooks')]

for i, c in enumerate(C):
    first, last = c['n'].split(' ', 1)
    c['id'] = uid('client', c['n'])
    c['user'] = None if c['kind'] == 'new' else uid('user', c['n'])
    c['token'] = uid('claim', c['n'])
    c['email'] = re.sub(r"[^a-z.]", '', f'{first}.{last}'.lower()) + DOMAIN
    c['phone'] = f'0413 {500 + i:03d} {200 + i * 9:03d}'
    c['first'] = first

insert('public.clients', ['id', 'pt_id', 'full_name', 'goal', 'email', 'phone', 'status', 'created_at', 'claim_token', 'limitations', 'water_target_ml'],
       [[c['id'], COACH, c['n'], c['goal'], c['email'], c['phone'], 'Engaged', ts(c['joined'] * 7 + 1, '10:00'), c['token'], c.get('limits'), 2500 if c['sex'] == 'F' else 3000]
        for c in C])
for c in C:
    if c.get('pause'):
        since, until = c['pause']
        out.append(f"update public.clients set paused_at = pg_temp.ts({since}, '09:00'), pause_until = pg_temp.d({until}) where id = '{c['id']}';\n")

users = []
for c in C:
    if not c['user']:
        continue
    meta = json.dumps({'role': 'client', 'full_name': c['n'], 'claim_token': c['token']})
    users.append([c['user'], '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', c['email'], '', ts(c['joined'] * 7, '18:00'),
                  '', '', '', '', Raw("'{\"provider\":\"email\",\"providers\":[\"email\"]}'::jsonb"), Raw(q(meta) + '::jsonb'), ts(c['joined'] * 7, '18:00'), ts(1, '12:00')])
insert('auth.users', ['id', 'instance_id', 'aud', 'role', 'email', 'encrypted_password', 'email_confirmed_at', 'confirmation_token', 'recovery_token',
                      'email_change_token_new', 'email_change', 'raw_app_meta_data', 'raw_user_meta_data', 'created_at', 'updated_at'], users)

# ---------------------------------------------------------------- each client's own program copy
for c in C:
    if c['kind'] == 'new':
        continue
    for key, name in (('pid', c['prog']), ('qid', c.get('queued'))):
        if name:
            c[key] = uid('prog', c['n'], name)
            out.append(f"select pg_temp.copy_for('{PROGRAMS[name]['id']}', '{c['id']}', '{c[key]}');\n")

# ---------------------------------------------------------------- training
BASE = [
    ('Rack Pull', 150), ('Deadlift (Conventional)', 140), ('Trap Bar Deadlift', 125), ('Romanian Deadlift (Barbell)', 100), ('Romanian Deadlift (Dumbbell)', 24),
    ('Good Morning', 60), ('Pause Squat', 90), ('Front Squat', 85), ('Back Squat', 110), ('Hack Squat', 120), ('Leg Press', 170), ('Goblet Squat', 28),
    ('Dumbbell Squat', 22), ('Close Grip Bench', 75), ('Floor Press', 80), ('Incline Barbell Bench', 75), ('Barbell Bench Press', 90),
    ('Incline Dumbbell Press', 30), ('Dumbbell Bench Press', 32), ('Machine Chest Press', 70), ('Pec Deck', 50), ('Cable Chest Fly', 15),
    ('Barbell Overhead Press', 55), ('Push Press', 65), ('Dumbbell Shoulder Press', 22), ('Machine Shoulder Press', 50), ('Arnold Press', 18),
    ('Cable Lateral Raise', 7.5), ('Lateral Raise', 10), ('Reverse Pec Deck', 40), ('Face Pull', 25), ('Pendlay Row', 75), ('Barbell Row', 80),
    ('T-Bar Row', 60), ('Chest Supported Dumbbell Row', 26), ('Renegade Row', 14), ('Dumbbell Row', 34), ('Machine Row', 60), ('Cable Row', 65),
    ('Single Arm Lat Pulldown', 30), ('Lat Pulldown', 65), ('Hip Thrust (Barbell)', 120), ('Hip Thrust (Dumbbell)', 30), ('Hip Abduction', 60),
    ('Cable Kickback', 15), ('Leg Curl', 45), ('Leg Extension', 55), ('Seated Calf Raise', 50), ('Skull Crusher', 35), ('EZ Bar Curl', 35),
    ('Barbell Bicep Curl', 40), ('Dumbbell Bicep Curl', 14), ('Hammer Curl', 16), ('Incline Dumbbell Curl', 12), ('Bayesian Curl', 12),
    ('Tricep Pushdown', 30), ('Overhead Tricep Extension (Cable)', 25), ('Overhead Tricep Extension (Dumbbell)', 22), ('Kettlebell Swing', 24),
    ('Farmers Walk', 32), ('Dumbbell Thruster', 16), ('Power Clean', 80), ('Cable Crunch', 40), ('Pallof Press', 15), ('Medicine Ball Slam', 8),
    ('Medicine Ball Throw', 6), ('Turkish Get Up', 16), ('Bulgarian Split Squat', 16), ('Reverse Lunge', 12), ('Step Up', 10), ('Weighted Plank', 10),
]
TIMED = re.compile(r'\d+\s*(s|min|m)\b')


def base_kg(name):
    for k, v in BASE:
        if k in name:
            return v
    return 0


def step(eq):
    return 2 if eq in ('dumbbell', 'kettlebell') else 2.5


def reps_of(r):
    if 'many' in r:
        return (8, 15)
    nums = [int(x) for x in re.findall(r'\d+', r)]
    if not nums:
        return None
    return (nums[0], nums[1]) if len(nums) > 1 and '-' in r else (nums[0], nums[0])


def dow_of(n):  # day 0 is treated as a Monday, for spacing only
    return (0 - n) % 7


sched, logs, sets, assigns = [], [], [], []
set_logs, ex_ids = [], {}
for c in C:
    if c['kind'] == 'new':
        continue
    prog = PROGRAMS[c['prog']]
    weeks = int(re.match(r'(\d+)-Week', prog['name']).group(1))
    start = c['start'] * 7 + 1
    assigns.append([uid('assign', c['n']), c['id'], c['pid'], COACH, d(start), True, False, ts(start, '09:00')])
    plan = [n for n in range(start, -15, -1) if dow_of(n) in c['days'] and n > start - weeks * 7]
    last_done = c.get('last', 0)
    strength = (0.62 if c['sex'] == 'F' else 1.0) * c.get('str', 1.0)
    k = 0
    recent_missed = False
    for n in plan:
        dd = prog['days'][k % len(prog['days'])]
        k += 1
        pw = day_copy(c['id'], dd['id'])
        sw = uid('sw', c['n'], n)
        sched.append([sw, c['id'], pw, d(n), COACH, ts(start, '09:00')])
        if n <= 0:
            continue
        if c['kind'] in ('quiet', 'away', 'paused', 'back'):
            done = n >= last_done and rnd.random() < 0.85
        elif c['kind'] == 'missed':
            past = [m for m in plan if m > 0]
            done = n not in past[-2:] and rnd.random() < 0.9
        else:
            done = n <= 10 or rnd.random() < 0.88 or recent_missed
        recent_missed = not done
        if not done:
            continue
        wk = (start - n) / 7
        log = uid('log', c['n'], n)
        hh = rnd.choice(['06:10', '12:15', '17:40', '18:20'])
        set_logs.append([len(set_logs), log, c['id'], sw, ts(n, hh)])
        li = len(set_logs) - 1
        vol = 0
        keep_sets = n <= 35
        for e in dd['ex'] or []:
            rr = reps_of(e['reps'] or '')
            if not rr or TIMED.search(e['reps'] or '') or e['mg'] == 'Cardio':
                continue
            kg = base_kg(e['name'])
            if kg:
                kg = kg * strength * (0.88 + 0.025 * wk)
                kg = max(step(e['eq']), round(kg / step(e['eq'])) * step(e['eq']))
            for s in range(1, (e['sets'] or 3) + 1):
                reps = rnd.randint(rr[0], rr[1]) if s < (e['sets'] or 3) else rr[0] + (1 if rnd.random() < 0.3 else 0)
                if keep_sets:
                    xi = ex_ids.setdefault(e['eid'], len(ex_ids))
                    sets.append([li, xi, s, reps, kg if kg else None])
                vol += (kg or 0) * reps
        logs.append([log, c['id'], pw, ts(n, hh), True, ts(n, hh), round(vol), sw, rnd.choice([3, 4, 4, 5, 5])])
    # The next block, lined up to start the day after this one ends.
    if c.get('qid'):
        qprog = PROGRAMS[c['queued']]
        qstart = start - weeks * 7  # days ago (negative: ahead)
        assigns.append([uid('assign-next', c['n']), c['id'], c['qid'], COACH, d(qstart), False, True, ts(1, '09:00')])
        k = 0
        for n in range(qstart, qstart - 14, -1):
            if dow_of(n) in c['days']:
                dd = qprog['days'][k % len(qprog['days'])]
                k += 1
                sched.append([uid('sw-next', c['n'], n), c['id'], day_copy(c['id'], dd['id']), d(n), COACH, ts(1, '09:00')])

insert('public.program_assignments', ['id', 'client_id', 'program_id', 'assigned_by', 'start_date', 'is_active', 'queued', 'created_at'], assigns)
insert('public.scheduled_workouts', ['id', 'client_id', 'program_workout_id', 'scheduled_date', 'created_by', 'created_at'], sched)
insert('public.workout_logs', ['id', 'client_id', 'program_workout_id', 'logged_at', 'completed', 'completed_at', 'total_volume_kg', 'scheduled_workout_id', 'session_rating'], logs)
out.append('create temp table sample_l (i int, id uuid, client uuid, sw uuid, at timestamptz) on commit drop;\n')
insert('sample_l', ['i', 'id', 'client', 'sw', 'at'], set_logs)
out.append('create temp table sample_x (i int, id uuid) on commit drop;\n')
insert('sample_x', ['i', 'id'], [[i, e] for e, i in ex_ids.items()])
for i in range(0, len(sets), 1500):
    vals = ',\n'.join('(' + ', '.join(q(v) for v in r) + ')' for r in sets[i:i + 1500])
    out.append('insert into public.workout_set_logs (client_id, scheduled_workout_id, exercise_id, set_number, reps_completed, weight_kg, logged_at, workout_log_id)\n'
               'select l.client, l.sw, x.id, v.s, v.r, v.kg::numeric, l.at, l.id from (values\n' + vals + ') as v(l, e, s, r, kg)\n'
               'join sample_l l on l.i = v.l join sample_x x on x.i = v.e join public.exercises ex on ex.id = x.id;\n')

# ---------------------------------------------------------------- check-ins
NOTES = ['Good week, felt strong on everything.', 'Busy at work but got every session in.', 'Sleep was average, energy dipped midweek.',
         'Legs were wrecked after Monday, in a good way.', 'Ate out twice but stayed on track otherwise.', 'Loving the program.',
         'Bit sore in the lower back after deadlifts, nothing major.', 'Hit a PB, stoked.', 'Hard week mentally but turned up anyway.',
         'Struggled with water intake, will work on it.', 'Felt flat on Thursday, better by the weekend.', 'Steps were up this week.']
LATEST = {
    'Grace Turner': 'Hip thrusts felt amazing this week. Can we add a fourth lower day?',
    'Amelia Ward': 'Ran 14 km on Sunday! Legs a bit heavy for Monday squats though.',
    'Zara Ahmed': 'Down 1.2 kg since starting. The 20 minute sessions are perfect with work.',
    'Jordan Mills': 'Work has been mental, missed two. Back on it this week.',
    "Sarah O'Neill": 'Struggled to get in this week, kids were sick.',
    'Tyler Brooks': 'Rough fortnight, sorry. Will get back to it.',
    'Nathan Wood': 'Travelling for work, hotel gym is rubbish.',
    'Kate Morrison': 'Sorry, been flat out.',
}
REPLIES = ['Great work this week. Keep stacking these.', 'Love it. Same plan next week, add a little weight where it felt easy.',
           'Nice. Sleep is the next lever, aim for lights out by 10:30.', 'Proud of you for turning up on the hard days. That is the whole game.',
           'Good stuff. Let me know if the back is still tight on Monday and we will adjust.', 'Massive. Keep the protein up and we roll on.']
ci_rows, ci_dates = [], []
for c in C:
    if c['kind'] == 'new':
        continue
    n = c['ci']
    newest = True
    while n <= c['joined'] * 7:
        cid = uid('ci', c['n'], n)
        note = LATEST.get(c['n']) if newest else rnd.choice(NOTES)
        owed = newest and c.get('await_')
        scores = (rnd.randint(3, 5), rnd.randint(2, 5), rnd.randint(3, 5))
        if newest and c['kind'] in ('missed', 'quiet', 'away'):
            scores = (2, rnd.randint(2, 3), 3)
        ci_rows.append([cid, c['id'], scores[0], scores[1], scores[2], note, None if owed else rnd.choice(REPLIES), None if owed else ts(max(n - 1, 0), '08:15')])
        ci_dates.append((cid, n, '19:30' if n % 2 else '20:10'))
        newest = False
        n += 7
insert('public.checkins', ['id', 'client_id', 'training_score', 'energy_score', 'mood_score', 'blocker', 'coach_reply', 'replied_at'], ci_rows)
vals = ',\n'.join(f"('{cid}'::uuid, {n}, '{hh}')" for cid, n, hh in ci_dates)
out.append(f"update public.checkins c set submitted_at = pg_temp.ts(v.n, v.hh), created_at = (pg_temp.ts(v.n, v.hh) at time zone 'Australia/Adelaide')\n"
           f"from (values\n{vals}) as v(id, n, hh) where c.id = v.id;\n")

daily = []
DAILY_NOTES = ['Slept like a log.', 'Bit tired, big day at work.', 'Legs sore from yesterday.', 'Feeling great.', 'Kids up early again.']
for c in C:
    if c['kind'] == 'new':
        continue
    lastd = c.get('last', 0)
    for n in range(max(1, lastd), 15):
        if c['kind'] == 'engaged' and rnd.random() < 0.7 or c['kind'] != 'engaged' and n == lastd:
            daily.append([uid('daily', c['n'], n), c['id'], d(n), rnd.randint(2, 5), rnd.randint(2, 5), rnd.randint(1, 4),
                          rnd.choice(DAILY_NOTES) if rnd.random() < 0.2 else None, ts(n, '07:30')])
insert('public.daily_checkins', ['id', 'client_id', 'checkin_date', 'energy', 'sleep', 'soreness', 'note', 'created_at'], daily)

weights = []
for c in C:
    if c['kind'] == 'new':
        continue
    w0, per_week = c['w']
    lastd = c.get('last', 0)
    n = c['joined'] * 7
    while n >= max(lastd, 1):
        kg = round(w0 + per_week * (c['joined'] - n / 7) + rnd.uniform(-0.3, 0.3), 1)
        weights.append([uid('w', c['n'], n), c['id'], c['user'], kg, d(n), ts(n, '06:45')])
        n -= rnd.choice([3, 4, 5, 7])
insert('public.body_weight_logs', ['id', 'client_id', 'logged_by', 'weight_kg', 'logged_date', 'created_at'], weights)

meas = []
for c in C:
    if not c.get('meas'):
        continue
    f = c['sex'] == 'F'
    for j, n in enumerate(range(min(c['joined'] * 7, 84), 0, -28)):
        meas.append([uid('m', c['n'], n), c['id'], d(n), round((76 if f else 94) - 0.8 * j + rnd.uniform(-0.3, 0.3), 1),
                     round((98 if f else 102) + rnd.uniform(-0.4, 0.4), 1), round((90 if f else 108) + 0.3 * j, 1), round((30 if f else 38) + 0.2 * j, 1),
                     round((56 if f else 60) + 0.2 * j, 1), c['user'], ts(n, '07:00')])
    meas.append([uid('m', c['n'], 1), c['id'], d(1), round((71 if f else 90) + rnd.uniform(-0.3, 0.3), 1), round((97 if f else 101), 1),
                 round((91 if f else 109), 1), round((31 if f else 39), 1), round((57 if f else 61), 1), c['user'], ts(1, '07:00')])
insert('public.body_measurements', ['id', 'client_id', 'measured_on', 'waist_cm', 'hips_cm', 'chest_cm', 'arm_cm', 'thigh_cm', 'logged_by', 'created_at'], meas)

# ---------------------------------------------------------------- messages and reach-outs
by = {c['n']: c for c in C}
M = []


def msg(name, who, n, hh, body, read=True):
    if name not in by:
        return  # DRY run without this client
    c = by[name]
    M.append([uid('msg', name, n, hh, body[:20]), c['id'], COACH if who == 'coach' else c['user'], body, ts(n, hh), ts(n, '21:00') if read and n > 0 else None])


msg('Grace Turner', 'client', 5, '07:12', 'Can I swap Friday to Saturday this week? Work drinks.')
msg('Grace Turner', 'coach', 5, '08:40', 'All good, moved it to Saturday.')
msg('Daniel Kim', 'client', 4, '18:30', 'Should I take a deload before the meet or push through?')
msg('Daniel Kim', 'coach', 4, '19:05', 'Deload week 7, then we peak. I will set it up.')
msg('Daniel Kim', 'client', 1, '18:41', 'Squatted 180 for a double tonight!!', read=False)
msg('Harrison Lane', 'client', 0, '07:05', 'Is it fine to train fasted in the morning?', read=False)
msg('Harrison Lane', 'client', 0, '07:06', 'I usually just have a coffee', read=False)
msg('Oscar Reid', 'client', 1, '20:02', 'Hammy felt tight after sprints. Skip the RDLs Thursday?', read=False)
msg('Lily Chen', 'client', 3, '12:10', 'Got my first chin-up!!!')
msg('Lily Chen', 'coach', 3, '12:30', 'YES. Told you. Next goal: three in a row.')
msg('Ruby Evans', 'coach', 9, '10:00', 'Welcome aboard Ruby. Your first week is on the Training tab. Start light and ask me anything.')
msg('Ruby Evans', 'client', 9, '10:20', 'Thanks! A bit nervous but excited.')
msg('Tyler Brooks', 'coach', 4, '10:05', "Hey Tyler, haven't seen you in the app this week. All good?")
msg('Ella Hughes', 'client', 16, '09:00', 'Off to Bali for two weeks! See you when I get back.')
msg('Ella Hughes', 'coach', 16, '09:15', 'Have the best time. Your break is set, nothing due while you are away.')
insert('public.coach_messages', ['id', 'client_id', 'sender_id', 'body', 'created_at', 'read_at'], M)

reach = []
for c in C:
    if c.get('reach'):
        kind, sent, remind = c['reach']
        reach.append([uid('reach', c['n']), c['id'], COACH, kind, 'app', "Hey Tyler, haven't seen you in the app this week. All good?", ts(sent, '10:05'), d(remind)])
insert('public.reach_outs', ['id', 'client_id', 'coach_id', 'kind', 'channel', 'body', 'sent_at', 'remind_on'], reach)

insert('public.pt_notes', ['id', 'client_id', 'pt_id', 'text', 'created_at'],
       [[uid('note', c['n']), c['id'], COACH, c['note'], ts(max(c['joined'] * 7 - 1, 1), '11:00')] for c in C if c.get('note')])

# ---------------------------------------------------------------- starting answers and check-in tasks
intake = []
for c in C:
    if c.get('intake'):
        goals, days, eq, exp = c['intake']
        intake.append([c['id'], goals, None, None, len(days), days, eq, exp, ts(c['joined'] * 7, '19:00'), ts(c['joined'] * 7, '19:00')])
insert('public.client_intake', ['client_id', 'goals', 'goal_note', 'injuries', 'days_per_week', 'training_days', 'equipment', 'experience', 'created_at', 'updated_at'], intake)
tasks = []
for c in C:
    if c.get('task'):
        kind, every, start = c['task']
        tasks.append([uid('task', c['n']), c['id'], kind, every, d(start), True, COACH, ts(start + 3, '09:00')])
insert('public.client_tasks', ['id', 'client_id', 'kind', 'every_days', 'start_date', 'active', 'created_by', 'created_at'], tasks)

# ---------------------------------------------------------------- habits, food, water
HABITS = {'steps': ('8,000 steps', '👟'), 'sleep': ('In bed by 10:30', '😴'), 'water': ('3 litres of water', '💧'), 'protein': ('Protein at every meal', '🥚')}
habits, hlogs = [], []
for c in C:
    if c.get('habit'):
        h = c['habit']
        hid = uid('habit', c['n'], h)
        habits.append([hid, HABITS[h][0], HABITS[h][1], 'Daily', 7, c['id'], COACH, True, ts(21, '09:00')])
        for n in range(c.get('last', 0), 21):
            if rnd.random() < (0.6 if n == 0 else 0.76):
                hlogs.append([uid('hl', c['n'], h, n), hid, c['id'], d(n), True])
insert('public.habits', ['id', 'name', 'icon', 'frequency', 'target_per_week', 'client_id', 'created_by', 'is_active', 'created_at'], habits)
insert('public.habit_logs', ['id', 'habit_id', 'client_id', 'completed_date', 'completed'], hlogs)

for name, t in (('Daniel Kim', (2900, 190, 330, 85)), ('Grace Turner', (1850, 140, 190, 60)), ('Zara Ahmed', (1850, 140, 190, 60))):
    if name in by:
        out.append(f"update public.clients set calorie_target = {t[0]}, protein_target_g = {t[1]}, carbs_target_g = {t[2]}, fats_target_g = {t[3]} where id = '{by[name]['id']}';\n")
FOOD = {
    'breakfast': [('Greek yoghurt, berries and oats', 380, 32, 45, 8), ('Scrambled eggs on sourdough', 420, 26, 34, 19), ('Protein smoothie', 350, 35, 38, 7)],
    'lunch': [('Chicken, rice and veg', 560, 45, 62, 12), ('Tuna salad wrap', 480, 36, 44, 16), ('Leftover beef stir fry', 590, 42, 58, 18)],
    'dinner': [('Salmon, potatoes and greens', 640, 44, 48, 26), ('Chicken burrito bowl', 690, 48, 70, 20), ('Lean beef spaghetti bolognese', 720, 46, 82, 19)],
    'snack': [('Protein bar', 210, 20, 22, 7), ('Apple and peanut butter', 270, 8, 28, 15), ('Cottage cheese and pineapple', 190, 20, 18, 4)],
}
food = []
for c in C:
    if not c.get('food'):
        continue
    scale = 1.25 if c['sex'] == 'M' else 0.9
    for n in range(0, 10):
        if rnd.random() < 0.15 and n > 0:
            continue  # the odd day not logged
        for meal, opts in FOOD.items():
            if n == 0 and meal in ('dinner', 'snack'):
                continue
            name, kcal, p, cb, f = rnd.choice(opts)
            food.append([uid('food', c['n'], n, meal), c['id'], name, meal, round(kcal * scale), round(p * scale, 1), round(cb * scale, 1), round(f * scale, 1), d(n), 1, ts(n, '12:00')])
insert('public.food_logs', ['id', 'client_id', 'food_name', 'meal_type', 'calories', 'protein_g', 'carbs_g', 'fats_g', 'logged_at', 'servings', 'created_at'], food)
water = []
for c in C:
    if not c.get('water'):
        continue
    for n in range(0, 6):
        for j, ml in enumerate([500, 750, 500, 750] if n else [500, 750]):
            water.append([uid('water', c['n'], n, j), c['id'], c['user'], ml, d(n), ts(n, f'{8 + j * 3:02d}:30')])
insert('public.water_logs', ['id', 'client_id', 'logged_by', 'amount_ml', 'logged_date', 'created_at'], water)

ids = ', '.join(f"'{c['id']}'" for c in C)
out.append(f"""insert into public.personal_bests (client_id, exercise_id, pb_type, value, achieved_at)
select client_id, exercise_id, '1rm', round(max(case when reps_completed = 1 then weight_kg else weight_kg * (1 + reps_completed / 30.0) end), 1),
       (array_agg(logged_at order by case when reps_completed = 1 then weight_kg else weight_kg * (1 + reps_completed / 30.0) end desc))[1]
from public.workout_set_logs where client_id in ({ids}) and weight_kg > 0 group by client_id, exercise_id
union all
select client_id, exercise_id, 'best_set', max(weight_kg * reps_completed), (array_agg(logged_at order by weight_kg * reps_completed desc))[1]
from public.workout_set_logs where client_id in ({ids}) and weight_kg > 0 group by client_id, exercise_id
union all
select client_id, exercise_id, 'volume', round(max(v)), (array_agg(at order by v desc))[1] from (
  select client_id, exercise_id, workout_log_id, sum(weight_kg * reps_completed) v, max(logged_at) at
  from public.workout_set_logs where client_id in ({ids}) and weight_kg > 0 group by client_id, exercise_id, workout_log_id) x
group by client_id, exercise_id;
""")

head = f"""-- UNFNSHD: 20 made-up sample clients in Luke's own coach account, to see the coach side at scale.
-- Generated by tools/demo/build-luke-sample.py. Paste into the Supabase SQL Editor and Run.
-- Dates are relative to today (Adelaide). Runs once. To take it all out: supabase/demo/luke_sample_remove.sql.
-- Logins use {DOMAIN} with no password, so nobody can sign in as them.

begin;

create or replace function pg_temp.d(n int) returns date language sql stable as
$$ select (now() at time zone 'Australia/Adelaide')::date - n $$;
create or replace function pg_temp.ts(n int, hhmm text) returns timestamptz language sql stable as
$$ select ((now() at time zone 'Australia/Adelaide')::date - n + hhmm::time) at time zone 'Australia/Adelaide' $$;

-- A client's own copy of a program (like copy_program_for_client): every day, exercise and
-- set. Day ids are md5(client || original day) so the sessions below can point at them.
create or replace function pg_temp.copy_for(src uuid, cl uuid, newp uuid) returns void language plpgsql as $f$
declare dd record; e record; nd uuid; ne uuid;
begin
  insert into public.programs (id, name, description, created_by, is_on_demand, kind, client_id, created_at)
  select newp, name, description, '{COACH}', false, 'program', cl, now() from public.programs where id = src;
  for dd in select * from public.program_workouts where program_id = src loop
    nd := md5(cl::text || dd.id::text)::uuid;
    insert into public.program_workouts (id, program_id, name, day_number, week_number) values (nd, newp, dd.name, dd.day_number, dd.week_number);
    for e in select * from public.workout_exercises where program_workout_id = dd.id loop
      insert into public.workout_exercises (program_workout_id, exercise_id, sets, reps, rest_seconds, notes, superset_group, order_index)
      values (nd, e.exercise_id, e.sets, e.reps, e.rest_seconds, e.notes, e.superset_group, e.order_index) returning id into ne;
      insert into public.workout_exercise_sets (workout_exercise_id, set_number, set_type, reps, weight_kg, rpe, rest_seconds)
      select ne, s.set_number, s.set_type, s.reps, s.weight_kg, s.rpe, s.rest_seconds from public.workout_exercise_sets s where s.workout_exercise_id = e.id;
    end loop;
  end loop;
end $f$;

-- No notifications or pushes for any of this: the push trigger is off while it runs, the
-- in-app notifications it makes are removed at the end, and the trigger comes back on.
-- All one transaction, so if anything fails nothing changes.
alter table public.notifications disable trigger notifications_push;

do $$ begin
  if exists (select 1 from public.clients where email like '%{DOMAIN}') then
    raise exception 'The sample clients are already there. Run luke_sample_remove.sql first.';
  end if;
end $$;

"""
tail = """
delete from public.notifications where created_at = now();
alter table public.notifications enable trigger notifications_push;
"""
sql = head + ''.join(out) + tail + ('\nrollback;\n' if DRY else '\ncommit;\n')
assert chr(0x2014) not in sql
(Path(os.environ['DRY']) if DRY else ROOT / 'supabase/demo/luke_sample_seed.sql').write_text(sql)
print('clients', len(C), 'sessions', len(sched), 'logs', len(logs), 'sets', len(sets), 'checkins', len(ci_rows), 'daily', len(daily),
      'weights', len(weights), 'messages', len(M), 'food', len(food), 'bytes', len(sql))

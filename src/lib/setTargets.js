// The planned sets of one program exercise, and how they read. One place, so the coach's
// builder, the coach's client view and the client's app always show the same sets.
// A program exercise (a workout_exercises row) may have set rows (workout_exercise_sets):
// one per set, each with its own type, reps, kg, RPE and rest. Older exercises only have
// the summary columns (sets, reps, rest_seconds), which stand for that many equal sets.

// Every kind of set a coach can write. short: the letter in the Set column. one / many: how
// prescriptionText counts them. hint: what it means, shown to the client under the exercise.
// The database accepts exactly these values (set_type checks on workout_exercise_sets and
// workout_exercise_week_sets, migration 20261220093000_more_set_types).
export const SET_TYPES = [
  { value: 'normal', label: 'Working set', short: null },
  { value: 'warmup', label: 'Warm-up', short: 'W', hint: 'Warm-up: lighter, to get ready. Not counted in your sets.' },
  { value: 'drop', label: 'Drop set', short: 'D', one: 'drop set', many: 'drop sets', hint: 'Drop set: straight after the last set, lower the weight and keep going.' },
  { value: 'failure', label: 'To failure', short: 'F', hint: 'To failure: keep going until you cannot do another rep with good form.' },
  { value: 'myo', label: 'Myo-reps', short: 'M', one: 'myo-rep set', many: 'myo-rep sets', hint: 'Myo-reps: one hard set, then mini sets of 3 to 5 reps with about 5 breaths between. Log the total reps.' },
  { value: 'rest_pause', label: 'Rest-pause', short: 'RP', one: 'rest-pause set', many: 'rest-pause sets', hint: 'Rest-pause: go close to failure, rest 10 to 20 seconds, go again, repeat. Log the total reps.' },
  { value: 'pause', label: 'Pause reps', short: 'P', one: 'pause set', many: 'pause sets', hint: 'Pause reps: hold still for 2 seconds at the hardest point of every rep.' },
  { value: 'amrap', label: 'AMRAP', short: 'A', one: 'AMRAP set', many: 'AMRAP sets', hint: 'AMRAP: as many reps as you can with good form. Type how many you did.' },
  { value: 'backoff', label: 'Back-off set', short: 'B', one: 'back-off set', many: 'back-off sets', hint: 'Back-off set: lighter than your top set, same good form.' },
  { value: 'cluster', label: 'Cluster set', short: 'C', one: 'cluster set', many: 'cluster sets', hint: 'Cluster set: the reps split into small chunks with 15 to 20 seconds rest between. Log the total reps.' },
  { value: 'partials', label: 'Partial reps', short: 'Pa', one: 'set of partials', many: 'sets of partials', hint: 'Partial reps: a shorter range of motion, usually after full reps run out.' },
]
const TYPE = Object.fromEntries(SET_TYPES.map((t) => [t.value, t]))
export const setTypeOf = (value) => TYPE[value] ?? TYPE.normal

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
const clean = (v) => String(v ?? '').trim()

// The planned sets, in order: [{ type, reps, weight_kg, rpe, rest_seconds }].
// An exercise with no sets saved (an old row left blank) counts as one set, so every
// screen shows at least one row to tick.
export function plannedSets(ex) {
  const rows = ex?.workout_exercise_sets
  if (rows?.length) {
    return [...rows]
      .sort((a, b) => a.set_number - b.set_number)
      .map((r) => ({
        type: TYPE[r.set_type] ? r.set_type : 'normal',
        reps: clean(r.reps),
        weight_kg: num(r.weight_kg),
        rpe: num(r.rpe),
        rest_seconds: num(r.rest_seconds),
      }))
  }
  const count = Math.max(1, parseInt(ex?.sets, 10) || 1)
  // A summary like "12/10/8" (saved by the builder) splits back into one value per set.
  const parts = clean(ex?.reps).split('/').map((s) => s.trim())
  return Array.from({ length: count }, (_, i) => ({
    type: 'normal',
    reps: parts.length === count ? parts[i] : clean(ex?.reps),
    weight_kg: null,
    rpe: null,
    rest_seconds: num(ex?.rest_seconds),
  }))
}

// One week of a block can have its own sets (the coach's Progress grid saves them in
// workout_exercise_week_sets). forWeek gives the exercise with that week's sets in place of
// its usual ones, so every screen below reads them through plannedSets unchanged. No rows
// for that week (or no week): the exercise as it is.
export function forWeek(ex, week) {
  const rows = week ? ex?.workout_exercise_week_sets?.filter((r) => r.week_number === week) : null
  return rows?.length ? { ...ex, workout_exercise_sets: rows } : ex
}

export function exercisesForWeek(list, week) {
  return week ? (list ?? []).map((ex) => forWeek(ex, week)) : list
}

// True when the coach has written anything at all for this exercise.
export function hasPrescription(ex) {
  return !!(ex?.workout_exercise_sets?.length || ex?.sets != null || clean(ex?.reps) || ex?.rest_seconds != null)
}

export function restLabel(s) {
  if (!s) return ''
  if (s % 60 === 0) return `${s / 60} min`
  return s <= 90 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// "10" -> "10 reps", "8-12" -> "8-12 reps", "30s" or "AMRAP" stay as written.
export function repsLabel(r) {
  const v = clean(r)
  if (!v) return ''
  return /^\d+(\s*-\s*\d+)?$/.test(v) ? `${v.replace(/\s/g, '')} ${v === '1' ? 'rep' : 'reps'}` : v
}

const same = (list) => list.length > 0 && list.every((v) => v === list[0])

// One line for an exercise: "1 warm-up + 3 sets · 12, 10, 8 reps · 60 kg · RPE 8 · 90s rest".
// Empty when nothing is set (the coach has not filled it in yet).
export function prescriptionText(ex) {
  if (!hasPrescription(ex)) return ''
  const sets = plannedSets(ex)
  const warm = sets.filter((s) => s.type === 'warmup')
  const work = sets.filter((s) => s.type !== 'warmup')
  const main = work.length ? work : sets
  const parts = []
  parts.push(warm.length && work.length ? `${plural(warm.length, 'warm-up')} + ${plural(work.length, 'set')}` : plural(sets.length, 'set'))
  const reps = main.map((s) => s.reps)
  if (reps.some(Boolean)) parts.push(same(reps) ? repsLabel(reps[0]) : `${reps.map((r) => r || '-').join(', ')} reps`)
  const kg = main.map((s) => s.weight_kg).filter((v) => v != null)
  if (kg.length) parts.push(same(kg) ? `${kg[0]} kg` : `${Math.min(...kg)} to ${Math.max(...kg)} kg`)
  const rpe = main.map((s) => s.rpe).filter((v) => v != null)
  if (rpe.length) parts.push(same(rpe) ? `RPE ${rpe[0]}` : `RPE ${Math.min(...rpe)} to ${Math.max(...rpe)}`)
  const rest = main.map((s) => s.rest_seconds).filter(Boolean)
  if (rest.length) parts.push(same(rest) ? `${restLabel(rest[0])} rest` : `${restLabel(Math.min(...rest))} to ${restLabel(Math.max(...rest))} rest`)
  for (const t of SET_TYPES) {
    if (!t.one) continue
    const n = sets.filter((s) => s.type === t.value).length
    if (n) parts.push(plural(n, t.one, t.many))
  }
  const fails = sets.filter((s) => s.type === 'failure').length
  if (fails) parts.push(fails === 1 ? 'last set to failure' : `${fails} sets to failure`)
  return parts.join(' · ')
}

// What each special kind of set in an exercise means, once per kind, for the client.
export function setTypeHints(ex) {
  const seen = new Set(plannedSets(ex).map((s) => s.type))
  return SET_TYPES.filter((t) => t.hint && seen.has(t.value) && t.value !== 'warmup').map((t) => ({ short: t.short, text: t.hint }))
}

// One set as a short line, for a set row: "12 reps · 60 kg · RPE 8".
export function setText(s) {
  return [repsLabel(s.reps), s.weight_kg != null ? `${s.weight_kg} kg` : '', s.rpe != null ? `RPE ${s.rpe}` : ''].filter(Boolean).join(' · ')
}

// The summary columns saved next to the set rows (older screens and the AI read these):
// how many sets, the reps ("10" when every working set is the same, "12/10/8" when not)
// and the usual rest.
export function summaryColumns(sets) {
  const work = sets.filter((s) => s.type !== 'warmup')
  const main = work.length ? work : sets
  const reps = main.map((s) => clean(s.reps))
  const rests = main.map((s) => num(s.rest_seconds)).filter(Boolean)
  const repsSummary = !reps.some(Boolean) ? null : same(reps) ? reps[0] : reps.map((r) => r || '-').join('/')
  return {
    sets: sets.length || null,
    reps: repsSummary ? repsSummary.slice(0, 60) : null,
    rest_seconds: rests.length ? rests[rests.length - 1] : null,
  }
}

// Supersets: exercises next to each other that share a superset_group. Returns
// { [exerciseRowId]: { letter, first, last } } for exercises in a superset of 2 or more.
// Letters run through the whole session, one per block (see exerciseLabels), so a
// superset's letter matches its labels: A, then B1 and B2, then C.
export function supersets(list) {
  const out = {}
  walkBlocks(list, (i, j, L) => {
    if (j > i) for (let k = i; k <= j; k++) out[list[k].id] = { letter: L, first: k === i, last: k === j }
  })
  return out
}

// The label next to each exercise, the same on every screen: A, B1, B2, C, D, E1, E2...
// One letter per block (an exercise on its own, or a superset), numbered inside a superset.
export function exerciseLabels(list) {
  const out = {}
  walkBlocks(list, (i, j, L) => {
    for (let k = i; k <= j; k++) out[list[k].id] = j > i ? `${L}${k - i + 1}` : L
  })
  return out
}

// Letters past Z go AA, AB... (sessions that long are rare).
const letterAt = (n) => (n < 26 ? String.fromCharCode(65 + n) : letterAt(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)))

function walkBlocks(list, fn) {
  let n = 0
  let i = 0
  while (i < list.length) {
    const g = list[i].superset_group
    let j = i
    while (g != null && j + 1 < list.length && list[j + 1].superset_group === g) j++
    fn(i, j, letterAt(n++))
    i = j + 1
  }
}

// The exercises in blocks: a superset is one block, any other exercise is a block of its own.
export function blocks(list) {
  const marks = supersets(list)
  const out = []
  for (const ex of list) {
    const m = marks[ex.id]
    if (m && !m.first) out[out.length - 1].push(ex)
    else out.push([ex])
  }
  return out
}

// The label of each set in the Set column: W, D, F, M and so on for a special set (SET_TYPES),
// otherwise the working set's number (warm-ups are not counted, as in Hevy). total can be
// more than the plan (sets the client added), which count on as working sets.
export function setLabels(sets, total = sets.length) {
  const out = []
  let k = 0
  for (let i = 0; i < total; i++) {
    const short = setTypeOf(sets[i]?.type).short
    if (short && i < sets.length) out.push(short)
    else out.push(String(++k))
  }
  return out
}

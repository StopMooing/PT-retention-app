// What a finished session celebrates, worked out from the client's own logged sets (so
// history brought over from another app counts too).
// Per lift, against every earlier session of that lift:
//   heaviest  the heaviest weight lifted, any reps
//   reps      the heaviest weight for at least 10, 5 or 3 reps (12 reps at a weight counts
//             for its 10); the biggest of those that is new is shown
//   most_reps bodyweight lifts (no weight): the most reps in one set
//   volume    the most weight x reps for that lift in one session
// A lift done for the first time has nothing to beat: it is a starting point, not a record.
export const REP_MARKS = [10, 5, 3]

const r1 = (n) => Math.round(n * 10) / 10

function bests(sets) {
  const b = { heaviest: 0, reps: {}, mostReps: 0, volume: 0 }
  for (const s of sets) {
    const w = Number(s.weight_kg) || 0
    const n = Number(s.reps_completed) || 0
    if (n <= 0) continue
    if (w > 0) {
      if (w > b.heaviest) b.heaviest = w
      for (const m of REP_MARKS) if (n >= m && w > (b.reps[m] ?? 0)) b.reps[m] = w
    } else if (n > b.mostReps) b.mostReps = n
  }
  return b
}

function volumeOf(sets) {
  return sets.reduce((t, s) => t + (Number(s.weight_kg) || 0) * (Number(s.reps_completed) || 0), 0)
}

// today: [{ exerciseId, exerciseName, rows: [{ weight_kg, reps_completed }] }]
// previous: earlier sets of this client for those lifts:
//   [{ exercise_id, weight_kg, reps_completed, workout_log_id }]
const r2 = (n) => Math.round(n * 100) / 100

export function sessionRecords(today, previous) {
  const byLift = {}
  for (const s of previous ?? []) (byLift[s.exercise_id] ||= []).push(s)
  const records = []
  const firsts = []
  for (const { exerciseId, exerciseName, rows, jumpOrThrow, measure } of today) {
    const before = byLift[exerciseId] ?? []
    // Jumps: the record is how far or how high. Throws: no records (speed, not load).
    if (jumpOrThrow) {
      if (!measure) continue
      const far = (list) => Math.max(0, ...list.map((s) => Number(s.distance_cm) || 0))
      const was = far(before), now = far(rows)
      if (now > 0 && was === 0) { firsts.push(exerciseName); continue }
      if (now > was) {
        const m = measure === 'distance'
        records.push({ exerciseId, exerciseName, lines: [{ kind: 'jump', label: m ? 'Furthest jump' : 'Highest jump', value: m ? r2(now / 100) : Math.round(now), unit: m ? 'm' : 'cm', previous: m ? r2(was / 100) : Math.round(was) }] })
      }
      continue
    }
    if (!before.some((s) => Number(s.reps_completed) > 0)) { firsts.push(exerciseName); continue }
    const was = bests(before)
    const now = bests(rows)
    const lines = []
    if (now.heaviest > was.heaviest && was.heaviest > 0) lines.push({ kind: 'heaviest', label: 'Heaviest ever', value: r1(now.heaviest), unit: 'kg', previous: r1(was.heaviest) })
    const mark = REP_MARKS.find((m) => now.reps[m] > (was.reps[m] ?? 0) && was.reps[m] > 0)
    if (mark) lines.push({ kind: 'reps', reps: mark, label: `Heaviest for ${mark} reps`, value: r1(now.reps[mark]), unit: 'kg', previous: r1(was.reps[mark]) })
    if (now.mostReps > was.mostReps && was.mostReps > 0) lines.push({ kind: 'most_reps', label: 'Most reps in a set', value: now.mostReps, unit: 'reps', previous: was.mostReps })
    const perLog = {}
    for (const s of before) if (s.workout_log_id) perLog[s.workout_log_id] = (perLog[s.workout_log_id] ?? 0) + (Number(s.weight_kg) || 0) * (Number(s.reps_completed) || 0)
    const bestVol = Math.max(0, ...Object.values(perLog))
    const vol = volumeOf(rows)
    if (vol > bestVol && bestVol > 0) lines.push({ kind: 'volume', label: 'Best session total', value: Math.round(vol), unit: 'kg', previous: Math.round(bestVol) })
    if (lines.length) records.push({ exerciseId, exerciseName, lines })
  }
  // Heaviest-ever lifts first, then the rest in session order.
  records.sort((a, b) => (b.lines[0].kind === 'heaviest') - (a.lines[0].kind === 'heaviest'))
  return { records, firsts }
}

/* ---------- "That's about 3 hippos" ---------- */
const THINGS = [
  { one: 'pigeon', many: 'pigeons', kg: 0.35 },
  { one: 'Labrador', many: 'Labradors', kg: 30 },
  { one: 'baby elephant', many: 'baby elephants', kg: 100 },
  { one: 'grand piano', many: 'grand pianos', kg: 400 },
  { one: 'polar bear', many: 'polar bears', kg: 450 },
  { one: 'dairy cow', many: 'dairy cows', kg: 700 },
  { one: 'small car', many: 'small cars', kg: 1200 },
  { one: 'hippo', many: 'hippos', kg: 1500 },
  { one: 'rhino', many: 'rhinos', kg: 2300 },
  { one: 'African elephant', many: 'African elephants', kg: 6000 },
  { one: 'T-rex', many: 'T-rexes', kg: 8000 },
  { one: 'double-decker bus', many: 'double-decker buses', kg: 12000 },
  { one: 'humpback whale', many: 'humpback whales', kg: 30000 },
]

// A fun comparison for kg lifted: something that fits 1 to 12 times (or a lot of pigeons
// for a light session). seed (the session id) picks one, so it stays the same on a re-open.
export function liftedLike(kg, seed = '') {
  if (!(kg > 0)) return null
  const fits = THINGS.filter((t) => t.kg > 1 && kg / t.kg >= 1 && kg / t.kg <= 12)
  const pick = fits.length
    ? fits[[...String(seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % fits.length]
    : THINGS[0]
  const n = kg / pick.kg
  const shown = pick === THINGS[0] ? Math.max(10, Math.round(n / 10) * 10) : n < 3 ? Math.round(n * 2) / 2 : Math.round(n)
  const word = shown === 1 ? pick.one : pick.many
  const article = /^[AEIOUaeiou]/.test(pick.one) ? 'an' : 'a'
  return shown === 1 ? `That's about the weight of ${article} ${word}.` : `That's about ${shown.toLocaleString('en-AU')} ${word}.`
}

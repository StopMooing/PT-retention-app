import assert from 'node:assert/strict'
import { sessionRecords, liftedLike } from './sessionRecords.js'
import { sessionEffort, effortLine } from './effort.js'

const set = (w, r, log = 'old') => ({ exercise_id: 'curl', weight_kg: w, reps_completed: r, workout_log_id: log })
// Tonight's Hammer Curl: 16x12, 16x9, 16x8 after 15x10, 15x12, 15x9 last time.
{
  const prev = [set(15, 10), set(15, 12), set(15, 9)]
  const { records, firsts } = sessionRecords([{ exerciseId: 'curl', exerciseName: 'Hammer Curl', rows: [{ weight_kg: 16, reps_completed: 12 }, { weight_kg: 16, reps_completed: 9 }, { weight_kg: 16, reps_completed: 8 }] }], prev)
  assert.equal(firsts.length, 0)
  const kinds = records[0].lines.map((l) => l.kind)
  assert.deepEqual(kinds, ['heaviest', 'reps'])
  assert.equal(records[0].lines[1].reps, 10) // 12 reps counts for the 10
  assert.equal(records[0].lines[0].previous, 15)
}
// First time: a starting point, not a record.
{
  const { records, firsts } = sessionRecords([{ exerciseId: 'row', exerciseName: 'T-Bar Row', rows: [{ weight_kg: 50, reps_completed: 8 }] }], [])
  assert.equal(records.length, 0)
  assert.deepEqual(firsts, ['T-Bar Row'])
}
// Same weight, more volume: only the volume record.
{
  const { records } = sessionRecords([{ exerciseId: 'curl', exerciseName: 'C', rows: [{ weight_kg: 15, reps_completed: 12 }, { weight_kg: 15, reps_completed: 12 }, { weight_kg: 15, reps_completed: 12 }] }], [set(15, 10), set(15, 12), set(15, 9)])
  assert.deepEqual(records[0].lines.map((l) => l.kind), ['volume'])
}
// 9 reps does not count for 10.
{
  const { records } = sessionRecords([{ exerciseId: 'curl', exerciseName: 'C', rows: [{ weight_kg: 14, reps_completed: 9 }] }], [set(12, 10), set(15, 3)])
  assert.equal(records[0].lines[0].reps, 5)
}
// Bodyweight: most reps.
{
  const { records } = sessionRecords([{ exerciseId: 'dip', exerciseName: 'Dip', rows: [{ weight_kg: 0, reps_completed: 12 }] }], [{ exercise_id: 'dip', weight_kg: 0, reps_completed: 10, workout_log_id: 'a' }])
  assert.equal(records[0].lines[0].kind, 'most_reps')
}
assert.match(liftedLike(4532.5, 'abc'), /^That's about/)
assert.match(liftedLike(300, 'x'), /pigeons|Labradors|baby elephants/)
assert.equal(liftedLike(0), null)
for (const kg of [35, 450, 4532, 25000, 200000]) assert.ok(liftedLike(kg, 's'))
assert.equal(sessionEffort({ session_rating: 3 }), 6)
assert.equal(sessionEffort({ session_rpe: 8, session_rating: 2 }), 8)
assert.equal(effortLine({ session_rpe: 8 }), 'Felt: Hard 8/10')
console.log('sessionRecords: all good', liftedLike(4532.5, 'ba0d23d3'), liftedLike(300, 'x'))

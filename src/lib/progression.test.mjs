import assert from 'node:assert/strict'
import { nextWeight, topReps, stepFor } from './progression.js'
assert.equal(topReps('8-10'), 10); assert.equal(topReps('8'), 8); assert.equal(topReps('AMRAP'), null); assert.equal(topReps('30s'), null); assert.equal(topReps('12+4+4'), null)
assert.equal(stepFor({ equipment: 'dumbbell' }), 2); assert.equal(stepFor({ name: 'Back Squat (Barbell)' }), 2.5)
const bb = { name: 'Back Squat', equipment: 'barbell' }
// all sets hit the top: go up
assert.deepEqual(nextWeight([{ weight_kg: 110, reps: 6 }, { weight_kg: 110, reps: 6 }, { weight_kg: 110, reps: 6 }], '6', bb), { kg: 112.5, up: true, reps: 6, last: '110 kg × 6, 6, 6' })
// one short: stay
assert.equal(nextWeight([{ weight_kg: 110, reps: 6 }, { weight_kg: 110, reps: 5 }], '6', bb).up, false)
// range: needs the top of the range
assert.equal(nextWeight([{ weight_kg: 60, reps: 8 }, { weight_kg: 60, reps: 8 }], '8-10', bb).up, false)
assert.equal(nextWeight([{ weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 10 }], '8-10', bb).kg, 62.5)
// warm-ups at lower weight don't count against it
assert.equal(nextWeight([{ weight_kg: 40, reps: 10 }, { weight_kg: 100, reps: 5 }, { weight_kg: 100, reps: 5 }], '5', bb).kg, 102.5)
// a single top set that hit it is enough only if it was the only set
assert.equal(nextWeight([{ weight_kg: 100, reps: 5 }, { weight_kg: 90, reps: 8 }], '5', bb).up, false)
// nothing to go on
assert.equal(nextWeight([], '8', bb), null); assert.equal(nextWeight([{ weight_kg: 0, reps: 10 }], '10', bb), null); assert.equal(nextWeight([{ weight_kg: 20, reps: 10 }], 'AMRAP', bb), null)
console.log('progression ok')

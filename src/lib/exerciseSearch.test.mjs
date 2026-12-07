import assert from 'node:assert/strict'
import { searchExercises, matchesExercise } from './exerciseSearch.js'

const lib = [
  'American Hip Thrust (Barbell)', 'Arm Bar (Kettlebell)', 'B Stance Hip Thrust (Barbell)', 'Back Squat (Barbell)',
  'Band Assisted Pull Up', 'Chest Supported Row (Barbell)', 'Chest Supported T-Bar Row', 'Rear Delt Row (Barbell)',
  'Romanian Deadlift to Row (Barbell)', 'T-Bar Row', 'Bench Press (Barbell)', 'Bent Over Row (Barbell)',
].map((name, i) => ({ id: i, name }))
const names = (q) => searchExercises(lib, q).map((e) => e.name)

assert.equal(names('T-bar')[0], 'T-Bar Row')
assert.equal(names('T-bar')[1], 'Chest Supported T-Bar Row')
assert.equal(names('t bar row')[0], 'T-Bar Row')
assert.equal(names('tbar')[0], 'T-Bar Row'); assert.equal(names('tbar')[1], 'Chest Supported T-Bar Row')
assert.equal(names('T-bar row')[0], 'T-Bar Row')
assert.equal(names('barbell bench')[0], 'Bench Press (Barbell)')
assert.ok(!matchesExercise({ name: 'Back Squat (Barbell)' }, 'x'))
assert.ok(matchesExercise({ name: 'Curl', exercise_aliases: [{ alias: 'DB curl' }] }, 'db curl'))
console.log('exerciseSearch: all good')

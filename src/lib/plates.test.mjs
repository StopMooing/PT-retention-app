import assert from 'node:assert/strict'
import { platesFor, warmupSets, hasWarmupHelper, usesPlates } from './plates.js'

// 100 kg on a 20 kg bar: 40 a side, 25 + 15.
assert.deepEqual(platesFor(100), { perSide: [25, 15], loaded: 100, exact: true })
// 62.5: 21.25 a side.
assert.deepEqual(platesFor(62.5).perSide, [20, 1.25])
// Bar only and under the bar.
assert.deepEqual(platesFor(20), { perSide: [], loaded: 20, exact: true })
assert.deepEqual(platesFor(10), { perSide: [], loaded: 20, exact: false })
// Can't be made exactly: 101 kg loads 100.
assert.equal(platesFor(101).loaded, 100)
assert.equal(platesFor(101).exact, false)
// A 15 kg bar.
assert.deepEqual(platesFor(45, 15).perSide, [15])

// Warm-ups for 100 kg on a bar: bar x10, 40 x8, 60 x5, 80 x3.
assert.deepEqual(warmupSets(100, { bar: 20 }).map((s) => [s.kg, s.reps]), [[20, 10], [40, 8], [60, 5], [80, 3]])
// A light working weight gets fewer: 30 kg on a bar.
assert.deepEqual(warmupSets(30, { bar: 20 }).map((s) => s.kg), [20, 22.5])
// Dumbbells, no bar: 20 kg.
assert.deepEqual(warmupSets(20).map((s) => [s.kg, s.reps]), [[7.5, 8], [10, 5], [15, 3]])
assert.deepEqual(warmupSets(0), [])

assert.equal(hasWarmupHelper({ equipment: 'barbell', category: 'strength' }), true)
assert.equal(hasWarmupHelper({ equipment: 'bodyweight', category: 'strength' }), false)
assert.equal(hasWarmupHelper({ equipment: 'dumbbell', category: 'accessory' }), false)
assert.equal(usesPlates({ equipment: 'barbell' }), true)
assert.equal(usesPlates({ equipment: 'dumbbell' }), false)

console.log('plates tests passed')

// Bar warm-ups in 5 kg steps (whole plates a side): 80 kg.
assert.deepEqual(warmupSets(80, { bar: 20, step: 5 }).map((s) => s.kg), [20, 30, 45, 60])
console.log('bar step tests passed')

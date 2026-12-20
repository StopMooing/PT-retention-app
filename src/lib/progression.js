// What to lift today, from last session: if every set at the top weight reached the top of
// the target reps, go up a small step; otherwise stay and aim for the reps. Never a verdict:
// staying is "same weight, aim for 8", not "you missed it".

// The smallest sensible jump for the kit: plates go up 2.5 kg a bar, dumbbells usually 2 kg
// a hand (most racks are 2 or 2.5 apart), kettlebells 4 kg; machines and cables 2.5 kg.
export function stepFor(exercise) {
  const kit = String(exercise?.equipment ?? '').toLowerCase()
  const name = String(exercise?.name ?? '').toLowerCase()
  if (kit.includes('kettlebell') || name.includes('kettlebell')) return 4
  if (kit.includes('dumbbell') || name.includes('dumbbell')) return 2
  return 2.5
}

// The top of a target: "8-10" -> 10, "8" -> 8, "AMRAP" or "30s" -> null.
export function topReps(target) {
  const t = String(target ?? '').trim()
  if (!t || /\d\s*(s|sec|min)/i.test(t)) return null
  const nums = t.match(/\d+/g)
  if (!nums || !/^\d+(\s*-\s*\d+)?$/.test(t)) return null
  return Math.max(...nums.map(Number))
}

// prev: last session's sets for this exercise [{ weight_kg, reps }]; target: this session's
// first working set target reps. Returns { kg, up, reps, last } or null when there is
// nothing to go on (no weight last time, a timed or AMRAP target).
export function nextWeight(prev, target, exercise) {
  const sets = (prev ?? []).map((s) => ({ kg: Number(s.weight_kg) || 0, reps: Number(s.reps) || 0 })).filter((s) => s.kg > 0 && s.reps > 0)
  const top = topReps(target)
  if (!sets.length || !top) return null
  const kg = Math.max(...sets.map((s) => s.kg))
  const atTop = sets.filter((s) => s.kg === kg)
  const last = `${kg} kg × ${atTop.map((s) => s.reps).join(', ')}`
  const hitAll = atTop.length >= 1 && atTop.every((s) => s.reps >= top) && (atTop.length >= 2 || sets.length === 1)
  if (hitAll) return { kg: Math.round((kg + stepFor(exercise)) * 100) / 100, up: true, reps: top, last }
  return { kg, up: false, reps: top, last }
}

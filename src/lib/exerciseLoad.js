// Does this movement take a weight? Bodyweight moves (box jumps, pull ups, planks), cardio,
// stretches and the like are logged in reps only, so no kg box shows for them on any screen.
// A loaded version is its own exercise in the library ("Weighted Pull Up", "Reverse Lunge
// (Dumbbell)"), so the bodyweight one never needs kg.
const NO_LOAD_EQUIPMENT = new Set(['bodyweight', 'trx', 'foam_roller', 'slider', 'balance_board', 'battle_rope'])
const NO_LOAD_CATEGORIES = new Set(['cardio', 'mobility', 'yoga', 'pilates', 'warmup', 'cooldown'])
const NO_LOAD_NAMES = /^(ghd sit up|glute ham raise|battle ropes|double under|rope climb)$/i

export function takesWeight(exercise) {
  if (!exercise) return true
  const name = String(exercise.name ?? '').trim()
  if (/\bweighted\b/i.test(name)) return true
  if (NO_LOAD_NAMES.test(name)) return false
  if (NO_LOAD_EQUIPMENT.has(exercise.equipment)) return false
  if (NO_LOAD_CATEGORIES.has(exercise.category)) return false
  if (exercise.muscle_group === 'Cardio') return false
  // On a ball or a BOSU only the presses and flies hold dumbbells; planks and crunches don't.
  if ((exercise.equipment === 'stability_ball' || exercise.equipment === 'bosu') && !/press|fly/i.test(name)) return false
  return true
}

// A target set by time ("5 min", "30s", "30-45 min") has no rep count to type.
export const isTimedTarget = (reps) => /^\d+(\s*-\s*\d+)?\s*(s|sec|secs|seconds?|min|mins|minutes?)\b/i.test(String(reps ?? '').trim())

// Jumps and throws train speed and power: they never count as lifting records (no estimated
// max for a med ball slam) and stay out of the session's total weight.
export function isJumpOrThrow(exercise) {
  if (!exercise) return false
  const name = String(exercise.name ?? '')
  if (/jump rope/i.test(name)) return false
  // A loaded jump (Jump Shrug with a barbell, Trap Bar Jump) is still a lift.
  if (['barbell', 'trap_bar', 'dumbbell', 'kettlebell'].includes(exercise.equipment)) return false
  return exercise.equipment === 'medicine_ball' || /medicine ball/i.test(name)
    || /\b(jumps?|hops?|bounds?|throws?|slams?|toss|chest pass)\b/i.test(name)
}

// What a jump records instead of a weight: 'distance' (metres, broad jumps and bounds) or
// 'height' (centimetres, vertical and box jumps). null for every other movement.
export function jumpMeasure(exercise) {
  const name = String(exercise?.name ?? '')
  if (/\b(broad jump|long jump|bounds?|frog jump)\b/i.test(name)) return 'distance'
  if (/\b(vertical jump|box jump|depth jump|tuck jump)\b/i.test(name)) return 'height'
  return null
}

// A logged distance_cm as people read it: "2.45 m" or "62 cm".
export function measureText(measure, cm) {
  if (cm == null || cm === '' || Number.isNaN(Number(cm))) return null
  return measure === 'distance' ? `${(Number(cm) / 100).toFixed(2)} m` : `${Math.round(Number(cm))} cm`
}

// Stored bests without jumps and throws (older rows from before they were left out). Rows
// carry exercises(name, equipment).
export const liftBests = (rows) => (rows ?? []).filter((r) => !isJumpOrThrow(r.exercises))

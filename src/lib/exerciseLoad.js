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

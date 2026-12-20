// Where on the body a session worked, for the body map on the finished screen.
// The exercise library only has one broad muscle group per exercise ("Legs", "Back"), so
// the name decides the detail: a leg curl is hamstrings, a squat is quads and glutes, a row
// is the upper back and lats. Each exercise gives its main muscles 1 and its helpers less;
// a session's score for a region is that times the working sets done.

export const REGIONS = {
  chest: 'Chest', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms',
  abs: 'Abs', obliques: 'Obliques', traps: 'Traps', upper_back: 'Upper back', lats: 'Lats',
  lower_back: 'Lower back', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves',
}

const has = (name, ...words) => words.some((w) => name.includes(w))

// { region: weight } for one exercise ({ name, muscle_group }).
export function musclesFor(ex) {
  const name = String(ex?.name ?? '').toLowerCase()
  const group = String(ex?.muscle_group ?? '').toLowerCase()
  // Lifts named the same way whatever group they were filed under.
  if (has(name, 'romanian', 'rdl', 'stiff leg', 'good morning')) return { hamstrings: 1, glutes: 0.7, lower_back: 0.5 }
  if (has(name, 'deadlift', 'rack pull')) return { lower_back: 1, glutes: 0.8, hamstrings: 0.7, quads: 0.4, traps: 0.5, forearms: 0.3 }
  if (has(name, 'shrug')) return { traps: 1, forearms: 0.3 }
  if (has(name, 'face pull', 'rear delt', 'reverse fly', 'reverse pec')) return { upper_back: 1, shoulders: 0.5 }
  if (has(name, 'hip thrust', 'glute bridge', 'kickback', 'abduct')) return { glutes: 1, hamstrings: 0.4 }
  if (has(name, 'calf', 'calves')) return { calves: 1 }
  if (has(name, 'back extension', 'hyperextension', 'superman')) return { lower_back: 1, glutes: 0.5, hamstrings: 0.4 }
  if (has(name, 'swing')) return { glutes: 1, hamstrings: 0.7, lower_back: 0.5, shoulders: 0.2 }
  if (has(name, 'farmer', 'carry')) return { forearms: 1, traps: 0.7, abs: 0.4 }
  if (has(name, 'pullover')) return { lats: 1, chest: 0.4, triceps: 0.3 }
  if (has(name, 'dip') && !has(name, 'hip')) return { triceps: 1, chest: 0.6, shoulders: 0.4 }

  switch (group) {
    case 'chest':
      if (has(name, 'fly', 'flye', 'crossover', 'pec deck')) return { chest: 1, shoulders: 0.3 }
      return { chest: 1, shoulders: 0.5, triceps: 0.5 }
    case 'shoulders':
      if (has(name, 'lateral', 'side raise')) return { shoulders: 1, traps: 0.3 }
      if (has(name, 'upright row')) return { shoulders: 1, traps: 0.6, biceps: 0.3 }
      if (has(name, 'front raise')) return { shoulders: 1 }
      return { shoulders: 1, triceps: 0.5, traps: 0.3 }
    case 'back':
      if (has(name, 'pulldown', 'pull down', 'pull-up', 'pull up', 'pullup', 'chin')) return { lats: 1, biceps: 0.5, upper_back: 0.5, forearms: 0.3 }
      if (has(name, 'row')) return { upper_back: 1, lats: 0.7, biceps: 0.5, forearms: 0.3 }
      return { upper_back: 1, lats: 0.7, biceps: 0.3 }
    case 'legs':
      if (has(name, 'curl', 'hamstring', 'nordic')) return { hamstrings: 1, calves: 0.2 }
      if (has(name, 'extension')) return { quads: 1 }
      if (has(name, 'adduct')) return { quads: 0.6 }
      if (has(name, 'lunge', 'split squat', 'step up', 'step-up', 'bulgarian')) return { quads: 1, glutes: 0.8, hamstrings: 0.3 }
      return { quads: 1, glutes: 0.7, hamstrings: 0.3, lower_back: 0.2 }
    case 'glutes':
      return { glutes: 1, hamstrings: 0.5, quads: 0.3 }
    case 'biceps':
      if (has(name, 'hammer', 'reverse')) return { biceps: 0.8, forearms: 0.8 }
      return { biceps: 1, forearms: 0.4 }
    case 'triceps':
      return { triceps: 1 }
    case 'core':
      if (has(name, 'oblique', 'twist', 'side', 'woodchop', 'wood chop', 'pallof', 'russian')) return { obliques: 1, abs: 0.5 }
      return { abs: 1, obliques: 0.4 }
    case 'full body':
      if (has(name, 'burpee', 'thruster', 'clean', 'snatch', 'wall ball')) return { quads: 0.8, glutes: 0.7, shoulders: 0.6, traps: 0.4, abs: 0.3 }
      return { quads: 0.5, glutes: 0.5, shoulders: 0.4, abs: 0.4, upper_back: 0.3 }
    default:
      return {} // cardio, mobility and anything we can't place: not drawn
  }
}

// worked: [{ exercise, sets }] (working sets done per exercise). Returns
// { scores: { region: score }, tiers: { region: 1 | 2 | 3 }, top: [region names, most first] }.
// Tiers are against the session's own busiest region: 3 for the most worked (at least two
// thirds of the top), 2 from a third, 1 for anything touched.
export function bodyHeat(worked) {
  const scores = {}
  for (const { exercise, sets } of worked ?? []) {
    if (!(sets > 0)) continue
    for (const [region, w] of Object.entries(musclesFor(exercise))) scores[region] = (scores[region] || 0) + w * sets
  }
  const max = Math.max(0, ...Object.values(scores))
  const tiers = {}
  for (const [region, score] of Object.entries(scores)) {
    const r = max ? score / max : 0
    tiers[region] = r >= 0.67 ? 3 : r >= 0.34 ? 2 : 1
  }
  const top = Object.entries(scores).sort((a, b) => b[1] - a[1]).map(([r]) => REGIONS[r])
  return { scores, tiers, top }
}

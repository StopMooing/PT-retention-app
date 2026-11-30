// Plate maths and warm-up sets for the logging screen. Plain functions, no React, so they
// can be tested on their own (plates.test.mjs).

// The plates most gyms have, heaviest first.
export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25]
export const BAR_OPTIONS = [20, 15]

const r2 = (n) => Math.round(n * 100) / 100

// Plates for one side of the bar to make `total` kg. perSide is heaviest first. When the
// plates can't make the exact number, loaded is the closest weight under it.
export function platesFor(total, bar = 20, plates = PLATES_KG) {
  const t = r2(Number(total) || 0)
  if (t <= bar) return { perSide: [], loaded: bar, exact: t === bar }
  let side = r2((t - bar) / 2)
  const perSide = []
  for (const p of plates) {
    while (side >= p - 1e-9) {
      perSide.push(p)
      side = r2(side - p)
    }
  }
  const loaded = r2(bar + 2 * perSide.reduce((s, p) => s + p, 0))
  return { perSide, loaded, exact: loaded === t }
}

// Light sets before the first working set: about 40%, 60% and 80% of it for 8, 5 and 3
// reps, starting with the empty bar on a barbell. Weights round down to what can be
// loaded (2.5 kg steps), and steps that come out the same, under the bar or at the working
// weight are dropped, so a light working weight gets fewer warm-ups.
export function warmupSets(work, { bar = 0, step = 2.5 } = {}) {
  const w = Number(work) || 0
  if (w <= 0) return []
  const out = []
  if (bar > 0 && w > bar) out.push({ kg: bar, reps: 10, emptyBar: true })
  for (const [pct, reps] of [[0.4, 8], [0.6, 5], [0.8, 3]]) {
    const kg = r2(Math.floor((w * pct) / step) * step)
    const last = out[out.length - 1]?.kg ?? 0
    if (kg <= 0 || kg < bar || kg <= last || kg >= w) continue
    out.push({ kg, reps })
  }
  return out
}

// Exercises that get the helper: loaded strength and power lifts. Plates only on a bar.
const LOADED = new Set(['barbell', 'dumbbell', 'trap_bar', 'landmine', 'machine', 'cable', 'kettlebell'])
export function hasWarmupHelper(ex) {
  return LOADED.has(ex?.equipment) && ['strength', 'power'].includes(ex?.category)
}
export function usesPlates(ex) {
  return ex?.equipment === 'barbell' || ex?.equipment === 'trap_bar'
}

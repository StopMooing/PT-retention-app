// Exercise search used everywhere (swap, the coach's picker, the Exercises page): words in
// any order across the name and other names, closest match first. "T-bar" finds
// "T-Bar Row" first, then "Chest Supported T-Bar Row", then names with words starting
// t... and bar..., and "tbar" works too. A one-letter word only matches the start of a
// word, so "t" doesn't match every name with a t in it.

const norm = (s) => ` ${String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
const squash = (s) => s.replace(/\s+/g, '')

function scoreText(text, words, phrase) {
  const t = norm(text)
  const name = t.trim()
  const q = phrase.trim()
  if (name === q || squash(name) === squash(q)) return 1000
  if (t.startsWith(phrase) || squash(name).startsWith(squash(q))) return 900 - name.length
  const at = t.indexOf(phrase)
  if (at >= 0) return 800 - at - name.length / 10
  // "tbar" for "T-Bar": the squashed query starting at the start of a word.
  const parts = name.split(' ')
  if (q.length > 2 && parts.some((_, k) => parts.slice(k).join('').startsWith(squash(q)))) return 700 - name.length / 10
  const starts = words.every((w) => t.includes(` ${w}`))
  if (starts) return 500 - name.length / 10
  const inside = words.every((w) => (w.length === 1 ? t.includes(` ${w}`) : t.includes(w)))
  if (inside) return 300 - name.length / 10
  return 0
}

// How well an exercise matches (0: not at all). Higher is closer.
export function exerciseSearchScore(ex, query) {
  const phrase = norm(query)
  const words = phrase.trim().split(' ').filter(Boolean)
  if (!words.length) return 1
  const texts = [ex.name, ...(ex.exercise_aliases ?? []).map((a) => a.alias)]
  // Other names count a little less than the exercise's own name.
  return Math.max(...texts.map((t, i) => scoreText(t, words, phrase) - (i > 0 ? 5 : 0)), 0)
}

export function matchesExercise(ex, query) {
  return exerciseSearchScore(ex, query) > 0
}

// The list filtered to matches, closest first (ties by name). No query: the list as it is.
export function searchExercises(list, query) {
  if (!norm(query).trim()) return list
  return list
    .map((ex) => [ex, exerciseSearchScore(ex, query)])
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1] || String(a[0].name).localeCompare(String(b[0].name)))
    .map(([ex]) => ex)
}

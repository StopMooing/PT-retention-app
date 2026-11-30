// The exercise library (global exercises plus the coach's own, as the row rules allow),
// loaded once per visit and shared by every picker.
import { supabase } from '../supabase'

// The database hands back at most 1,000 rows per request, and the library is bigger than
// that, so it is read in pages. build(from, to) returns the query for one page.
const PAGE = 1000
export async function fetchAllPages(build) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1)
    if (error) return { data: rows.length ? rows : null, error }
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return { data: rows, error: null }
  }
}

let cache = null
export async function loadExerciseLibrary() {
  if (cache) return cache
  const { data, error } = await fetchAllPages((from, to) => supabase
    .from('exercises')
    .select('id, name, muscle_group, equipment, category, exercise_aliases(alias)')
    .order('name')
    .order('id')
    .range(from, to))
  if (error) throw error
  cache = data ?? []
  return cache
}
export const cachedExerciseLibrary = () => cache

// Search by words in any order, across the name and other names: "barbell bench" finds
// "Bench Press (Barbell)", "db curl" finds an exercise with the other name "DB curl".
export function matchesExercise(ex, query) {
  const words = String(query ?? '').toLowerCase().split(/[\s()/,-]+/).filter(Boolean)
  if (!words.length) return true
  const texts = [ex.name, ...(ex.exercise_aliases ?? []).map((a) => a.alias)].map((t) => String(t ?? '').toLowerCase())
  return texts.some((t) => words.every((w) => t.includes(w)))
}

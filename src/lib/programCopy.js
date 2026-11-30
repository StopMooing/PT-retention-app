// Copying programs and workouts for the coach side.
// - copyForClient: the client's own copy of a program, tied to them (copy_program_for_client),
//   made whenever a coach assigns one, so changes for one client never touch the original.
// - addWorkoutToProgram: a workout from the coach's Workouts library copied in as a new day of
//   a program or block (exercises, supersets and every set), saved in one step (save_program_day).
// - fetchWorkoutLibrary: the coach's library workouts (single workouts, not on demand, not
//   tied to a client). Their clients can see these too and add one as an extra day.
import { supabase } from '../supabase'
import { plannedSets, summaryColumns } from './setTargets.js'

export async function copyForClient(programId, clientId) {
  const { data, error } = await supabase.rpc('copy_program_for_client', { p_program: programId, p_client: clientId })
  if (error) console.error('copy_program_for_client', error)
  return { id: data ?? null, error }
}

export async function fetchWorkoutLibrary(coachId) {
  const { data, error } = await supabase
    .from('programs')
    .select('id, name, description, created_at, program_workouts(id, workout_exercises(id))')
    .eq('created_by', coachId)
    .eq('kind', 'workout')
    .eq('is_on_demand', false)
    .is('client_id', null)
    .order('name')
  if (error) console.error('fetchWorkoutLibrary', error)
  return (data ?? []).map((p) => ({ ...p, dayId: p.program_workouts?.[0]?.id ?? null, exerciseCount: p.program_workouts?.[0]?.workout_exercises?.length ?? 0 }))
}

export async function addWorkoutToProgram({ programId, week = 1, dayNumber, workout }) {
  const { data: rows, error: readError } = await supabase
    .from('workout_exercises')
    .select('exercise_id, notes, superset_group, sets, reps, rest_seconds, workout_exercise_sets(set_number, set_type, reps, weight_kg, rpe, rest_seconds)')
    .eq('program_workout_id', workout.dayId)
    .order('order_index')
    .order('created_at')
  if (readError) return { error: readError }
  const { data: day, error } = await supabase
    .from('program_workouts')
    .insert({ program_id: programId, name: workout.name, day_number: dayNumber, week_number: week })
    .select()
    .single()
  if (error) return { error }
  const items = (rows ?? []).map((r) => {
    const sets = plannedSets(r)
    return {
      id: null, exercise_id: r.exercise_id, notes: r.notes ?? '', superset_group: r.superset_group,
      ...summaryColumns(sets),
      set_rows: sets.map((s) => ({ set_type: s.type, reps: s.reps ?? '', weight_kg: s.weight_kg, rpe: s.rpe, rest_seconds: s.rest_seconds })),
    }
  })
  const { error: saveError } = await supabase.rpc('save_program_day', { p_day: day.id, p_items: items })
  if (saveError) {
    console.error('save_program_day', saveError)
    await supabase.from('program_workouts').delete().eq('id', day.id)
    return { error: saveError }
  }
  return { day }
}

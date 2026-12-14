// A coach's change to one session on one day (session_changes): an exercise swapped for
// another for that scheduled session only, the block left as it is. The client's app
// applies these as swaps when the session opens (applySwap in swaps.js).
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

const EX = 'id, name, muscle_group, equipment, category'

// { [workout_exercise_id]: exercise } for one scheduled session.
export async function fetchSessionChanges(scheduledWorkoutId) {
  if (!scheduledWorkoutId) return {}
  const { data, error } = await supabase.from('session_changes').select(`workout_exercise_id, exercises(${EX})`).eq('scheduled_workout_id', scheduledWorkoutId)
  if (error) { console.error('Session changes load error:', error); return {} }
  return Object.fromEntries((data ?? []).filter((r) => r.exercises).map((r) => [r.workout_exercise_id, r.exercises]))
}

// Coach side: swap one exercise for this session (exercise null puts the block's back).
export async function saveSessionChange(scheduledWorkoutId, workoutExerciseId, exercise) {
  if (!exercise) {
    const { error } = await supabase.from('session_changes').delete().eq('scheduled_workout_id', scheduledWorkoutId).eq('workout_exercise_id', workoutExerciseId)
    return { error }
  }
  const { error } = await supabase.from('session_changes')
    .upsert({ scheduled_workout_id: scheduledWorkoutId, workout_exercise_id: workoutExerciseId, exercise_id: exercise.id }, { onConflict: 'scheduled_workout_id,workout_exercise_id' })
  return { error }
}

// The changes for one session, loaded when it opens. Returns { changes, ready }.
export function useSessionChanges(scheduledWorkoutId) {
  const [state, setState] = useState({ id: null, changes: {} })
  useEffect(() => {
    if (!scheduledWorkoutId) return
    let live = true
    fetchSessionChanges(scheduledWorkoutId).then((changes) => { if (live) setState({ id: scheduledWorkoutId, changes }) })
    return () => { live = false }
  }, [scheduledWorkoutId])
  return { changes: state.id === scheduledWorkoutId ? state.changes : {}, ready: !scheduledWorkoutId || state.id === scheduledWorkoutId }
}

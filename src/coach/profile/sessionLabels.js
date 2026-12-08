// One-off sessions brought over from Trainerize all share the name "Workout of the day",
// so a list of them reads the same row after row. This adds what was done to the name:
// "Workout of the day: Back Squat, Bench Press +2", read from the session's logged sets.
import { useEffect, useState } from 'react'
import { supabase } from '../../supabase'

export const isGenericName = (name) => /^\s*workout of the day\s*$/i.test(name ?? '')

// logIds: sessions whose name is generic. Returns { [logId]: 'Back Squat, Bench Press +2' }.
export function useLoggedExercises(logIds) {
  const key = [...new Set(logIds.filter(Boolean))].sort().join(',')
  const [map, setMap] = useState({})
  useEffect(() => {
    const ids = key ? key.split(',') : []
    const need = ids.filter((id) => !(id in map))
    if (!need.length) return
    let live = true
    supabase.from('workout_set_logs').select('workout_log_id, set_number, logged_at, exercises(name)').in('workout_log_id', need).order('logged_at').order('set_number')
      .then(({ data, error }) => {
        if (error) { console.error('Session exercises load error:', error); return }
        const names = {}
        for (const r of data ?? []) {
          const list = (names[r.workout_log_id] ||= [])
          const n = r.exercises?.name
          if (n && !list.includes(n)) list.push(n)
        }
        const next = {}
        for (const id of need) {
          const list = names[id] ?? []
          next[id] = list.length ? `${list.slice(0, 2).join(', ')}${list.length > 2 ? ` +${list.length - 2}` : ''}` : ''
        }
        if (live) setMap((m) => ({ ...m, ...next }))
      })
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return map
}

// The name to show for a session: generic names get what was done added.
export function sessionLabel(name, logId, logged) {
  const base = name || 'Workout'
  return isGenericName(base) && logged?.[logId] ? `${base}: ${logged[logId]}` : base
}

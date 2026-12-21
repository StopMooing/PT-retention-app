// Gym names and the shared gym list (GymPicker, Leaderboards, the session gym chip).
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

export const gymLabel = (g) => (g ? `${g.name} ${g.suburb}` : '')
export const sortGyms = (list) => [...list].sort((a, b) => gymLabel(a).localeCompare(gymLabel(b)))

// Every gym, sorted, plus a way to add one to the list.
export function useGyms() {
  const [gyms, setGyms] = useState([])
  useEffect(() => {
    let live = true
    supabase.from('gyms').select('id, name, suburb').then(({ data }) => { if (live) setGyms(sortGyms(data ?? [])) })
    return () => { live = false }
  }, [])
  return [gyms, (g) => setGyms((p) => sortGyms([...p.filter((x) => x.id !== g.id), g]))]
}


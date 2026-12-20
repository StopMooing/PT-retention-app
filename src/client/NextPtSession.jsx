// Home: the client's next PT session with their coach. Hidden when nothing is booked.
// Same dates and times as the coach's PT sessions panel (src/lib/ptSessions.js).
import { useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { supabase } from '../supabase'
import { Card } from '../ui'
import { toLocalDateStr } from './dates'
import { nextSession, formatTime, plusDays } from '../lib/ptSessions'

function when(date, today) {
  if (date === today) return 'Today'
  if (date === plusDays(today, 1)) return 'Tomorrow'
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'short' })
}

export default function NextPtSession({ client, coachName }) {
  const [next, setNext] = useState(null)
  useEffect(() => {
    let live = true
    const today = toLocalDateStr()
    Promise.all([
      supabase.from('pt_slots').select('*').eq('client_id', client.id),
      supabase.from('pt_sessions').select('*').eq('client_id', client.id).gte('session_date', today).lte('session_date', plusDays(today, 56)),
    ]).then(([a, b]) => { if (live) setNext(nextSession(a.data ?? [], b.data ?? [], today)) })
    return () => { live = false }
  }, [client.id])
  if (!next) return null
  const today = toLocalDateStr()
  return (
    <Card className="flex items-center gap-3">
      <span className="w-11 h-11 rounded-full bg-tan text-on-tan grid place-items-center shrink-0"><CalendarClock size={20} /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-[13px] font-semibold text-muted">Next PT session{coachName ? ` with ${coachName}` : ''}</span>
        <span className="block text-[17px] font-bold text-ink truncate">{when(next.date, today)}, {formatTime(next.start_time)}</span>
        <span className="block text-[13px] text-muted truncate">{next.duration_min} min{next.location ? `, ${next.location}` : ''}</span>
      </span>
    </Card>
  )
}

// Recent activity: what clients did in the last 7 days, newest first. Finished sessions
// (with how they felt and any new personal bests), weekly and daily check-ins and
// weigh-ins, and clients finishing their app setup (the starting questions). Tapping a row opens that client. Check-ins and personal bests come from the
// dashboard (it already loads them); sessions, daily check-ins and weigh-ins load here.
import { useEffect, useMemo, useState } from 'react'
import { Dumbbell, ClipboardCheck, Activity, Scale, Trophy, Sparkles } from 'lucide-react'
import { supabase } from '../supabase'
import { dailyLine } from '../lib/messages'
import { INTAKE_GOALS } from '../lib/intake'
import { Card } from '../ui'
import { firstName, messageTime, sessionFelt } from './lib'

const DAYS = 7
// "Training 4/5 · Energy 4/5", the same scores the Needs you row shows.
const checkinScores = (c) => [c.training_score != null && `Training ${c.training_score}/5`, c.energy_score != null && `Energy ${c.energy_score}/5`].filter(Boolean).join(' · ')
const SHOW = 8

export default function RecentActivity({ clients, checkins, personalBests, onOpen }) {
  const [rows, setRows] = useState(null)
  const [more, setMore] = useState(false)
  const ids = useMemo(() => clients.map((c) => c.id), [clients])
  const key = ids.join()

  useEffect(() => {
    if (!ids.length) return
    let gone = false
    const since = new Date(Date.now() - DAYS * 86400000).toISOString()
    Promise.all([
      supabase.from('workout_logs')
        .select('id, client_id, completed_at, logged_at, session_rating, session_rpe, scheduled_workout_id, program_workouts(name), scheduled_workouts(saved_workouts(name))')
        .in('client_id', ids).eq('completed', true).gte('logged_at', since)
        .order('logged_at', { ascending: false }).limit(60)
        .then((r) => r.data ?? []),
      supabase.from('daily_checkins').select('id, client_id, created_at, energy, sleep, soreness, sore_spots')
        .in('client_id', ids).gte('created_at', since).order('created_at', { ascending: false }).limit(40)
        .then((r) => r.data ?? []),
      supabase.from('body_weight_logs').select('id, client_id, logged_by, weight_kg, created_at')
        .in('client_id', ids).gte('created_at', since).order('created_at', { ascending: false }).limit(40)
        .then((r) => r.data ?? []),
      supabase.from('client_intake').select('client_id, created_at, goals, days_per_week, training_days')
        .in('client_id', ids).gte('created_at', since).order('created_at', { ascending: false }).limit(40)
        .then((r) => r.data ?? []),
    ]).then(([sessions, daily, weights, setups]) => { if (!gone) setRows({ sessions, daily, weights, setups, since }) })
    return () => { gone = true }
    // ids is derived from clients; key keeps it from refetching on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const events = useMemo(() => {
    if (!rows) return []
    const byId = Object.fromEntries(clients.map((c) => [c.id, c]))
    const since = rows.since
    const out = []
    for (const l of rows.sessions) {
      const name = l.program_workouts?.name || l.scheduled_workouts?.saved_workouts?.name || 'a session'
      const pbs = new Set((personalBests ?? [])
        .filter((p) => p.client_id === l.client_id && l.scheduled_workout_id && p.scheduled_workout_id === l.scheduled_workout_id)
        .map((p) => p.exercise_id)).size
      out.push({
        id: `s-${l.id}`, client: byId[l.client_id], at: l.completed_at || l.logged_at, icon: pbs ? Trophy : Dumbbell, win: pbs > 0,
        title: `finished ${name}`,
        body: [sessionFelt(l), pbs === 1 ? '1 new personal best' : pbs > 1 ? `${pbs} new personal bests` : ''].filter(Boolean).join(' · '),
      })
    }
    for (const c of checkins ?? []) {
      if (c.submitted_at < since) continue
      out.push({ id: `c-${c.id}`, client: byId[c.client_id], at: c.submitted_at, icon: ClipboardCheck, title: 'sent their weekly check-in', body: checkinScores(c) })
    }
    for (const d of rows.daily) out.push({ id: `d-${d.id}`, client: byId[d.client_id], at: d.created_at, icon: Activity, title: 'checked in for the day', body: dailyLine(d) })
    for (const w of rows.weights) {
      const c = byId[w.client_id]
      // Only weigh-ins the client logged themselves.
      if (!c?.user_id || w.logged_by !== c.user_id) continue
      out.push({ id: `w-${w.id}`, client: c, at: w.created_at, icon: Scale, title: `weighed in at ${Number(w.weight_kg).toFixed(1).replace(/\.0$/, '')} kg`, body: '' })
    }
    for (const i of rows.setups ?? []) {
      const goal = INTAKE_GOALS.find(([k]) => k === i.goals?.[0])?.[1]
      const days = i.training_days?.length || i.days_per_week
      out.push({
        id: `i-${i.client_id}`, client: byId[i.client_id], at: i.created_at, icon: Sparkles, win: true,
        title: 'finished setting up their app',
        body: [goal, days ? `${days} ${days === 1 ? 'day' : 'days'} a week` : ''].filter(Boolean).join(' · ') || 'Their starting answers are on Overview',
      })
    }
    return out.filter((e) => e.client && e.at).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 30)
  }, [rows, clients, checkins, personalBests])

  // Nothing yet (still loading, or a quiet week): the card stays hidden.
  if (!events.length) return null
  const list = more ? events : events.slice(0, SHOW)

  return (
    <Card padded={false} className="animate-[rise-in_420ms_200ms_cubic-bezier(.2,.8,.2,1)_both]">
      <p className="px-5 pt-4 text-[15px] font-bold text-ink">Recent activity</p>
      <ol className="mt-1 divide-y divide-line">
        {list.map((e) => {
          const Icon = e.icon
          return (
            <li key={e.id}>
              <button onClick={() => onOpen(e.client)} className="w-full flex items-start gap-3 px-5 py-3 text-left hover:bg-surface-2 transition-colors">
                <span className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${e.win ? 'bg-tan text-on-tan' : 'bg-surface-2 text-ink'}`}>
                  <Icon size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] text-ink leading-snug"><span className="font-bold">{firstName(e.client.full_name)}</span> {e.title}</span>
                  {e.body && <span className="block text-[13px] text-muted mt-0.5">{e.body}</span>}
                </span>
                <span className="text-[12px] text-faint whitespace-nowrap pt-0.5">{messageTime(e.at)}</span>
              </button>
            </li>
          )
        })}
      </ol>
      {events.length > SHOW && (
        <button onClick={() => setMore((v) => !v)} className="w-full py-3 text-[14px] font-bold text-ink border-t border-line hover:bg-surface-2 rounded-b-[inherit]">
          {more ? 'Show less' : 'Show more'}
        </button>
      )}
    </Card>
  )
}

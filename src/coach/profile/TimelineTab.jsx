// Timeline: everything about one client in one scroll, newest first, grouped by day. Built by
// buildTimeline (src/coach/timeline.js) from what the profile already loaded plus a few
// things only this tab needs (messages, reach-outs, measurements, past programs, swaps).
import { useEffect, useMemo, useState } from 'react'
import { Dumbbell, ClipboardCheck, MessageSquare, Activity, MessageCircle, Scale, Ruler, Camera, ClipboardList, MessageCircleHeart, Sparkles, Pause, StickyNote } from 'lucide-react'
import { supabase } from '../../supabase'
import { fetchThread } from '../../lib/messages'
import { fetchMeasurements } from '../../lib/measurements'
import { Card, EmptyState, Mark } from '../../ui'
import { buildTimeline, TIMELINE_FILTERS } from '../timeline'
import { firstName, messageDayLabel, clockTime, formatDate } from '../lib'

const ICON = {
  session: Dumbbell, checkin: ClipboardCheck, reply: MessageSquare, daily: Activity, 'message-in': MessageCircle, 'message-out': MessageSquare,
  weight: Scale, measure: Ruler, photo: Camera, program: ClipboardList, reach: MessageCircleHeart, back: Sparkles, pause: Pause, note: StickyNote,
}
const PAGE = 40

export default function TimelineTab({ client, coachId, checkins, dailyCheckins, workoutLogs, workoutNames, weightLogs, progressPhotos, savedNotes }) {
  const [extra, setExtra] = useState(null)
  const [filter, setFilter] = useState('all')
  const [shown, setShown] = useState(PAGE)

  useEffect(() => {
    let gone = false
    const logIds = (workoutLogs ?? []).filter((l) => l.completed).map((l) => l.id).slice(0, 200)
    Promise.all([
      fetchThread(client.id, 400).then((r) => r.data ?? []),
      supabase.from('reach_outs').select('id, kind, channel, body, sent_at, came_back_at').eq('client_id', client.id).order('sent_at', { ascending: false }).limit(200).then((r) => r.data ?? []),
      fetchMeasurements(client.id).catch(() => []),
      supabase.from('program_assignments').select('id, start_date, created_at, assigned_by, programs(name)').eq('client_id', client.id).order('created_at', { ascending: false }).limit(50).then((r) => r.data ?? []),
      logIds.length
        ? supabase.from('workout_set_logs')
          .select('workout_log_id, exercises!workout_set_logs_exercise_id_fkey(name), swapped_from:exercises!workout_set_logs_swapped_from_exercise_id_fkey(name)')
          .in('workout_log_id', logIds)
          .not('swapped_from_exercise_id', 'is', null)
          .then((r) => (r.data ?? []).map((s) => ({ workout_log_id: s.workout_log_id, from: s.swapped_from?.name, to: s.exercises?.name })).filter((s) => s.from && s.to))
        : [],
    ]).then(([messages, reachOuts, measurements, assignments, swaps]) => {
      if (!gone) setExtra({ messages, reachOuts, measurements, assignments, swaps })
    })
    return () => { gone = true }
  }, [client.id, workoutLogs])

  const events = useMemo(() => (extra ? buildTimeline({
    firstName: firstName(client.full_name), workoutLogs, workoutNames, swaps: extra.swaps, checkins, dailyCheckins,
    messages: extra.messages, coachId, weightLogs, measurements: extra.measurements, assignments: extra.assignments,
    reachOuts: extra.reachOuts, client, photos: progressPhotos, notes: savedNotes,
    formatDay: (d) => formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' }),
  }) : []), [extra, client, workoutLogs, workoutNames, checkins, dailyCheckins, coachId, weightLogs, progressPhotos, savedNotes])

  if (!extra) {
    return <div className="py-16 flex justify-center"><Mark size={32} className="text-ink animate-pulse" /></div>
  }

  const list = filter === 'all' ? events : events.filter((e) => e.group === filter)
  const page = list.slice(0, shown)
  // Group by local day for the day headings.
  const days = []
  for (const e of page) {
    const label = messageDayLabel(String(e.at).length === 10 ? `${e.at}T12:00:00` : e.at)
    if (days.at(-1)?.label !== label) days.push({ label, items: [] })
    days.at(-1).items.push(e)
  }

  return (
    <div className="max-w-[760px]">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Show">
        {TIMELINE_FILTERS.map((f) => (
          <button
            key={f.value}
            role="radio"
            aria-checked={filter === f.value}
            onClick={() => { setFilter(f.value); setShown(PAGE) }}
            className={`h-9 px-3.5 rounded-full text-[13px] font-bold transition-colors ${filter === f.value ? 'bg-accent text-on-accent' : 'bg-surface text-muted hover:text-ink'}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <Card className="mt-4">
          <EmptyState title="Nothing here yet" body={filter === 'all' ? `${firstName(client.full_name)}'s sessions, check-ins and messages show here as they happen.` : 'Nothing of this kind yet. Try Everything.'} />
        </Card>
      ) : (
        <div className="mt-5 space-y-6">
          {days.map((d) => (
            <section key={d.label}>
              <h3 className="text-[13px] font-bold text-muted mb-2">{d.label}</h3>
              <Card padded={false}>
                <ol className="divide-y divide-line">
                  {d.items.map((e, i) => {
                    const Icon = ICON[e.type] ?? Activity
                    const time = String(e.at).length > 10 ? clockTime(e.at) : ''
                    return (
                      <li key={`${e.type}-${e.at}-${i}`} className="flex items-start gap-3 px-4 py-3">
                        <span className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${e.group === 'coach' ? 'bg-tan text-on-tan' : 'bg-surface-2 text-ink'}`}>
                          <Icon size={15} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-bold text-ink leading-snug">{e.title}</p>
                          {e.body && <p className="text-[14px] text-muted leading-relaxed mt-0.5 break-words">{e.body}</p>}
                        </div>
                        {time && <span className="text-[12px] text-faint tabular-nums whitespace-nowrap pt-1">{time}</span>}
                      </li>
                    )
                  })}
                </ol>
              </Card>
            </section>
          ))}
          {list.length > shown && (
            <button onClick={() => setShown((n) => n + PAGE)} className="w-full h-11 rounded-full border border-line-strong text-[14px] font-bold text-ink hover:bg-surface">
              Show older
            </button>
          )}
        </div>
      )}
    </div>
  )
}

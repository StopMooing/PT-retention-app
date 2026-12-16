// Today's session on Training, the way a coach reads it: Warm-up or Power, Main lifts,
// Accessories and Core (sessionBlocks), each exercise with today's target and what was
// done last time. The Ready score from today's check-in sits in the header when there is
// one. Start opens the session; tapping an exercise opens the full preview.
import { useEffect, useState } from 'react'
import { ChevronRight, Play } from 'lucide-react'
import { Card } from '../ui'
import { supabase } from '../supabase'
import { sessionBlocks, targetShort, workoutName, plannedLine, fmtKg, plural } from './metrics'
import { dayMonth, toLocalDateStr, addDays } from './dates'

const idOf = (ex) => ex?.exercises?.id ?? ex?.exercise_id ?? null
const nameOf = (ex) => ex?.exercises?.name ?? ex?.name ?? 'Exercise'

// The last time each exercise was done: that session's top set. { [exerciseId]: line }
function useLastTimes(clientId, ids) {
  // Kept with the exercises it was loaded for; null until then, so nothing flashes.
  const [loaded, setLoaded] = useState({ key: null, data: {} })
  const key = ids.join(',')
  useEffect(() => {
    if (!clientId || !key) return
    let live = true
    supabase.from('workout_set_logs')
      .select('exercise_id, workout_log_id, weight_kg, reps_completed, logged_at')
      .eq('client_id', clientId).in('exercise_id', key.split(','))
      .order('logged_at', { ascending: false }).limit(400)
      .then(({ data, error }) => {
        if (!live) return
        if (error) { console.error('Last times error:', error); return }
        const out = {}
        for (const id of key.split(',')) {
          const rows = (data ?? []).filter((r) => r.exercise_id === id)
          if (!rows.length) continue
          const sess = rows.filter((r) => r.workout_log_id === rows[0].workout_log_id)
          const top = [...sess].sort((a, b) => (parseFloat(b.weight_kg) || 0) - (parseFloat(a.weight_kg) || 0) || (b.reps_completed || 0) - (a.reps_completed || 0))[0]
          const when = toLocalDateStr(new Date(rows[0].logged_at))
          const day = when === addDays(toLocalDateStr(), -1) ? 'yesterday' : dayMonth(when)
          const w = parseFloat(top.weight_kg) || 0
          out[id] = w > 0 ? `Last time ${fmtKg(w)} kg × ${top.reps_completed ?? 0} · ${day}` : top.reps_completed ? `Last time ${plural(top.reps_completed, 'rep')} · ${day}` : null
        }
        setLoaded({ key, data: out })
      })
    return () => { live = false }
  }, [clientId, key])
  if (!key) return {}
  return loaded.key === key ? loaded.data : null
}

export default function TodaySession({ sw, exercises, clientId, ready, onStart, onOpen }) {
  const ids = [...new Set((exercises ?? []).map(idOf).filter(Boolean))]
  const last = useLastTimes(clientId, ids)
  const blocks = sessionBlocks(exercises)
  if (!sw) return null
  const meta = plannedLine(exercises)
  return (
    <Card className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-muted">Today's session</p>
          <p className="font-display text-[30px] leading-[1.05] text-ink mt-0.5 break-words">{workoutName(sw)}</p>
          {meta && <p className="text-[14px] text-muted mt-1">{meta}</p>}
        </div>
        {ready && (
          <span className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-tan text-on-tan text-[13px] font-bold" title={ready.tip}>
            Ready {ready.score}
          </span>
        )}
      </div>
      {ready && <p className="text-[14px] text-muted -mt-1">{ready.tip}</p>}

      <div className="space-y-2.5">
        {blocks.map((b) => (
          <section key={b.key} className={`rounded-[20px] border p-3.5 ${b.key === 'prep' || b.key === 'core' ? 'bg-accent-soft border-transparent' : 'bg-bg border-line'}`}>
            <div className="flex items-baseline justify-between gap-3 mb-1 px-0.5">
              <p className="text-[14px] font-bold text-ink">{b.label}</p>
              <p className="text-[12px] text-muted">{plural(b.items.length, b.key === 'prep' ? 'drill' : 'exercise')}</p>
            </div>
            <ul className="divide-y divide-line">
              {b.items.map((ex, i) => {
                const id = idOf(ex)
                const target = targetShort(ex)
                const lastLine = !last ? '' : (id && last[id]) || 'First time on this one'
                return (
                  <li key={`${id ?? nameOf(ex)}-${i}`}>
                    <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 py-2.5 px-0.5 text-left rounded-[12px] hover:bg-surface-2 transition-colors">
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] font-semibold text-ink">{nameOf(ex)}</span>
                        {lastLine && <span className="block text-[13px] text-muted">{lastLine}</span>}
                      </span>
                      {target && <span className="text-[13px] font-bold text-ink text-right shrink-0 max-w-[45%]">{target}</span>}
                      <ChevronRight size={16} className="text-faint shrink-0" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <button type="button" onClick={onStart} className="w-full h-12 rounded-full bg-accent text-on-accent text-[15px] font-bold inline-flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] transition-transform">
        <Play size={16} fill="currentColor" /> Start workout
      </button>
    </Card>
  )
}

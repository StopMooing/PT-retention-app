// Training tab: one session's days in the block. A month calendar where tapping a day adds
// this session there or takes it off. Only days inside the block can be tapped, and done
// sessions stay put. The client can still move any session in their app.
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Check } from 'lucide-react'
import { Sheet } from '../../ui'
import { toLocalDateStr, parseDay } from '../../client/dates.js'
import { monthOf, shiftMonth, monthWeeks, monthTitle, WEEKDAY_SHORT } from './monthGrid'

export default function ScheduleSessionSheet({ open, onClose, session, sessionName, clientName, blockStart, blockEnd, scheduledWorkouts, isDone, onAdd, onRemove }) {
  const today = toLocalDateStr()
  const first = blockStart > today ? blockStart : today < blockEnd ? today : blockStart
  const [month, setMonth] = useState(() => monthOf(first))
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  const mine = scheduledWorkouts.filter((sw) => sw.program_workout_id === session.id && sw.scheduled_date >= blockStart && sw.scheduled_date <= blockEnd)
  const byDay = Object.fromEntries(mine.map((sw) => [sw.scheduled_date, sw]))
  const others = new Set(scheduledWorkouts.filter((sw) => sw.program_workout_id !== session.id).map((sw) => sw.scheduled_date))
  const canBack = month > monthOf(blockStart)
  const canNext = month < monthOf(blockEnd)

  async function toggle(ds) {
    if (busy) return
    setError(null)
    const sw = byDay[ds]
    if (sw && isDone(sw)) return
    setBusy(ds)
    if (sw) {
      const err = await onRemove(sw.id)
      if (err) setError(err)
    } else {
      const ok = await onAdd(session, parseDay(ds))
      if (!ok) setError("Couldn't add it there. Try again.")
    }
    setBusy(null)
  }

  return (
    <Sheet open={open} onClose={onClose} title={`Schedule ${sessionName}`}>
      <p className="text-[14px] text-muted -mt-1 mb-4">
        Tap a day to add {sessionName} or take it off. {mine.length} planned in this program. {clientName} can still move sessions in their app.
      </p>
      <div className="flex items-center justify-between mb-2">
        <button onClick={() => setMonth((m) => shiftMonth(m, -1))} disabled={!canBack} aria-label="Earlier month" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 disabled:opacity-30"><ChevronLeft size={20} /></button>
        <p className="text-[17px] font-bold text-ink">{monthTitle(month)}</p>
        <button onClick={() => setMonth((m) => shiftMonth(m, 1))} disabled={!canNext} aria-label="Later month" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 disabled:opacity-30"><ChevronRight size={20} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_SHORT.map((d) => <span key={d} className="text-[12px] font-semibold text-muted pb-1">{d}</span>)}
        {monthWeeks(month).flat().map((ds) => {
          const inMonth = ds.slice(0, 7) === month.slice(0, 7)
          const inBlock = ds >= blockStart && ds <= blockEnd
          const sw = byDay[ds]
          const done = sw && isDone(sw)
          const label = parseDay(ds).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })
          return (
            <button
              key={ds}
              type="button"
              disabled={!inBlock || !inMonth || done || busy === ds}
              aria-pressed={!!sw}
              aria-label={`${label}${sw ? (done ? ', done' : ', planned') : ''}`}
              onClick={() => toggle(ds)}
              className={`relative h-11 rounded-full text-[15px] font-bold tabular-nums transition-colors ${!inMonth ? 'invisible' : ''} ${
                sw ? 'bg-accent text-on-accent' : inBlock ? 'text-ink hover:bg-surface-2' : 'text-faint'
              } ${ds === today && !sw ? 'ring-2 ring-inset ring-line-strong' : ''} ${busy === ds ? 'opacity-60' : ''}`}
            >
              {done ? <Check size={16} strokeWidth={3} className="mx-auto" /> : parseDay(ds).getDate()}
              {!sw && inBlock && others.has(ds) && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-muted" />}
            </button>
          )
        })}
      </div>
      <p className="text-[13px] text-muted mt-3">A small dot means another session is on that day.</p>
      {error && <p role="alert" className="text-[13px] font-semibold text-bad mt-2">{error}</p>}
    </Sheet>
  )
}

// Milestones (sessions, hours trained, weeks in a row, weekly check-ins) and the weekly
// recap. The numbers come from milestones() and weekRecap() in metrics.js. Both only show
// once there is something to celebrate; no zeros, no "not yet" lists.
import { useState } from 'react'
import { Award, Dumbbell, Clock, Flame, MessageSquare, ChevronRight, Trophy, CalendarCheck, Utensils, Sun } from 'lucide-react'
import { Card, Sheet, Ring } from '../ui'
import { formatShortDate, weekdayName, parseDay } from './dates'
import { plural, fmtDuration, workoutName } from './metrics'

const ICON = { sessions: Dumbbell, hours: Clock, streak: Flame, checkins: MessageSquare }

function Badge({ m, size = 44 }) {
  const Icon = ICON[m.key] ?? Award
  return (
    <span className="rounded-full bg-tan text-on-tan flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.45)} strokeWidth={2.4} />
    </span>
  )
}

export function MilestonesSheet({ open, onClose, ms }) {
  return (
    <Sheet open={open} onClose={onClose} title="Milestones">
      <div className="space-y-5">
        {ms.next && (
          <Card className="flex items-center gap-4 !bg-surface-2">
            <Ring value={ms.next.have / ms.next.need} size={64} stroke={8}>
              <span className="text-[13px] font-bold text-ink tabular-nums">{ms.next.have}</span>
            </Ring>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-muted">Next up</p>
              <p className="text-[17px] font-bold text-ink">{ms.next.label}</p>
              <p className="text-[13px] text-muted">{plural(ms.next.left, ms.next.unit)} to go</p>
            </div>
          </Card>
        )}
        {ms.earned.length > 0 && (
          <section>
            <p className="text-[13px] font-semibold text-muted mb-2">Earned ({ms.earned.length})</p>
            <div className="rounded-[16px] border border-line divide-y divide-line">
              {ms.earned.map((m) => (
                <div key={`${m.key}-${m.n}`} className="flex items-center gap-3 px-4 py-3">
                  <Badge m={m} size={36} />
                  <span className="flex-1 min-w-0 text-[15px] font-bold text-ink">{m.label}</span>
                  <span className="text-[13px] text-muted shrink-0">{formatShortDate(m.date)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  )
}

// Progress: a just-earned milestone in tan, or the next one with a ring. Nothing before the
// first session.
export function MilestoneCard({ ms, recent }) {
  const [open, setOpen] = useState(false)
  if (!recent && (!ms.next || ms.counts.sessions === 0)) return null
  return (
    <>
      {recent ? (
        <button onClick={() => setOpen(true)} className="w-full text-left rounded-[24px] bg-tan text-on-tan px-[18px] py-4 flex items-center gap-3.5">
          <Award size={28} className="shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-bold">Milestone, {formatShortDate(recent.date)}</span>
            <span className="block text-[17px] font-bold">{recent.label}</span>
            {ms.next && <span className="block text-[13px] font-semibold opacity-80 mt-0.5">Next: {ms.next.label.toLowerCase()}, {plural(ms.next.left, ms.next.unit)} to go</span>}
          </span>
          <ChevronRight size={18} className="shrink-0 opacity-70" />
        </button>
      ) : (
        <Card as="button" onClick={() => setOpen(true)} className="w-full flex items-center gap-3.5 text-left">
          <Ring value={ms.next.have / ms.next.need} size={48} stroke={6} />
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-semibold text-muted">Next milestone</span>
            <span className="block text-[15px] font-bold text-ink">{ms.next.label}</span>
            <span className="block text-[13px] text-muted">{plural(ms.next.left, ms.next.unit)} to go</span>
          </span>
          <ChevronRight size={18} className="text-faint shrink-0" />
        </Card>
      )}
      <MilestonesSheet open={open} onClose={() => setOpen(false)} ms={ms} />
    </>
  )
}

// Progress: the badges earned so far, newest first. Tap for the full list.
export function MilestonesRow({ ms }) {
  const [open, setOpen] = useState(false)
  if (ms.earned.length === 0) return null
  return (
    <>
      <Card as="button" onClick={() => setOpen(true)} className="w-full text-left">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold text-muted">Milestones</p>
          <span className="text-[13px] font-semibold text-muted inline-flex items-center gap-0.5">{ms.earned.length} earned <ChevronRight size={16} /></span>
        </div>
        <div className="flex items-center gap-2 mt-2.5 overflow-hidden">
          {ms.earned.slice(0, 6).map((m) => <Badge key={`${m.key}-${m.n}`} m={m} size={40} />)}
        </div>
        <p className="text-[15px] font-bold text-ink mt-2.5 truncate">Latest: {ms.earned[0].label}</p>
      </Card>
      <MilestonesSheet open={open} onClose={() => setOpen(false)} ms={ms} />
    </>
  )
}

// Sunday (this week) and Monday (last week): what got done, then what's next.
export function WeekRecapCard({ recap, next }) {
  if (!recap) return null
  const rows = [
    recap.sessions > 0 && { icon: Dumbbell, text: `${plural(recap.sessions, 'session')}${recap.minutes ? `, ${fmtDuration(recap.minutes)}` : ''}` },
    recap.bests > 0 && { icon: Trophy, text: recap.bests === 1 ? '1 new personal best' : `${recap.bests} new personal bests` },
    recap.daily > 0 && { icon: Sun, text: `${plural(recap.daily, 'daily check-in')}` },
    recap.foodDays > 0 && { icon: Utensils, text: `Food logged on ${plural(recap.foodDays, 'day')}` },
  ].filter(Boolean)
  const nextWhen = next ? (parseDay(next.scheduled_date) - parseDay(recap.sunday) <= 7 * 864e5 ? weekdayName(next.scheduled_date) : formatShortDate(next.scheduled_date)) : null
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <CalendarCheck size={18} className="text-accent" />
        <p className="text-[13px] font-bold text-muted">{recap.thisWeek ? 'Your week' : 'Last week'}</p>
      </div>
      <p className="font-display text-[24px] leading-tight text-ink">{recap.sessions > 0 ? 'You showed up. Nice work.' : 'Every bit counts.'}</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <p key={i} className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
            <r.icon size={17} className="text-muted shrink-0" /> {r.text}
          </p>
        ))}
      </div>
      {next && (
        <p className="text-[14px] text-muted border-t border-line pt-3">
          Next up: <span className="font-bold text-ink">{workoutName(next)}</span>, {nextWhen}
        </p>
      )}
    </Card>
  )
}

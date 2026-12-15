// Start date and training days for putting a program on the calendar. Used by the client's
// Start program sheet and the coach's assign, change program and fill schedule sheets.
// Controlled: the parent keeps startDate and trainingDays and checks planReady() with the
// same minDate. minDate: earliest start allowed (the client passes this week's Monday, the
// coach null for any date). pastNote: line shown when the start date is before today.
// onWeeks (coach side): shows the block length (4, 6, 8, 12 weeks or a typed number) and the
// end date it gives. Without it the length comes from the program, as before.
import { Field } from '../ui'
import { toLocalDateStr, addDays, mondayOf, dayMonth, parseDay } from '../client/dates.js'
import { useState } from 'react'
import { isoWeekday, defaultStartDate, requiredDays, planSummary, planReady, planEndDate, LENGTH_CHOICES } from './schedule.js'

const cx = (...c) => c.filter(Boolean).join(' ')
const WEEKDAYS = [[1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday'], [5, 'Fri', 'Friday'], [6, 'Sat', 'Saturday'], [7, 'Sun', 'Sunday']]
const pill = (on) => cx('h-9 px-3.5 rounded-full text-sm font-bold transition-colors', on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink hover:brightness-95')

// Block length: quick choices, or any number of weeks typed in, with the end date it gives.
export function LengthField({ weeks, onWeeks, startDate }) {
  const [custom, setCustom] = useState(() => !LENGTH_CHOICES.includes(weeks))
  const end = startDate && weeks ? planEndDate(startDate, weeks) : null
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <p className="text-sm font-semibold text-ink">Length</p>
        {end && <p className="text-[13px] text-muted tabular-nums">Ends {formatLong(end)}</p>}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Length in weeks">
        {LENGTH_CHOICES.map((n) => (
          <button key={n} type="button" aria-pressed={!custom && weeks === n} onClick={() => { setCustom(false); onWeeks(n) }} className={pill(!custom && weeks === n)}>{n} weeks</button>
        ))}
        <button type="button" aria-pressed={custom} onClick={() => setCustom(true)} className={pill(custom)}>Other</button>
      </div>
      {custom && (
        <label className="mt-2.5 flex items-center gap-2">
          <input
            type="number" inputMode="numeric" min={1} max={52} aria-label="Weeks"
            value={weeks || ''} onChange={(e) => { const n = parseInt(e.target.value, 10); onWeeks(n > 0 ? Math.min(n, 52) : 0) }}
            className="w-24 h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] tabular-nums outline-none focus:border-accent"
          />
          <span className="text-[15px] text-muted">weeks</span>
        </label>
      )}
    </div>
  )
}

const formatLong = (d) => parseDay(d).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export default function StartPlanFields({ dayCount, weeks, onWeeks = null, startDate, onStartDate, trainingDays, onTrainingDays, today = toLocalDateStr(), minDate = today, pastNote = null }) {
  const need = requiredDays(dayCount)
  const nextMonday = isoWeekday(today) === 1 ? addDays(today, 7) : defaultStartDate(today)
  // Monday just gone lines the program up with this week (sessions already past aren't missed).
  const thisMonday = isoWeekday(today) === 1 ? [] : [['Start of this week', mondayOf(today)]]
  const quick = [['Today', today], ['Next Monday', nextMonday], ...thisMonday]
    .filter(([, d], i, all) => (!minDate || d >= minDate) && all.findIndex(([, x]) => x === d) === i)
  const picked = trainingDays.length
  const ready = planReady({ dayCount, startDate, trainingDays, minDate })
  const tooEarly = !!startDate && !!minDate && startDate < minDate

  function toggle(n) {
    onTrainingDays(trainingDays.includes(n) ? trainingDays.filter((d) => d !== n) : [...trainingDays, n].sort((a, b) => a - b))
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-semibold text-ink mb-2">Start date</p>
        <div className="flex flex-wrap gap-2 mb-2.5">
          {quick.map(([label, d]) => (
            <button key={label} type="button" aria-pressed={startDate === d} onClick={() => onStartDate(d)} className={pill(startDate === d)}>{label}</button>
          ))}
        </div>
        <Field type="date" aria-label="Start date" min={minDate || undefined} value={startDate} onChange={(e) => e.target.value && onStartDate(e.target.value)} />
        {tooEarly && <p className="text-[13px] text-warn mt-1.5">{minDate === today ? 'Pick today or a later day.' : `Pick ${dayMonth(minDate)} or a later day.`}</p>}
        {!tooEarly && pastNote && startDate && startDate < today && <p className="text-[13px] text-muted mt-1.5">{pastNote}</p>}
      </div>

      {onWeeks && <LengthField weeks={weeks} onWeeks={onWeeks} startDate={startDate} />}

      <div>
        <div className="flex items-baseline justify-between gap-3 mb-2">
          <p className="text-sm font-semibold text-ink">Training days</p>
          <p className={cx('text-[13px] tabular-nums', picked === need ? 'text-muted' : 'text-warn font-semibold')}>
            {picked === need ? `${need} ${need === 1 ? 'day' : 'days'} a week` : `Pick ${need} ${need === 1 ? 'day' : 'days'} (${picked} picked)`}
          </p>
        </div>
        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Training days">
          {WEEKDAYS.map(([n, short, long]) => {
            const on = trainingDays.includes(n)
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                aria-label={long}
                onClick={() => toggle(n)}
                className={cx('h-11 rounded-full text-[13px] font-bold transition-colors', on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted hover:text-ink')}
              >
                {short}
              </button>
            )
          })}
        </div>
      </div>

      {ready && weeks > 0 && (
        <p className="text-[15px] font-semibold text-ink bg-accent-soft rounded-[14px] px-4 py-3 tabular-nums">
          {planSummary({ dayCount, weeks, startDate })}
        </p>
      )}
    </div>
  )
}

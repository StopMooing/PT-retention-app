// Training tab: a new block built for this client, the way Trainerize builds phases inside a
// client. Start blank (add days, or workouts from your Workouts), copy their current block,
// or copy one of your programs. It becomes theirs alone (programs.client_id), starts after
// the current block or replaces it now, and opens in the builder straight away.
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { Button, Sheet, Field } from '../../ui'
import { supabase } from '../../supabase'
import StartPlanFields, { LengthField } from '../../lib/StartPlanFields'
import { toLocalDateStr, formatDate } from '../lib'
import { defaultStartDate, defaultTrainingDays, trainingDaysFor, planReady, planWeeks, daysPerWeek, PAST_START_NOTE } from '../../lib/schedule.js'
import { fetchIntake } from '../../lib/intake'

function Choice({ on, onClick, title, hint, children }) {
  return (
    <div className={`rounded-[14px] border transition-colors ${on ? 'bg-accent-soft border-accent' : 'border-line'}`}>
      <button type="button" role="radio" aria-checked={on} onClick={onClick} className="w-full flex items-center gap-3 px-3 min-h-[56px] py-2 text-left">
        <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${on ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}`}>
          {on && <Check size={12} strokeWidth={3} />}
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-bold text-ink">{title}</span>
          {hint && <span className="block text-[13px] text-muted">{hint}</span>}
        </span>
      </button>
      {on && children && <div className="px-3 pb-3">{children}</div>}
    </div>
  )
}

export default function NewBlockSheet({ open, onClose, client, clientName, programAssignment, nextBlockStart, blockCount, allPrograms, allProgramWorkouts, onCreate }) {
  const today = toLocalDateStr()
  const current = programAssignment?.programs ?? null
  const [name, setName] = useState(`Phase ${blockCount + 1}`)
  const [from, setFrom] = useState(current ? 'current' : 'blank') // blank | current | program
  const [programId, setProgramId] = useState('')
  const [when, setWhen] = useState(current ? 'after' : 'now') // after | now
  const [startDate, setStartDate] = useState(current && nextBlockStart ? nextBlockStart : defaultStartDate(today))
  const [picked, setPicked] = useState(null) // training days the coach changed, for one source
  const [length, setLength] = useState(null) // weeks the coach picked; null: the source's own length
  const [preferred, setPreferred] = useState(null)
  const [currentDays, setCurrentDays] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open) return
    let live = true
    fetchIntake(client.id).then(({ data }) => { if (live) setPreferred(data?.training_days?.length ? data.training_days : null) })
    if (current?.id) {
      supabase.from('program_workouts').select('id, program_id, week_number, day_number').eq('program_id', current.id)
        .then(({ data }) => { if (live) setCurrentDays(data ?? []) })
    }
    return () => { live = false }
  }, [open, client.id, current?.id])

  const programs = allPrograms.filter((p) => p.kind !== 'workout')
  const source = from === 'current' ? current : from === 'program' ? programs.find((p) => p.id === programId) ?? null : null
  const sourceDays = from === 'current' ? currentDays : source ? allProgramWorkouts.filter((pw) => pw.program_id === source.id) : []
  const dayCount = daysPerWeek(sourceDays)
  const weeks = length ?? planWeeks(source, sourceDays)

  // Training days follow the source's days a week and the client's own days when they said,
  // until the coach changes them.
  const key = `${source?.id ?? 'blank'}:${dayCount}`
  const autoDays = dayCount ? (preferred ? trainingDaysFor(dayCount, preferred) : defaultTrainingDays(dayCount)) : []
  const trainingDays = picked?.key === key ? picked.days : autoDays
  const setTrainingDays = (days) => setPicked({ key, days })

  function pickWhen(w) {
    setWhen(w)
    setStartDate(w === 'after' && nextBlockStart ? nextBlockStart : defaultStartDate(today))
  }

  const ready = name.trim() && startDate && weeks > 0 && (from !== 'program' || source) && (!dayCount || planReady({ dayCount, startDate, trainingDays, minDate: null }))

  async function create() {
    if (!ready || saving) return
    setSaving(true)
    setError(null)
    const res = await onCreate({ name: name.trim(), sourceId: source?.id ?? null, when: current ? when : 'now', startDate, trainingDays, weeks })
    setSaving(false)
    if (!res?.ok) setError("Couldn't make the block. Try again.")
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`New block for ${clientName}`}
      footer={<Button block size="lg" onClick={create} disabled={!ready || saving}>{saving ? 'Making it' : 'Make it and open'}</Button>}
    >
      <div className="flex flex-col gap-5">
        <p className="text-[14px] text-muted -mt-1">Built for {clientName} only. It never shows in your Programs, and changing it never touches anything else.</p>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Phase 7 - Strength" />

        <div role="radiogroup" aria-label="Start from" className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-ink mb-0.5">Start from</span>
          {current && (
            <Choice on={from === 'current'} onClick={() => setFrom('current')} title={`A copy of ${current.name}`} hint="Their current block, ready to progress." />
          )}
          <Choice on={from === 'program'} onClick={() => setFrom('program')} title="One of your programs" hint="A copy, so the original stays as it is.">
            <select
              value={programId} onChange={(e) => setProgramId(e.target.value)} aria-label="Program to copy"
              className="w-full h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent"
            >
              <option value="">Choose a program</option>
              <optgroup label="Your programs">{programs.filter((p) => !p.readyMade).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
              {programs.some((p) => p.readyMade) && <optgroup label="UNFNSHD library">{programs.filter((p) => p.readyMade).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
            </select>
          </Choice>
          <Choice on={from === 'blank'} onClick={() => setFrom('blank')} title="Blank" hint="Add days yourself, or workouts from your Workouts." />
        </div>

        {current && (
          <div role="radiogroup" aria-label="When it starts" className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink mb-0.5">When</span>
            <Choice on={when === 'after'} onClick={() => pickWhen('after')} title={`After ${current.name}`} hint={nextBlockStart ? `From ${formatDate(nextBlockStart)}. It takes over on its start day.` : 'It takes over on its start day.'} />
            <Choice on={when === 'now'} onClick={() => pickWhen('now')} title={`Replace ${current.name}`} hint="Its upcoming sessions come off the calendar. Done ones stay." />
          </div>
        )}

        {dayCount > 0 ? (
          <StartPlanFields
            dayCount={dayCount} weeks={weeks} onWeeks={setLength} startDate={startDate} onStartDate={setStartDate}
            trainingDays={trainingDays} onTrainingDays={setTrainingDays} today={today} minDate={null} pastNote={PAST_START_NOTE}
          />
        ) : (
          <>
            <Field label="Start date" type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
            <LengthField weeks={weeks} onWeeks={setLength} startDate={startDate} />
            <p className="text-[13px] text-muted -mt-2">Once it has workouts, Fill schedule on the Calendar puts them on {clientName}'s calendar.</p>
          </>
        )}
        {error && <p role="alert" className="text-[13px] font-semibold text-bad">{error}</p>}
      </div>
    </Sheet>
  )
}

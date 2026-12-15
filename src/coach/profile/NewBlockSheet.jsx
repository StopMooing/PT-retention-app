// Training tab: a new program built for this client, right inside their profile. Build a new
// one (add days, or workouts from your Workouts), copy their current program, start from one
// of your programs, or copy one from another client (partners training together), with their
// weights left out unless Keep their weights is on. It becomes theirs alone (programs.client_id), starts after the
// current program or replaces it now, and opens in the builder straight away. Save to my
// programs in the builder keeps a copy for anyone else.
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { Button, Sheet, Field } from '../../ui'
import { Toggle } from '../../tools/kit'
import { supabase } from '../../supabase'
import StartPlanFields, { LengthField } from '../../lib/StartPlanFields'
import { toLocalDateStr, formatDate } from '../lib'
import { defaultStartDate, defaultTrainingDays, trainingDaysFor, planReady, planWeeks, daysPerWeek, PAST_START_NOTE } from '../../lib/schedule.js'
import { fetchIntake } from '../../lib/intake'
import { clientPrograms, clientsWithPrograms } from '../../lib/planWrites'

const selectClass = 'w-full h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent'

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

export default function NewBlockSheet({ open, onClose, client, clientName, programAssignment, nextBlockStart, allPrograms, allProgramWorkouts, onCreate, startFrom = 'blank' }) {
  const today = toLocalDateStr()
  const current = programAssignment?.programs ?? null
  const [typedName, setTypedName] = useState(null) // null: follows what it starts from
  const [from, setFrom] = useState(startFrom) // blank | current | program | client
  const [programId, setProgramId] = useState('')
  const [when, setWhen] = useState(current ? 'after' : 'now') // after | now
  const [startDate, setStartDate] = useState(current && nextBlockStart ? nextBlockStart : defaultStartDate(today))
  const [picked, setPicked] = useState(null) // training days the coach changed, for one source
  const [length, setLength] = useState(null) // weeks the coach picked; null: the source's own length
  const [preferred, setPreferred] = useState(null)
  const [currentDays, setCurrentDays] = useState([])
  // From another client: who, which of their programs, its days, and whether weights come too.
  const [others, setOthers] = useState([])
  const [otherId, setOtherId] = useState('')
  const [otherPrograms, setOtherPrograms] = useState([])
  const [otherProgramId, setOtherProgramId] = useState('')
  const [otherDays, setOtherDays] = useState([])
  const [keepWeights, setKeepWeights] = useState(false)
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
    clientsWithPrograms(client.pt_id, client.id).then((list) => { if (live) setOthers(list) })
    return () => { live = false }
  }, [open, client.id, client.pt_id, current?.id])

  function pickOther(id) {
    setOtherId(id)
    setOtherPrograms([])
    setOtherProgramId('')
    setOtherDays([])
    if (!id) return
    clientPrograms(id).then((list) => {
      setOtherPrograms(list)
      const first = list.find((p) => p.label === 'current') ?? list[0]
      if (first) pickOtherProgram(first.id)
    })
  }
  function pickOtherProgram(id) {
    setOtherProgramId(id)
    setOtherDays([])
    if (!id) return
    supabase.from('program_workouts').select('id, program_id, week_number, day_number').eq('program_id', id)
      .then(({ data }) => setOtherDays(data ?? []))
  }
  const otherProgram = otherPrograms.find((p) => p.id === otherProgramId) ?? null
  const otherName = others.find((c) => c.id === otherId)?.full_name?.split(' ')[0] ?? ''

  const programs = allPrograms.filter((p) => p.kind !== 'workout')
  const source = from === 'current' ? current
    : from === 'program' ? programs.find((p) => p.id === programId) ?? null
    : from === 'client' ? otherProgram
    : null
  const sourceDays = from === 'current' ? currentDays : from === 'client' ? otherDays : source ? allProgramWorkouts.filter((pw) => pw.program_id === source.id) : []
  const dayCount = daysPerWeek(sourceDays)
  // Another client's program runs as long as theirs did (its dates), else the usual length.
  const otherWeeks = otherProgram?.start && otherProgram?.end ? Math.max(1, Math.round((Date.parse(otherProgram.end) - Date.parse(otherProgram.start)) / (7 * 864e5))) : null
  const weeks = length ?? (from === 'client' && otherWeeks ? otherWeeks : planWeeks(source, sourceDays))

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

  // The name follows the starting point until the coach types one.
  const name = typedName ?? (from === 'blank' ? '' : source?.name ?? '')
  const ready = name.trim() && startDate && weeks > 0 && ((from !== 'program' && from !== 'client') || source) && (!dayCount || planReady({ dayCount, startDate, trainingDays, minDate: null }))

  async function create() {
    if (!ready || saving) return
    setSaving(true)
    setError(null)
    const res = await onCreate({ name: name.trim(), sourceId: source?.id ?? null, when: current ? when : 'now', startDate, trainingDays, weeks, open: from !== 'program', keepWeights: from === 'client' ? keepWeights : true })
    setSaving(false)
    if (!res?.ok) setError("Couldn't make the program. Try again.")
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`New program for ${clientName}`}
      footer={<Button block size="lg" onClick={create} disabled={!ready || saving}>{saving ? 'Making it' : from === 'blank' ? 'Build it' : from === 'program' ? `Give it to ${clientName}` : 'Make it and open'}</Button>}
    >
      <div className="flex flex-col gap-5">
        <p className="text-[14px] text-muted -mt-1">You build it here, for {clientName} only, so changing it never touches anyone else. To use it for others too, tap Save to my programs once it's built.</p>
        <Field label="Name" value={name} onChange={(e) => setTypedName(e.target.value)} maxLength={80} placeholder="e.g. Phase 7: Strength" />

        <div role="radiogroup" aria-label="Start from" className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-ink mb-0.5">Start from</span>
          <Choice on={from === 'blank'} onClick={() => setFrom('blank')} title="Build a new one" hint="Add days and exercises yourself, or workouts from your Workouts." />
          {current && (
            <Choice on={from === 'current'} onClick={() => setFrom('current')} title={`A copy of ${current.name}`} hint="Their current program, ready to progress." />
          )}
          <Choice on={from === 'program'} onClick={() => setFrom('program')} title="One of your programs" hint="A copy, so the original stays as it is.">
            <select
              value={programId} onChange={(e) => setProgramId(e.target.value)} aria-label="Program to copy"
              className="w-full h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent"
            >
              <option value="">Choose a program</option>
              <optgroup label="Your programs">{programs.filter((p) => !p.readyMade).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
              {programs.some((p) => p.readyMade) && <optgroup label="Ready-made">{programs.filter((p) => p.readyMade).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
            </select>
          </Choice>
          {others.length > 0 && (
            <Choice on={from === 'client'} onClick={() => setFrom('client')} title="From another client" hint="A copy of a program you built for someone else, like a training partner.">
              <div className="flex flex-col gap-2">
                <select value={otherId} onChange={(e) => pickOther(e.target.value)} aria-label="Client to copy from" className={selectClass}>
                  <option value="">Choose a client</option>
                  {others.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
                </select>
                {otherId && (otherPrograms.length > 0 ? (
                  <select value={otherProgramId} onChange={(e) => pickOtherProgram(e.target.value)} aria-label="Their program" className={selectClass}>
                    {otherPrograms.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.label})</option>)}
                  </select>
                ) : <p className="text-[13px] text-muted">{otherName} has no programs yet.</p>)}
                {otherProgram && (
                  <div className="flex items-center gap-3 rounded-[12px] bg-surface px-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-bold text-ink">Keep their weights</span>
                      <span className="block text-[13px] text-muted">{keepWeights ? `${clientName} gets ${otherName}'s weights too.` : `Sets, reps, rest and RPE come across. The weights start empty for ${clientName}.`}</span>
                    </span>
                    <Toggle checked={keepWeights} onChange={setKeepWeights} label="Keep their weights" />
                  </div>
                )}
              </div>
            </Choice>
          )}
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
            <p className="text-[13px] text-muted -mt-2">When you go back from the builder, its sessions go on {clientName}'s calendar on their training days.</p>
          </>
        )}
        {(from === 'program' || from === 'client') && source && dayCount === 0 && (
          <p className="text-[13px] font-semibold text-warn bg-warn-soft rounded-[14px] px-4 py-3">{source.name} has no sessions yet, so {clientName} would get an empty program. Add its sessions in the builder once it's made.</p>
        )}
        {error && <p role="alert" className="text-[13px] font-semibold text-bad">{error}</p>}
      </div>
    </Sheet>
  )
}

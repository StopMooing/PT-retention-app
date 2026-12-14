// Training: the current block (banner with its dates and week, Edit and Change), its
// sessions (tap to see the exercises; Schedule and Progress on each), the client's other
// blocks folded away, then logged sessions and personal bests. The calendar lives on the
// Calendar tab. All saving happens in ClientProfile.jsx.
import { Fragment, useState, useEffect, lazy, Suspense } from 'react'
import { ClipboardList, ChevronDown, ChevronLeft, ChevronRight, Trophy, Search, Check, Dumbbell, AlertCircle, Pencil, CalendarDays, TrendingUp } from 'lucide-react'
import { Button, Card, Chip, Segmented, Sheet, EmptyState, Field, Hero, Ring } from '../../ui'
import { supabase } from '../../supabase'
import { toLocalDateStr, dayOf, formatDate, relativeDay, firstName, startedByClient, sessionFelt, programWeekLine } from '../lib'
import StartPlanFields, { LengthField } from '../../lib/StartPlanFields'
import { prescriptionText, exercisesForWeek } from '../../lib/setTargets.js'
import { estMinutes } from '../../client/metrics'
import {
  defaultStartDate, defaultTrainingDays, trainingDaysFor, planReady, planWeeks, daysPerWeek, requiredDays, isoWeekday,
  assignmentWeeks, assignmentEndDate, blockWeekOf, builtWeekFor, PAST_START_NOTE,
} from '../../lib/schedule.js'
import { fetchIntake } from '../../lib/intake'
import ProgramBlocks from './ProgramBlocks'
import NewBlockSheet from './NewBlockSheet'
import ScheduleSessionSheet from './ScheduleSessionSheet'
import ProgressSheet from './ProgressSheet'
import { useLoggedExercises, isGenericName, sessionLabel } from './sessionLabels'

// The program builder, opened inside the Training tab for one of the client's own blocks.
const ProgramBuilder = lazy(() => import('../../ProgramBuilder'))

/* Programs the client made themselves (from scratch or as their own copy of one). The coach
   can look but not change them; the coach's program stays the client's main one. Hidden
   when there are none. */
const byWeekDay = (a, b) => (a.week_number ?? 1) - (b.week_number ?? 1) || (a.day_number ?? 0) - (b.day_number ?? 0)
function ClientMadePrograms({ client }) {
  const [programs, setPrograms] = useState([])
  const [open, setOpen] = useState(null)
  useEffect(() => {
    if (!client?.user_id) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from('programs')
        .select('id, name, created_at, program_workouts(id, name, day_number, week_number, workout_exercises(id, sets, reps, rest_seconds, order_index, superset_group, exercises(name), workout_exercise_sets(set_number, set_type, reps, weight_kg, rpe, rest_seconds)))')
        .eq('created_by', client.user_id)
        .order('created_at', { ascending: false })
      if (error) { console.error('Client programs load error:', error); return }
      if (!cancelled) setPrograms(data ?? [])
    })()
    return () => { cancelled = true }
  }, [client?.user_id])
  if (programs.length === 0) return null
  const name = firstName(client.full_name)
  return (
    <Card padded={false} className="overflow-hidden">
      <p className="px-4 pt-3.5 pb-1 text-[13px] font-bold text-muted">Programs {name} made</p>
      <ul className="divide-y divide-line">
        {programs.map((p) => {
          const days = [...(p.program_workouts ?? [])].sort(byWeekDay)
          const isOpen = open === p.id
          return (
            <li key={p.id}>
              <button onClick={() => setOpen(isOpen ? null : p.id)} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-2">
                <span className="min-w-0">
                  <span className="block font-semibold text-ink truncate">{p.name}</span>
                  <span className="block text-[13px] text-muted">{days.length} {days.length === 1 ? 'workout' : 'workouts'} · made {formatDate(p.created_at)}</span>
                </span>
                <ChevronDown size={18} className={`text-faint shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="px-4 pb-4 space-y-3">
                  {days.map((d) => (
                    <div key={d.id}>
                      <p className="text-[14px] font-bold text-ink">{d.name || `Day ${d.day_number}`}</p>
                      <ul className="mt-1 space-y-0.5">
                        {[...(d.workout_exercises ?? [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)).map((e) => (
                          <li key={e.id} className="text-[13px] text-muted"><span className="text-ink font-semibold">{e.exercises?.name || 'Exercise'}</span>{prescriptionText(e) ? ` · ${prescriptionText(e)}` : ''}</li>
                        ))}
                        {!d.workout_exercises?.length && <li className="text-[13px] text-muted">No exercises yet</li>}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

// Assign or change the client's program, or (queue) line up the next block to start after
// the current one. Training days start from the days the client said they can train.
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
function AssignProgramSheet({ open, onClose, clientId, clientName, allPrograms, allProgramWorkouts, programAssignment, onAssign, queue = false, queueStart = null }) {
  const today = toLocalDateStr()
  const firstStart = () => (queue && queueStart ? queueStart : defaultStartDate(today))
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [startDate, setStartDate] = useState(firstStart)
  const [trainingDays, setTrainingDays] = useState([])
  const [length, setLength] = useState(null) // weeks picked; null: the program's own length
  const [preferred, setPreferred] = useState(null) // the client's own training days, if they said
  useEffect(() => {
    if (!open || !clientId) return
    let live = true
    fetchIntake(clientId).then(({ data }) => { if (live) setPreferred(data?.training_days?.length ? data.training_days : null) })
    return () => { live = false }
  }, [open, clientId])
  function close() { setSearch(''); setSelected(null); setLength(null); setError(null); setStartDate(firstStart()); onClose() }
  // Single workouts are for one-off sessions, not a whole program.
  const list = allPrograms.filter((p) => p.kind !== 'workout' && p.name?.toLowerCase().includes(search.toLowerCase()))
  const dayCount = (p) => daysPerWeek(allProgramWorkouts.filter((pw) => pw.program_id === p.id))
  const n = selected ? dayCount(selected) : 0
  const weeks = length ?? (selected ? planWeeks(selected, allProgramWorkouts.filter((pw) => pw.program_id === selected.id)) : 0)
  const ready = !!selected && weeks > 0 && (n === 0 ? !!startDate : planReady({ dayCount: n, startDate, trainingDays, minDate: null }))
  function pick(p) {
    if (selected?.id === p.id) { setSelected(null); return }
    setSelected(p)
    setLength(null)
    setTrainingDays(preferred ? trainingDaysFor(dayCount(p), preferred) : defaultTrainingDays(dayCount(p)))
    if (queue && queueStart) setStartDate(queueStart)
  }
  async function assign() {
    setSaving(true)
    setError(null)
    const res = await onAssign(selected, { startDate, trainingDays, weeks })
    setSaving(false)
    if (res?.ok) close()
    else setError(queue ? "Couldn't line that up. Try again." : "Couldn't assign that program. Try again.")
  }
  return (
    <Sheet
      open={open}
      onClose={close}
      title={queue ? 'Line up the next block' : programAssignment ? 'Change program' : 'Assign a program'}
      footer={
        <Button block size="lg" disabled={!ready || saving} onClick={assign}>
          {saving ? (queue ? 'Lining up' : 'Assigning') : selected ? `${queue ? 'Line up' : 'Assign'} ${selected.name}` : 'Choose a program'}
        </Button>
      }
    >
      <p className="text-[13px] text-muted -mt-1 mb-3">
        {queue
          ? `Pick what ${clientName} does after ${programAssignment?.programs?.name || 'this program'}. Its sessions go on the calendar now, and it becomes their program on the start day.`
          : `Pick a program, when ${clientName} starts and the days they train. ${clientName} gets their own copy, so you can change it just for them. Every week goes on the schedule.`}
      </p>
      {preferred && <p className="text-[13px] text-ink bg-surface-2 rounded-[14px] px-4 py-2.5 mb-3">{clientName} can usually train {preferred.map((d) => WEEKDAY_NAMES[d - 1]).join(', ').replace(/, ([^,]*)$/, ' and $1')}. Their days are picked from these.</p>}
      <label className="relative block mb-2">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search programs" className="w-full h-11 pl-11 pr-4 rounded-full border border-line-strong bg-surface text-ink placeholder:text-faint outline-none focus:border-accent" />
      </label>
      {allPrograms.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No programs yet" body="Build one on the Programs page first." />
      ) : (
        [...list.filter((p) => !p.readyMade), ...list.filter((p) => p.readyMade)].map((p, i, arr) => {
          const current = programAssignment?.programs?.id === p.id
          const isSel = selected?.id === p.id
          const count = dayCount(p)
          // A heading where each group starts: your programs first, then the ready-made library.
          const heading = (i === 0 || arr[i - 1].readyMade !== p.readyMade) && list.some((x) => x.readyMade)
            ? <p className="px-3 pt-3 pb-1 text-xs font-bold text-muted uppercase tracking-wide">{p.readyMade ? 'UNFNSHD library' : 'Your programs'}</p>
            : null
          return (
            <Fragment key={p.id}>
            {heading}
            <button
              disabled={current}
              onClick={() => pick(p)}
              className={`w-full flex items-center gap-3 px-3 py-3 rounded-[14px] text-left transition-colors disabled:opacity-50 ${isSel ? 'bg-accent-soft' : 'hover:bg-surface-2'}`}
            >
              <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${isSel ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}`}>{isSel && <Check size={12} strokeWidth={3} />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2"><span className="font-bold text-ink truncate">{p.name}</span>{current && <Chip>Current</Chip>}</span>
                <span className="block text-[13px] text-muted truncate">{count} {count === 1 ? 'workout' : 'workouts'}{p.description ? ` · ${p.description}` : ''}</span>
              </span>
            </button>
            </Fragment>
          )
        })
      )}
      {selected && (
        <div className="mt-4 pt-4 border-t border-line">
          {n > 0 ? (
            <StartPlanFields dayCount={n} weeks={weeks} onWeeks={setLength} startDate={startDate} onStartDate={setStartDate} trainingDays={trainingDays} onTrainingDays={setTrainingDays} today={today} minDate={null} pastNote={PAST_START_NOTE} />
          ) : (
            <>
              <p className="text-[13px] text-muted mb-3">This program has no workouts yet, so nothing goes on the schedule.</p>
              <Field label="Start date" type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
              <div className="mt-4"><LengthField weeks={weeks} onWeeks={setLength} startDate={startDate} /></div>
            </>
          )}
          {programAssignment && !queue && (
            <p className="text-[13px] text-muted bg-surface-2 rounded-[14px] px-4 py-3 mt-4">
              {startDate > today
                ? <>This takes over from <span className="font-bold text-ink">{programAssignment.programs?.name}</span> on {formatDate(startDate, { weekday: 'short', day: 'numeric', month: 'short' })}. Until then {clientName} keeps their current sessions.</>
                : <>This replaces <span className="font-bold text-ink">{programAssignment.programs?.name}</span> today. Its upcoming sessions come off {clientName}'s calendar. Completed ones stay.</>}
            </p>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-[13px] font-semibold text-bad mt-3">{error}</p>}
    </Sheet>
  )
}

/* ---------------- History and PBs ---------------- */
const PB_LABEL = { '1rm': 'Est. 1RM', best_set: 'Best set', volume: 'Volume', max_weight: 'Heaviest', estimated_1rm: 'Est. 1RM' }
const PB_UNIT = { best_set: 'pts' }

// The profile loads the newest LOADED sessions; an older month is read when it is opened.
const LOADED = 200
const monthKey = (log) => dayOf(log.logged_at).slice(0, 7)
const monthLabel = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
const shiftYm = (ym, n) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

// Sessions done, a month at a time (newest month first), with arrows to go back.
function History({ client, clientName = '', workoutLogs, scheduledWorkouts, workoutNames, personalBests, sessionSetLogs, loadSessionSets, onOpenWorkout }) {
  const [openId, setOpenId] = useState(null)
  const [openEx, setOpenEx] = useState(null)
  const latest = workoutLogs.length ? monthKey(workoutLogs[0]) : toLocalDateStr().slice(0, 7)
  const [month, setMonth] = useState(latest)
  const [first, setFirst] = useState(null) // the month of their very first logged session
  const [older, setOlder] = useState({}) // { 'YYYY-MM': logs } read for months not loaded
  const oldestLoaded = workoutLogs.length ? monthKey(workoutLogs[workoutLogs.length - 1]) : latest
  const allLoaded = workoutLogs.length < LOADED
  const needRead = !allLoaded && month <= oldestLoaded && !older[month]

  useEffect(() => {
    if (allLoaded) return
    let live = true
    supabase.from('workout_logs').select('logged_at').eq('client_id', client.id).order('logged_at', { ascending: true }).limit(1)
      .then(({ data }) => { if (live && data?.[0]) setFirst(monthKey(data[0])) })
    return () => { live = false }
  }, [client.id, allLoaded])

  useEffect(() => {
    if (!needRead) return
    let live = true
    // Timestamps, so the local month's first instant is passed as a moment in time.
    const from = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1)
    supabase.from('workout_logs').select('*').eq('client_id', client.id).gte('logged_at', from.toISOString()).lt('logged_at', to.toISOString()).order('logged_at', { ascending: false })
      .then(({ data, error }) => { if (error) console.error('Older sessions load error:', error); else if (live) setOlder((o) => ({ ...o, [month]: data ?? [] })) })
    return () => { live = false }
  }, [needRead, month, client.id])

  // Generic one-off names ("Workout of the day") get what was done added.
  const monthLogs = older[month] ?? workoutLogs.filter((l) => monthKey(l) === month)
  const nameOf = (l) => scheduledWorkouts.find((sw) => sw.id === l.scheduled_workout_id)?._displayName ?? workoutNames?.[l.program_workout_id]
  const logged = useLoggedExercises(monthLogs.filter((l) => isGenericName(nameOf(l))).map((l) => l.id))

  if (workoutLogs.length === 0) return <Card><EmptyState icon={Dumbbell} title="No sessions logged yet" body="Sessions show here once they are logged in the app or from the calendar." /></Card>
  const earliest = allLoaded ? oldestLoaded : first ?? oldestLoaded
  const logs = older[month] ?? (needRead ? null : workoutLogs.filter((l) => monthKey(l) === month))

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex items-center gap-1 px-4 py-3 border-b border-line">
        <p className="flex-1 min-w-0">
          <span className="block text-[17px] font-bold text-ink">{monthLabel(month)}</span>
          <span className="block text-[13px] text-muted">{logs ? `${logs.length} ${logs.length === 1 ? 'session' : 'sessions'}` : 'Loading'}</span>
        </p>
        <button onClick={() => { setMonth((m) => shiftYm(m, -1)); setOpenId(null) }} disabled={month <= earliest} aria-label="Earlier month" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 disabled:opacity-30"><ChevronLeft size={20} /></button>
        <button onClick={() => { setMonth((m) => shiftYm(m, 1)); setOpenId(null) }} disabled={month >= latest} aria-label="Later month" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 disabled:opacity-30"><ChevronRight size={20} /></button>
      </div>
      {logs && logs.length === 0 && <p className="text-[15px] text-muted px-4 py-4">No sessions logged in {monthLabel(month).split(' ')[0]}.</p>}
      <div className="divide-y divide-line">
      {(logs ?? []).map((log) => {
        const day = dayOf(log.logged_at)
        const sched = scheduledWorkouts.find((sw) => sw.id === log.scheduled_workout_id) ?? null
        const isOpen = openId === log.id
        const note = log.notes?.trim() || ''
        const sets = sessionSetLogs[log.id] || []
        const byEx = sets.reduce((acc, s) => { const k = s.exercise_id || 'unknown'; (acc[k] ||= { name: s.exercises?.name || 'Exercise', swappedFrom: s.swapped_from?.name, sets: [] }).sets.push(s); return acc }, {})
        const pbs = personalBests.reduce((acc, pb) => {
          if (pb.achieved_at && dayOf(pb.achieved_at) === day) (acc[pb.exercise_id] ||= new Set()).add(pb.pb_type)
          return acc
        }, {})
        return (
          <div key={log.id}>
            <button
              onClick={() => { if (isOpen) setOpenId(null); else { setOpenId(log.id); setOpenEx(null); loadSessionSets(log) } }}
              className="w-full flex items-center gap-3 px-4 py-2.5 min-h-[60px] text-left hover:bg-surface-2 transition-colors"
            >
              <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${log.completed ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-muted'}`}>
                {log.completed ? <Check size={18} /> : <Dumbbell size={16} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink truncate">{sessionLabel(sched?._displayName ?? workoutNames?.[log.program_workout_id], log.id, logged)}</span>
                <span className="block text-[13px] text-muted">{formatDate(log.logged_at, { weekday: 'short', day: 'numeric', month: 'short' })} · {relativeDay(log.logged_at)}{log.completed ? '' : ' · Not finished'}</span>
                {(log.session_rating || log.session_rpe || note) && (
                  <span className="flex items-center gap-2 mt-1 min-w-0">
                    {sessionFelt(log) ? <Chip>{sessionFelt(log)}</Chip> : null}
                    {note && !isOpen && <span className="text-[13px] text-ink truncate">"{note}"</span>}
                  </span>
                )}
              </span>
              <ChevronDown size={18} className={`text-faint shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
              <div className="px-4 pb-4 bg-bg/60">
                {note && (
                  <div className="pt-3">
                    <p className="text-xs font-bold text-muted mb-1">{firstName(clientName)}'s note</p>
                    <p className="text-[15px] text-ink leading-relaxed bg-surface rounded-[14px] border border-line px-4 py-3 whitespace-pre-wrap">{note}</p>
                  </div>
                )}
                {sched && (
                  <Button variant="secondary" size="sm" className="mt-3" onClick={() => onOpenWorkout(sched, log)}>Edit session</Button>
                )}
                {Object.keys(byEx).length === 0 ? (
                  <p className="text-[13px] text-muted pt-3">No set data recorded for this session.</p>
                ) : (
                  <ul className="mt-3 space-y-1.5">
                    {Object.entries(byEx).map(([k, ex]) => {
                      const exOpen = openEx === `${log.id}_${k}`
                      const hit = pbs[k]
                      return (
                        <li key={k} className="rounded-[14px] bg-surface border border-line">
                          <button onClick={() => setOpenEx(exOpen ? null : `${log.id}_${k}`)} className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left">
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="text-[15px] font-semibold text-ink truncate">{ex.name}</span>
                              {hit?.size > 0 && <Chip tone="accent"><Trophy size={12} /> PB</Chip>}
                            </span>
                            <span className="flex items-center gap-2 shrink-0 text-[13px] text-muted">{ex.sets.length} sets<ChevronDown size={16} className={`text-faint transition-transform ${exOpen ? 'rotate-180' : ''}`} /></span>
                          </button>
                          {ex.swappedFrom && <p className="px-3 -mt-1.5 pb-2.5 text-[13px] text-muted">Swapped in for {ex.swappedFrom}, this session only</p>}
                          {exOpen && (
                            <div className="px-3 pb-3 flex flex-wrap gap-1.5">
                              {ex.sets.map((s, i) => (
                                <span key={s.id || i} className="rounded-[10px] bg-surface-2 px-2.5 py-1.5 text-center">
                                  <span className="block text-[11px] text-muted">Set {s.set_number}</span>
                                  <span className="block text-[13px] font-bold text-ink tabular-nums">{s.weight_kg} kg × {s.reps_completed}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        )
      })}
      </div>
    </Card>
  )
}

function PersonalBests({ personalBests }) {
  const [search, setSearch] = useState('')
  const grouped = Object.values(
    personalBests.reduce((acc, pb) => {
      const key = pb.exercise_id || pb.id
      ;(acc[key] ||= { name: pb.exercises?.name || 'Exercise', types: {}, latest: pb.achieved_at }).types[pb.pb_type] = pb
      return acc
    }, {}),
  ).filter((row) => row.name.toLowerCase().includes(search.trim().toLowerCase()))
  if (personalBests.length === 0) return <Card><EmptyState icon={Trophy} title="No personal bests yet" body="They are worked out automatically from logged sets." /></Card>
  return (
    <div>
      <label className="relative block mb-3">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find an exercise" className="w-full h-11 pl-11 pr-4 rounded-full border border-line-strong bg-surface text-ink placeholder:text-faint outline-none focus:border-accent" />
      </label>
      <Card padded={false} className="divide-y divide-line overflow-hidden">
        {grouped.length === 0 ? (
          <p className="text-[15px] text-muted p-4">No personal bests for that exercise.</p>
        ) : grouped.map((row, i) => (
          <div key={i} className="px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-ink truncate">{row.name}</p>
              <p className="text-[13px] text-muted shrink-0">{relativeDay(row.latest)}</p>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {Object.entries(row.types).map(([t, pb]) => (
                <span key={t} className="text-[13px] rounded-full bg-surface-2 px-2.5 py-1"><span className="text-muted">{PB_LABEL[t] ?? t}</span> <span className="font-bold text-ink tabular-nums">{pb.value} {PB_UNIT[t] ?? 'kg'}</span></span>
              ))}
            </div>
          </div>
        ))}
      </Card>
    </div>
  )
}

/* ---------------- The current block ---------------- */
const shortDay = (d) => formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' })

function BlockBanner({ client, assignment, days, onEdit, onChange }) {
  const today = toLocalDateStr()
  const weeks = assignmentWeeks(assignment, days)
  const end = assignmentEndDate(assignment, days)
  const week = blockWeekOf(assignment.start_date, today)
  const value = !week ? 0 : today > end ? 1 : Math.min(week, weeks) / weeks
  const byClient = startedByClient(assignment, client)
  return (
    <Hero className="flex items-center gap-4 sm:gap-5">
      <Ring value={value} size={92} stroke={10} color="var(--on-hero)" track="var(--hero-track)" dot="var(--hero-dot)">
        {week && today <= end
          ? <span className="font-display text-[30px] leading-none tabular-nums">{Math.min(week, weeks)}<span className="text-[16px] text-hero-muted">/{weeks}</span></span>
          : <ClipboardList size={26} />}
      </Ring>
      <div className="min-w-0 flex-1">
        <p className="font-display text-[24px] sm:text-[28px] leading-[1.05] line-clamp-2">{assignment.programs?.name || 'Program'}</p>
        <p className="text-[14px] text-hero-muted mt-1.5 tabular-nums">
          {shortDay(assignment.start_date)} to {shortDay(end)} · {programWeekLine({ assignment, days })}
        </p>
        {byClient && <p className="text-[13px] text-hero-muted mt-0.5">Started by {firstName(client.full_name)}{assignment.programs?.created_by === client.user_id ? ', their own program' : ' (on demand)'}</p>}
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={onEdit} className="h-9 px-4 rounded-full bg-hero-chip text-[13px] font-bold hover:opacity-90 inline-flex items-center gap-1.5"><Pencil size={14} /> Edit</button>
          <button onClick={onChange} className="h-9 px-4 rounded-full bg-hero-chip text-[13px] font-bold hover:opacity-90">Change</button>
        </div>
      </div>
    </Hero>
  )
}

// The sessions a week of the block runs: its built week (builtWeekFor: one week repeats,
// weeks 1 to 3 rotate, weeks 1 and 5 run 1 until week 5).
function sessionsFor(days, week) {
  const use = builtWeekFor(days, week || 1)
  return [...(days ?? [])].sort(byWeekDay).filter((d) => (d.week_number || 1) === use)
}

function SessionCard({ pw, exercises, open, onToggle, next, onSchedule, onProgress, onEdit }) {
  const list = [...(exercises ?? [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
  const mins = estMinutes(list)
  const name = pw.name || `Day ${pw.day_number}`
  return (
    <Card padded={false} className="overflow-hidden">
      <button onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-surface-2 transition-colors">
        <span className="w-10 h-10 rounded-[12px] bg-accent-soft text-accent flex items-center justify-center shrink-0"><Dumbbell size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-bold text-ink truncate">{name}</span>
          <span className="block text-[13px] text-muted">
            {list.length} {list.length === 1 ? 'exercise' : 'exercises'}{mins ? ` · about ${mins} min` : ''}{next ? ` · next ${shortDay(next)}` : ''}
          </span>
        </span>
        <ChevronDown size={18} className={`text-faint shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4">
          {list.length === 0 ? (
            <p className="text-[14px] text-muted pb-1">No exercises yet.{onEdit ? ' Add them with Edit.' : ''}</p>
          ) : (
            <ol className="divide-y divide-line border-y border-line">
              {list.map((e) => (
                <li key={e.id} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="text-[15px] font-semibold text-ink min-w-0 truncate">{e.exercises?.name || 'Exercise'}</span>
                  <span className="text-[13px] text-muted text-right shrink-0 max-w-[55%]">{prescriptionText(e)}</span>
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap gap-2 mt-3">
            <Button variant="secondary" size="sm" onClick={onSchedule}><CalendarDays size={16} /> Schedule</Button>
            {onProgress && <Button variant="secondary" size="sm" onClick={onProgress} disabled={list.length === 0}><TrendingUp size={16} /> Progress</Button>}
            {onEdit && <Button variant="ghost" size="sm" onClick={onEdit}><Pencil size={16} /> Edit</Button>}
          </div>
        </div>
      )}
    </Card>
  )
}

// Edit the current block: its start, length and training days. Upcoming sessions are laid
// out again on those days; done ones stay. Also where the block comes off.
function EditBlockSheet({ open, onClose, clientName, assignment, days, scheduledWorkouts, onSave, onRemove }) {
  const today = toLocalDateStr()
  const n = daysPerWeek(days)
  const need = requiredDays(n)
  const [startDate, setStartDate] = useState(assignment.start_date)
  const [weeks, setWeeks] = useState(() => assignmentWeeks(assignment, days))
  // Start from the weekdays the block's upcoming sessions are on, when that fits.
  const [trainingDays, setTrainingDays] = useState(() => {
    const ids = new Set(days.map((d) => d.id))
    const wd = [...new Set(scheduledWorkouts.filter((sw) => ids.has(sw.program_workout_id) && sw.scheduled_date >= today).map((sw) => isoWeekday(sw.scheduled_date)))].sort((a, b) => a - b)
    return wd.length === need ? wd : defaultTrainingDays(n)
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const ready = weeks > 0 && !!startDate && (n === 0 || planReady({ dayCount: n, startDate, trainingDays, minDate: null }))
  async function save() {
    setSaving(true)
    setError(null)
    const res = await onSave({ startDate, weeks, trainingDays })
    setSaving(false)
    if (res?.ok) onClose()
    else setError("Couldn't save the dates. Try again.")
  }
  return (
    <Sheet open={open} onClose={onClose} title={`Edit ${assignment.programs?.name || 'block'}`} footer={<Button block size="lg" disabled={!ready || saving} onClick={save}>{saving ? 'Saving' : 'Save'}</Button>}>
      {n > 0 ? (
        <StartPlanFields dayCount={n} weeks={weeks} onWeeks={setWeeks} startDate={startDate} onStartDate={setStartDate} trainingDays={trainingDays} onTrainingDays={setTrainingDays} today={today} minDate={null} pastNote={PAST_START_NOTE} />
      ) : (
        <div className="space-y-4">
          <Field label="Start date" type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
          <LengthField weeks={weeks} onWeeks={setWeeks} startDate={startDate} />
        </div>
      )}
      <p className="text-[13px] text-muted bg-surface-2 rounded-[14px] px-4 py-3 mt-4">Sessions from today on are laid out again on these days. Done sessions stay where they are. {clientName} can still move any session in their app.</p>
      <button onClick={onRemove} className="mt-4 text-[14px] font-semibold text-bad hover:underline">Remove this program</button>
      {error && <p role="alert" className="text-[13px] font-semibold text-bad mt-3">{error}</p>}
    </Sheet>
  )
}

/* ---------------- Tab ---------------- */
export default function TrainingTab(props) {
  const {
    client, programAssignment, programWorkouts, allPrograms, allProgramWorkouts, workoutExercises, scheduledWorkouts, workoutLogs,
    onScheduleWorkout, onRemoveScheduled, onAssignProgram, onRemoveProgram, onOpenWorkout, assignOpen, setAssignOpen,
  } = props
  const today = toLocalDateStr()
  const [section, setSection] = useState('history')
  const [openSession, setOpenSession] = useState(null)
  const [scheduleFor, setScheduleFor] = useState(null) // a session whose Schedule sheet is open
  const [progressFor, setProgressFor] = useState(null) // a session whose Progress sheet is open
  const [editOpen, setEditOpen] = useState(false)
  const [newBlock, setNewBlock] = useState(null) // { count } while the New block sheet is open
  const [editingBlockId, setEditingBlockId] = useState(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [notice, setNotice] = useState(null)

  // A block of the client's open in the builder takes over the tab until Back.
  if (editingBlockId) {
    return (
      <Suspense fallback={null}>
        <ProgramBuilder
          user={{ id: props.coachId }}
          openProgramId={editingBlockId}
          exitLabel={`${firstName(client.full_name)}'s training`}
          onExit={() => { setEditingBlockId(null); props.onBlocksChanged?.() }}
        />
      </Suspense>
    )
  }
  // Only a block that is the client's own (built for them) can be changed here.
  const ownCurrent = programAssignment?.programs?.client_id === client.id
  const week = programAssignment ? blockWeekOf(programAssignment.start_date, today) : null
  const weeks = programAssignment ? assignmentWeeks(programAssignment, programWorkouts) : 0
  const sessions = programAssignment ? sessionsFor(programWorkouts, week) : []
  const blockEnd = programAssignment ? assignmentEndDate(programAssignment, programWorkouts) : null
  const doneIds = new Set(workoutLogs.filter((l) => l.completed && l.scheduled_workout_id).map((l) => l.scheduled_workout_id))
  const isDone = (sw) => doneIds.has(sw.id)
  const nextFor = (pw) => scheduledWorkouts.filter((sw) => sw.program_workout_id === pw.id && sw.scheduled_date >= today && !isDone(sw)).map((sw) => sw.scheduled_date).sort()[0] ?? null
  const shownWeek = week && week <= weeks ? week : null
  const name = firstName(client.full_name)

  return (
    <div className="space-y-3 lg:space-y-4">
      {programAssignment ? (
        <BlockBanner client={client} assignment={programAssignment} days={programWorkouts} onEdit={() => setEditOpen(true)} onChange={() => setAssignOpen(true)} />
      ) : (
        <Card className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <span className="w-11 h-11 rounded-[14px] bg-accent-soft text-accent flex items-center justify-center shrink-0"><ClipboardList size={20} /></span>
            <div className="min-w-0">
              <p className="font-bold text-ink">No program yet</p>
              <p className="text-[13px] text-muted">Assign one, or build {name} a block with New block.</p>
            </div>
          </div>
          <Button size="sm" onClick={() => setAssignOpen(true)}>Assign program</Button>
        </Card>
      )}
      {notice && <p role="status" className="text-[13px] font-semibold text-warn bg-warn-soft rounded-[14px] px-4 py-3">{notice}</p>}

      {sessions.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2 items-start">
          {sessions.map((pw) => (
            <SessionCard
              key={pw.id}
              pw={pw}
              exercises={exercisesForWeek(workoutExercises[pw.id] ?? [], shownWeek)}
              open={openSession === pw.id}
              onToggle={() => setOpenSession(openSession === pw.id ? null : pw.id)}
              next={nextFor(pw)}
              onSchedule={() => setScheduleFor(pw)}
              onProgress={ownCurrent ? () => setProgressFor(pw) : null}
              onEdit={ownCurrent ? () => setEditingBlockId(programAssignment.programs.id) : null}
            />
          ))}
        </div>
      )}
      {programAssignment && sessions.length === 0 && ownCurrent && (
        <Card><EmptyState icon={Dumbbell} title="No sessions in this block yet" body="Add its sessions in the builder." action={<Button size="sm" onClick={() => setEditingBlockId(programAssignment.programs.id)}><Pencil size={16} /> Edit</Button>} /></Card>
      )}

      <ProgramBlocks
        folded
        client={client} programAssignment={programAssignment} programWorkouts={programWorkouts}
        allPrograms={allPrograms} allProgramWorkouts={allProgramWorkouts}
        refreshKey={props.blocksKey} onNewBlock={(count) => setNewBlock({ count })} onOpen={setEditingBlockId} onUnqueue={props.onUnqueueProgram}
      />
      <ClientMadePrograms client={client} />

      <Segmented
        className="max-w-[320px]"
        value={section}
        onChange={setSection}
        options={[{ value: 'history', label: 'Sessions done' }, { value: 'pbs', label: 'Personal bests' }]}
      />
      {section === 'history' && <History {...props} clientName={client.full_name} onOpenWorkout={onOpenWorkout} />}
      {section === 'pbs' && <PersonalBests personalBests={props.personalBests} />}

      <AssignProgramSheet
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        clientId={client.id}
        clientName={name}
        allPrograms={allPrograms}
        allProgramWorkouts={allProgramWorkouts}
        programAssignment={programAssignment}
        onAssign={async (program, plan) => {
          const res = await onAssignProgram(program, plan)
          if (res?.ok) setNotice(res.scheduleFailed ? "The program is assigned, but its sessions didn't go on the calendar. Use Fill the calendar on the Calendar tab." : null)
          return res
        }}
      />
      {editOpen && programAssignment && (
        <EditBlockSheet
          open
          onClose={() => setEditOpen(false)}
          clientName={name}
          assignment={programAssignment}
          days={programWorkouts}
          scheduledWorkouts={scheduledWorkouts}
          onSave={async (f) => {
            const res = await props.onUpdateBlock(f)
            if (res?.ok) setNotice(res.scheduleFailed ? "The dates are saved, but the sessions didn't all go on the calendar. Use Fill the calendar on the Calendar tab." : null)
            return res
          }}
          onRemove={() => { setEditOpen(false); setRemoveOpen(true) }}
        />
      )}
      {scheduleFor && programAssignment && (
        <ScheduleSessionSheet
          open
          onClose={() => setScheduleFor(null)}
          session={scheduleFor}
          sessionName={scheduleFor.name || `Day ${scheduleFor.day_number}`}
          clientName={name}
          blockStart={programAssignment.start_date}
          blockEnd={blockEnd}
          scheduledWorkouts={scheduledWorkouts}
          isDone={isDone}
          onAdd={onScheduleWorkout}
          onRemove={onRemoveScheduled}
        />
      )}
      {progressFor && programAssignment && (
        <ProgressSheet
          open
          onClose={() => setProgressFor(null)}
          session={progressFor}
          sessionName={progressFor.name || `Day ${progressFor.day_number}`}
          exercises={workoutExercises[progressFor.id] ?? []}
          weeks={weeks}
          runsIn={(w) => builtWeekFor(programWorkouts, w) === (progressFor.week_number || 1)}
          currentWeek={shownWeek}
          onSaved={() => props.onRefreshExercises([progressFor.id])}
        />
      )}
      {newBlock && (
        <NewBlockSheet
          open
          onClose={() => setNewBlock(null)}
          client={client}
          clientName={name}
          programAssignment={programAssignment}
          nextBlockStart={props.nextBlockStart}
          blockCount={newBlock.count}
          allPrograms={allPrograms}
          allProgramWorkouts={allProgramWorkouts}
          onCreate={async (f) => {
            const res = await props.onNewBlock(f)
            if (res?.ok) { setNewBlock(null); setEditingBlockId(res.id) }
            return res
          }}
        />
      )}
      <Sheet
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        title="Remove program?"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" disabled={removing} onClick={() => setRemoveOpen(false)}>Keep it</Button>
            <Button variant="danger" className="flex-1" disabled={removing} onClick={async () => { setRemoving(true); const ok = await onRemoveProgram(); setRemoving(false); if (ok) setRemoveOpen(false) }}>
              {removing ? 'Removing' : 'Remove program'}
            </Button>
          </div>
        }
      >
        <div className="flex gap-3">
          <AlertCircle size={20} className="text-bad shrink-0 mt-0.5" />
          <p className="text-[15px] text-ink leading-relaxed">
            This takes <span className="font-bold">{programAssignment?.programs?.name}</span> off {client.full_name}'s profile. Its upcoming sessions come off the calendar. Completed ones stay.
          </p>
        </div>
      </Sheet>
    </div>
  )
}

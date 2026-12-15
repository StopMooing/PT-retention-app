// Calendar: everything on one client's month. Sessions (planned and done), check-ins (sent,
// replied, next one due), weigh-ins, measurements and photos, food logged (a dot when the day's
// calories hit the target), meal plan start, recipes the coach added, habits starting and
// check-in tasks coming up. Filter chips narrow it down. Tap a session to open it, tap a day
// (or +) to add a session, meal plan, recipe or habit there, drag a session to move it (desktop).
// A month on bigger screens, a week at a time on a phone. Saving lives in ClientProfile.jsx.
import { useEffect, useState } from 'react'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors, closestCenter, useDraggable, useDroppable } from '@dnd-kit/core'
import { ChevronLeft, ChevronRight, ChevronDown, Plus, X, Check, Search, CalendarPlus, MessageSquare, Scale, Ruler, Camera, Utensils, ListChecks, BookOpen, Repeat, SlidersHorizontal } from 'lucide-react'
import { Button, Card, Chip, Sheet } from '../../ui'
import { supabase } from '../../supabase'
import { toLocalDateStr, dayOf, firstName, dayNutrition } from '../lib'
import { addDays, mondayOf, parseDay, daysBetween } from '../../client/dates.js'
import { checkinStatus, calorieBand, isPaused, fmtKg } from '../../client/metrics'
import { prescriptionText } from '../../lib/setTargets.js'
import { programPlan, assignmentWeeks, assignmentEndDate, blockWeekOf, daysPerWeek, defaultTrainingDays, trainingDaysFor, requiredDays } from '../../lib/schedule.js'
import { TASK_KINDS, taskStatus } from '../../lib/clientTasks'
import { fetchTasks, fetchTaskEntries } from '../../lib/clientTasksData'
import { monthOf, shiftMonth, monthWeeks, monthTitle, WEEKDAY_SHORT } from './monthGrid'
import { fetchClientPlan, fetchPlans, fetchRecipes, planStartDay } from '../../lib/mealLibrary'
import { fetchIntake } from '../../lib/intake'
import { AddChooser, RecipeDaySheet, HabitSheet } from './CalendarAdd'
import MealPlanPicker from './MealPlanPicker'

const FILTERS = [
  { key: 'training', label: 'Training' },
  { key: 'nutrition', label: 'Nutrition' },
  { key: 'checkins', label: 'Check-ins' },
  { key: 'body', label: 'Body' },
  { key: 'habits', label: 'Habits' },
]
const dayLabel = (ds, opts) => parseDay(ds).toLocaleDateString('en-AU', opts)

/* ---------------- Sessions on the grid ---------------- */
function SessionChip({ sw, done, missed, onOpen, onRemove, draggable }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: sw.id, disabled: !draggable })
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, opacity: isDragging ? 0.5 : 1, zIndex: 999, position: 'relative' } : {}
  return (
    <div ref={setNodeRef} style={style} {...attributes} className="group relative">
      <button
        type="button"
        {...(draggable ? listeners : {})}
        onClick={(e) => { e.stopPropagation(); onOpen(sw) }}
        className={`w-full text-left text-xs font-bold px-2 py-1.5 rounded-[10px] truncate transition-colors ${
          done ? 'bg-accent text-on-accent' : missed ? 'bg-transparent text-muted border border-dashed border-line-strong' : sw._isCustom ? 'bg-surface-2 text-ink border border-line-strong' : 'bg-accent-soft text-accent'
        }`}
        title={missed ? `${sw._displayName || 'Workout'}, not done` : undefined}
      >
        {done && <Check size={11} strokeWidth={3} className="inline -mt-0.5 mr-0.5" />}
        {sw._displayName || 'Workout'}
        {missed && <span className="block text-[10px] font-semibold">Not done</span>}
      </button>
      {onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(sw) }}
          aria-label={`Take ${sw._displayName || 'this session'} off the calendar`}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-surface border border-line-strong text-muted hover:text-bad rounded-full hidden group-hover:flex items-center justify-center z-10"
        >
          <X size={11} />
        </button>
      )}
    </div>
  )
}

function EventLine({ ev, onOpenTab }) {
  const Icon = ev.icon
  const inner = (
    <>
      <Icon size={12} className="shrink-0" />
      <span className="line-clamp-2 break-words">{ev.text}</span>
      {ev.dot && <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" aria-label="On target" />}
    </>
  )
  const cls = `w-full flex items-center gap-1 text-[11px] leading-4 text-left ${ev.strong ? 'font-bold text-ink' : 'text-muted'}`
  const act = ev.onClick || (ev.tab ? () => onOpenTab(ev.tab) : null)
  return act
    ? <button type="button" onClick={(e) => { e.stopPropagation(); act() }} className={`${cls} hover:text-ink`}>{inner}</button>
    : <span className={cls} onClick={(e) => e.stopPropagation()}>{inner}</span>
}

function MonthDay({ ds, month, today, blockWeek, sessions, events, isDone, dragging, onAdd, onOpen, onRemove, onOpenTab, canAdd }) {
  const { setNodeRef, isOver } = useDroppable({ id: ds })
  const inMonth = ds.slice(0, 7) === month.slice(0, 7)
  const shown = events.slice(0, 3)
  return (
    <div
      ref={setNodeRef}
      onClick={() => canAdd && onAdd(ds)}
      className={`group/day min-h-[124px] p-1.5 border-r border-line last:border-r-0 transition-colors ${canAdd ? 'cursor-pointer' : ''} ${
        isOver && dragging ? 'bg-accent-soft' : !inMonth ? 'bg-bg/60' : ds < today ? 'bg-bg/30' : ''
      }`}
    >
      <div className="flex items-center justify-between mb-1">
        <span className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-bold ${ds === today ? 'bg-accent text-on-accent' : inMonth ? 'text-ink' : 'text-faint'}`}>{parseDay(ds).getDate()}</span>
        {blockWeek && <span className="text-[11px] font-semibold text-muted">Week {blockWeek}</span>}
        {canAdd && !dragging && !blockWeek && (
          <span className="w-6 h-6 rounded-full text-muted opacity-0 group-hover/day:opacity-100 flex items-center justify-center" aria-hidden="true"><Plus size={14} /></span>
        )}
      </div>
      <div className="flex flex-col gap-1">
        {sessions.map((sw) => {
          const done = isDone(sw)
          return <SessionChip key={sw.id} sw={sw} done={done} missed={!done && ds < today} draggable={!done} onOpen={onOpen} onRemove={done ? null : onRemove} />
        })}
        {shown.map((ev, i) => <EventLine key={i} ev={ev} onOpenTab={onOpenTab} />)}
        {events.length > shown.length && <span className="text-[11px] text-muted">{events.length - shown.length} more</span>}
      </div>
    </div>
  )
}

/* ---------------- Sheets ---------------- */
function FindWorkoutSheet({ open, date, onClose, allPrograms, allProgramWorkouts, workoutExercises, programAssignment, onSchedule }) {
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState(programAssignment?.programs?.id ?? null)
  const [selected, setSelected] = useState(null)
  const [saving, setSaving] = useState(false)
  function close() { setSearch(''); setSelected(null); onClose() }
  const q = search.trim().toLowerCase()
  // The current block's sessions are listed first, then the coach's programs.
  const programs = programAssignment?.programs && !allPrograms.some((p) => p.id === programAssignment.programs.id)
    ? [{ ...programAssignment.programs, id: programAssignment.programs.id }, ...allPrograms]
    : allPrograms
  const results = q
    ? [...new Map(allProgramWorkouts.filter((pw) => pw.name?.toLowerCase().includes(q) || programs.find((p) => p.id === pw.program_id && p.name?.toLowerCase().includes(q))).map((pw) => [pw.id, pw])).values()]
    : null

  function WorkoutRow({ pw, showProgram }) {
    const ex = workoutExercises[pw.id] ?? []
    const isSel = selected?.id === pw.id
    return (
      <div className={isSel ? 'bg-accent-soft rounded-[14px]' : ''}>
        <button onClick={() => setSelected(isSel ? null : pw)} className="w-full flex items-center gap-3 px-3 py-3 text-left rounded-[14px] hover:bg-surface-2">
          <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${isSel ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}`}>{isSel && <Check size={12} strokeWidth={3} />}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink truncate">{pw.name || `Day ${pw.day_number}`}</span>
            <span className="block text-[13px] text-muted">{showProgram ? `${programs.find((p) => p.id === pw.program_id)?.name ?? 'Program'} · ` : ''}{ex.length} {ex.length === 1 ? 'exercise' : 'exercises'}</span>
          </span>
        </button>
        {isSel && ex.length > 0 && (
          <ol className="px-4 pb-3 pl-11 space-y-1">
            {ex.map((e) => (
              <li key={e.id} className="flex justify-between gap-2 text-[13px]"><span className="text-ink truncate">{e.exercises?.name}</span><span className="text-muted shrink-0">{prescriptionText(e)}</span></li>
            ))}
          </ol>
        )}
      </div>
    )
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Add a session"
      footer={
        <Button block size="lg" disabled={!selected || saving} onClick={async () => { setSaving(true); const ok = await onSchedule(selected, parseDay(date)); setSaving(false); if (ok) close() }}>
          {saving ? 'Saving' : date ? `Add on ${dayLabel(date, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Add'}
        </Button>
      }
    >
      <label className="relative block mb-3">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
        <input value={search} onChange={(e) => { setSearch(e.target.value); setSelected(null) }} placeholder="Search sessions or programs" className="w-full h-11 pl-11 pr-4 rounded-full border border-line-strong bg-surface text-ink placeholder:text-faint outline-none focus:border-accent" />
      </label>
      {results ? (
        results.length === 0 ? <p className="text-sm text-muted text-center py-6">No sessions match.</p> : results.map((pw) => <WorkoutRow key={pw.id} pw={pw} showProgram />)
      ) : programs.length === 0 ? (
        <p className="text-sm text-muted text-center py-6">Build a program on the Programs page first.</p>
      ) : (
        programs.map((p) => {
          const pws = allProgramWorkouts.filter((pw) => pw.program_id === p.id)
          const isOpen = expanded === p.id
          return (
            <div key={p.id} className="border-b border-line last:border-0">
              <button onClick={() => { setExpanded(isOpen ? null : p.id); setSelected(null) }} className="w-full flex items-center gap-3 py-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><span className="font-bold text-ink truncate">{p.name}</span>{programAssignment?.programs?.id === p.id && <Chip tone="accent">Current</Chip>}</span>
                  <span className="block text-[13px] text-muted">{pws.length} {pws.length === 1 ? 'session' : 'sessions'}</span>
                </span>
                <ChevronDown size={18} className={`text-faint transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="pb-2">
                  {pws.length === 0 ? <p className="text-[13px] text-muted px-3 pb-2">No sessions in this program yet.</p> : pws.map((pw) => <WorkoutRow key={pw.id} pw={pw} />)}
                </div>
              )}
            </div>
          )
        })
      )}
    </Sheet>
  )
}

// Puts the rest of the current block on the calendar on the chosen weekdays, from a day on
// to the block's end. Sessions already there aren't doubled up.
function FillScheduleSheet({ open, onClose, programAssignment, programWorkouts, onAutoSchedule, canTrain = null }) {
  const today = toLocalDateStr()
  const n = daysPerWeek(programWorkouts)
  const need = requiredDays(n)
  const start = programAssignment.start_date
  const [from, setFrom] = useState(() => (start > today ? start : today))
  // The days they said they can train, when they did.
  const [days, setDays] = useState(() => (canTrain?.length ? trainingDaysFor(n, canTrain) : defaultTrainingDays(n)))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const plan = programPlan({ days: programWorkouts, weeks: assignmentWeeks(programAssignment, programWorkouts), startDate: start, trainingDays: days }).filter((p) => p.scheduled_date >= from)
  const ready = days.length === need && plan.length > 0
  const toggle = (d) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b))
  async function save() {
    setSaving(true)
    setError(null)
    const ok = await onAutoSchedule(from, days)
    setSaving(false)
    if (!ok) setError("Couldn't fill the calendar. Try again.")
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Fill the calendar"
      footer={<Button block size="lg" disabled={!ready || saving} onClick={save}>{saving ? 'Adding' : `Add up to ${plan.length} ${plan.length === 1 ? 'session' : 'sessions'}`}</Button>}
    >
      <p className="text-[14px] text-muted -mt-1 mb-4">Puts {programAssignment.programs?.name}'s sessions on the calendar, in order, up to {dayLabel(assignmentEndDate(programAssignment, programWorkouts), { day: 'numeric', month: 'short' })}. Sessions already there aren't doubled up.</p>
      <label className="block mb-4">
        <span className="block text-sm font-semibold text-ink mb-1.5">From</span>
        <input type="date" value={from} min={start} onChange={(e) => e.target.value && setFrom(e.target.value)} className="w-full h-12 px-4 rounded-[14px] border border-line-strong bg-surface text-ink outline-none focus:border-accent" />
      </label>
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <p className="text-sm font-semibold text-ink">Training days</p>
        <p className={`text-[13px] ${days.length === need ? 'text-muted' : 'text-warn font-semibold'}`}>{days.length === need ? `${need} a week` : `Pick ${need} (${days.length} picked)`}</p>
      </div>
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Training days">
        {WEEKDAY_SHORT.map((d, i) => (
          <button key={d} type="button" aria-pressed={days.includes(i + 1)} onClick={() => toggle(i + 1)} className={`h-11 rounded-full text-[13px] font-bold transition-colors ${days.includes(i + 1) ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted hover:text-ink'}`}>{d}</button>
        ))}
      </div>
      {error && <p role="alert" className="text-[13px] font-semibold text-bad mt-3">{error}</p>}
    </Sheet>
  )
}

/* ---------------- Tab ---------------- */
export default function CalendarTab(props) {
  const {
    client, programAssignment, programWorkouts, scheduledWorkouts, workoutLogs, checkins, weightLogs, progressPhotos, foodLogs, targets,
    allPrograms, allProgramWorkouts, workoutExercises, onScheduleWorkout, onRemoveScheduled, onMoveWorkout, onOpenWorkout, onAutoSchedule, onOpenTab,
    habits, coachId, tv, onHabitAdded,
  } = props
  const today = toLocalDateStr()
  const [month, setMonth] = useState(() => monthOf(today))
  const [weekStart, setWeekStart] = useState(() => mondayOf(today))
  const [on, setOn] = useState(() => new Set(FILTERS.map((f) => f.key)))
  const [addDate, setAddDate] = useState(null)
  const [fillOpen, setFillOpen] = useState(() => !!props.openFill) // Needs you: Fill the calendar
  const [showOpen, setShowOpen] = useState(false) // phone: the Show filters sheet
  const [canTrain, setCanTrain] = useState(null)
  useEffect(() => {
    let live = true
    fetchIntake(client.id).then(({ data }) => { if (live) setCanTrain(data?.training_days?.length ? data.training_days : null) })
    return () => { live = false }
  }, [client.id])
  const [dragging, setDragging] = useState(null)
  const [notice, setNotice] = useState(null)
  const [extra, setExtra] = useState({ measurements: [], tasks: [], entries: {} })
  const [chooseFor, setChooseFor] = useState(null) // the day the Add chooser is open for
  const [planFor, setPlanFor] = useState(null)
  const [recipeFor, setRecipeFor] = useState(null)
  const [habitFor, setHabitFor] = useState(null)
  const [food, setFood] = useState({ choice: null, planName: null, recipeDays: [], recipes: [] })
  const [foodKey, setFoodKey] = useState(0)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )

  // Measurements and check-in tasks aren't loaded for the rest of the profile.
  useEffect(() => {
    let live = true
    ;(async () => {
      const [m, tasks] = await Promise.all([
        supabase.from('body_measurements').select('id, measured_on').eq('client_id', client.id).order('measured_on', { ascending: false }).limit(200),
        fetchTasks([client.id]),
      ])
      const entries = await fetchTaskEntries(tasks)
      if (live) setExtra({ measurements: m.data ?? [], tasks, entries: entries[client.id] ?? {} })
    })()
    return () => { live = false }
  }, [client.id])

  // The meal plan (and its start day) and recipes put on days, for the Nutrition events.
  useEffect(() => {
    let live = true
    ;(async () => {
      const [choice, days] = await Promise.all([
        fetchClientPlan(client.id).catch(() => null),
        supabase.from('client_recipe_days').select('id, recipe_id, day, meal_type').eq('client_id', client.id).then((r) => r.data ?? []),
      ])
      const [plans, recipes] = await Promise.all([choice ? fetchPlans().catch(() => []) : [], days.length ? fetchRecipes().catch(() => []) : []])
      if (live) setFood({ choice, planName: plans.find((p) => p.id === choice?.plan_id)?.name ?? null, recipeDays: days, recipes })
    })()
    return () => { live = false }
  }, [client.id, foodKey])

  const doneLog = (sw) => workoutLogs.find((l) => l.scheduled_workout_id === sw.id && l.completed) ?? null
  const isDone = (sw) => !!doneLog(sw)
  const openSw = (sw) => onOpenWorkout(sw, doneLog(sw))
  const canAdd = true
  const blockEnd = programAssignment ? assignmentEndDate(programAssignment, programWorkouts) : null
  const blockWeek = (ds) => (programAssignment && ds <= blockEnd ? blockWeekOf(programAssignment.start_date, ds) : null)

  async function removeSw(sw) {
    if (isDone(sw)) return
    if (!window.confirm(`Take ${sw._displayName || 'this session'} off ${firstName(client.full_name)}'s calendar?`)) return
    const err = await onRemoveScheduled(sw.id)
    setNotice(err || null)
  }

  // Everything but sessions, for one day, in the order shown.
  const ci = checkinStatus(checkins, today)
  const ciDue = isPaused(client, today) ? null : ci.due ? today : ci.nextDate
  function eventsFor(ds) {
    const out = []
    if (on.has('checkins')) {
      for (const c of checkins) {
        if (dayOf(c.submitted_at) === ds) out.push({ icon: MessageSquare, text: c.coach_reply ? 'Check-in, replied' : 'Check-in, to reply', strong: !c.coach_reply, tab: 'checkins' })
      }
      if (ciDue === ds && !checkins.some((c) => dayOf(c.submitted_at) === ds)) out.push({ icon: MessageSquare, text: 'Check-in due', tab: 'checkins' })
      if (ds >= today) {
        for (const t of extra.tasks) {
          const every = Number(t.every_days) || 7
          const gap = daysBetween(t.start_date, ds)
          if (gap < 0 || gap % every !== 0) continue
          const st = taskStatus(t, extra.entries[t.kind], today)
          if (st.state === 'done' && st.due === ds) continue
          out.push({ icon: ListChecks, text: `${TASK_KINDS[t.kind]?.label ?? 'Task'} due` })
        }
      }
    }
    if (on.has('body')) {
      const w = weightLogs.filter((x) => x.logged_date === ds).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
      if (w) out.push({ icon: Scale, text: `${fmtKg(parseFloat(w.weight_kg))} kg` })
      if (extra.measurements.some((m) => m.measured_on === ds)) out.push({ icon: Ruler, text: 'Measurements' })
      if (progressPhotos.some((p) => (p.taken_date || dayOf(p.created_at)) === ds)) out.push({ icon: Camera, text: 'Photos' })
    }
    if (on.has('nutrition')) {
      if (food.planName && planStartDay(food.choice) === ds) out.push({ icon: BookOpen, text: `Meal plan starts: ${food.planName}`, strong: true, tab: 'nutrition' })
      for (const r of food.recipeDays) {
        if (r.day !== ds) continue
        const name = food.recipes.find((x) => x.id === r.recipe_id)?.name ?? 'Recipe'
        out.push({ icon: Utensils, text: name, onClick: () => removeRecipeDay(r, name) })
      }
      const n = dayNutrition(foodLogs, [], ds)
      if (n.food.length) out.push({ icon: Utensils, text: `${n.calories.toLocaleString('en-AU')} kcal`, dot: calorieBand(n.calories, targets?.calories) === 'hit', tab: 'nutrition' })
    }
    if (on.has('habits')) {
      for (const h of habits ?? []) {
        if ((h.starts_on || dayOf(h.created_at)) === ds) out.push({ icon: Repeat, text: `Habit starts: ${h.name}` })
      }
    }
    return out
  }
  async function removeRecipeDay(r, name) {
    if (!window.confirm(`Take ${name} off ${firstName(client.full_name)}'s food log for ${dayLabel(r.day, { weekday: 'short', day: 'numeric', month: 'short' })}?`)) return
    const { data, error } = await supabase.from('client_recipe_days').delete().eq('id', r.id).select('id')
    if (error || !data?.length) { setNotice("Couldn't take that recipe off. Try again."); return }
    setFood((f) => ({ ...f, recipeDays: f.recipeDays.filter((x) => x.id !== r.id) }))
  }
  function pick(kind) {
    const ds = chooseFor
    setChooseFor(null)
    if (kind === 'session') setAddDate(ds)
    if (kind === 'plan') setPlanFor(ds)
    if (kind === 'recipe') setRecipeFor(ds)
    if (kind === 'habit') setHabitFor(ds)
    if (kind === 'targets') onOpenTab('nutrition')
  }
  const sessionsFor = (ds) => (on.has('training') ? scheduledWorkouts.filter((sw) => sw.scheduled_date === ds) : [])
  const toggleFilter = (k) => setOn((prev) => { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next.size ? next : prev })
  const weeks = monthWeeks(month)
  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  return (
    <div className="space-y-3 lg:space-y-4">
      {/* Phone: one row, a Show button (the filters open in a sheet) and Fill the calendar. */}
      <div className="md:hidden flex items-center gap-2">
        <Button variant="secondary" size="sm" className="min-w-0" onClick={() => setShowOpen(true)}>
          <SlidersHorizontal size={16} /> <span className="truncate">{on.size === FILTERS.length ? 'Show: all' : `Show: ${on.size} of ${FILTERS.length}`}</span>
        </Button>
        {programAssignment && programWorkouts.length > 0 && (
          <Button variant="secondary" size="sm" className="ml-auto shrink-0" onClick={() => setFillOpen(true)}><CalendarPlus size={16} /> Fill the calendar</Button>
        )}
      </div>
      <Sheet open={showOpen} onClose={() => setShowOpen(false)} title="Show on the calendar">
        <div className="flex flex-col gap-1 -mx-1">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={on.has(f.key)} onClick={() => toggleFilter(f.key)} className="flex items-center gap-3 px-3 h-12 rounded-[14px] text-left text-[16px] font-bold text-ink hover:bg-surface-2">
              <span className={`w-6 h-6 rounded-[7px] border-2 flex items-center justify-center ${on.has(f.key) ? 'bg-accent border-accent text-on-accent' : 'border-line-strong'}`}>{on.has(f.key) && <Check size={14} strokeWidth={3} />}</span>
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-[13px] text-muted mt-3">At least one stays on.</p>
      </Sheet>
      <div className="max-md:hidden flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-semibold text-muted">Show</span>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" aria-pressed={on.has(f.key)} onClick={() => toggleFilter(f.key)} className={`h-9 px-3 rounded-full text-sm font-bold inline-flex items-center gap-1.5 border transition-colors ${on.has(f.key) ? 'bg-accent-soft text-ink border-accent' : 'bg-transparent text-muted border-line-strong hover:text-ink'}`}>
            <span className={`w-4 h-4 rounded-[5px] border flex items-center justify-center ${on.has(f.key) ? 'bg-accent border-accent text-on-accent' : 'border-line-strong'}`}>{on.has(f.key) && <Check size={11} strokeWidth={3} />}</span>
            {f.label}
          </button>
        ))}
        {programAssignment && programWorkouts.length > 0 && (
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setFillOpen(true)}><CalendarPlus size={16} /> Fill the calendar</Button>
        )}
      </div>
      {notice && <p role="status" className="text-[13px] font-semibold text-warn bg-warn-soft rounded-[14px] px-4 py-3">{notice}</p>}

      {/* Month, drag to move (bigger screens) */}
      <Card padded={false} className="hidden md:block overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3">
          <p className="flex-1 text-[17px] font-bold text-ink">{monthTitle(month)}</p>
          <Button variant="ghost" size="sm" onClick={() => setMonth(monthOf(today))}>Today</Button>
          <button onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Earlier month" className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:bg-surface-2"><ChevronLeft size={18} /></button>
          <button onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label="Later month" className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:bg-surface-2"><ChevronRight size={18} /></button>
        </div>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={({ active }) => setDragging(scheduledWorkouts.find((sw) => sw.id === active.id) ?? null)}
          onDragEnd={({ active, over }) => { setDragging(null); if (over && active.id !== over.id) onMoveWorkout(active.id, over.id) }}
        >
          <div className="grid grid-cols-7 border-y border-line">
            {WEEKDAY_SHORT.map((d) => <div key={d} className="py-2 text-center text-xs font-semibold text-muted">{d}</div>)}
          </div>
          {weeks.map((wk) => (
            <div key={wk[0]} className="grid grid-cols-7 border-b border-line last:border-b-0">
              {wk.map((ds, i) => (
                <MonthDay
                  key={ds} ds={ds} month={month} today={today}
                  blockWeek={i === 0 ? blockWeek(ds) : null}
                  sessions={sessionsFor(ds)} events={eventsFor(ds)} isDone={isDone} dragging={dragging}
                  canAdd={canAdd} onAdd={setChooseFor} onOpen={openSw} onRemove={removeSw} onOpenTab={onOpenTab}
                />
              ))}
            </div>
          ))}
          <DragOverlay>
            {dragging ? <div className="bg-surface border-2 border-accent rounded-[10px] px-2 py-1.5 shadow-xl w-[120px] text-xs font-bold text-accent truncate">{dragging._displayName}</div> : null}
          </DragOverlay>
        </DndContext>
      </Card>

      {/* Week agenda (phone) */}
      <Card padded={false} className="md:hidden overflow-hidden">
        <div className="flex items-center gap-1 px-4 py-3">
          <p className="flex-1 text-[16px] font-bold text-ink">
            {dayLabel(weekDates[0], { day: 'numeric', month: 'short' })} to {dayLabel(weekDates[6], { day: 'numeric', month: 'short' })}
            {blockWeek(weekDates[0]) && <span className="block text-[13px] font-semibold text-muted">Week {blockWeek(weekDates[0])} of {assignmentWeeks(programAssignment, programWorkouts)}</span>}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setWeekStart(mondayOf(today))}>Today</Button>
          <button onClick={() => setWeekStart((w) => addDays(w, -7))} aria-label="Earlier week" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2"><ChevronLeft size={18} /></button>
          <button onClick={() => setWeekStart((w) => addDays(w, 7))} aria-label="Later week" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2"><ChevronRight size={18} /></button>
        </div>
        <ul className="border-t border-line divide-y divide-line">
          {weekDates.map((ds) => {
            const items = sessionsFor(ds)
            const evs = eventsFor(ds)
            return (
              <li key={ds} className="flex gap-3 px-4 py-2.5">
                {/* Tapping the date adds something on that day; a day with nothing on it says so. */}
                <button
                  type="button"
                  onClick={() => setChooseFor(ds)}
                  aria-label={`Add something on ${dayLabel(ds, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                  className={`w-10 shrink-0 text-center pt-1 rounded-[10px] self-start ${ds === today ? 'text-accent' : 'text-muted'}`}
                >
                  <span className="block text-[11px] font-bold">{dayLabel(ds, { weekday: 'short' })}</span>
                  <span className="block font-display text-lg leading-tight">{parseDay(ds).getDate()}</span>
                </button>
                <span className="flex-1 min-w-0 flex flex-col gap-1.5 justify-center min-h-[44px]">
                  {items.map((sw) => {
                    const done = isDone(sw)
                    // A day before they joined isn't a missed session.
                    const missed = !done && ds < today && ds >= dayOf(client.created_at)
                    return (
                      <button
                        key={sw.id}
                        onClick={() => openSw(sw)}
                        className={`w-full min-w-0 text-left px-3 py-2.5 rounded-[12px] text-sm font-bold truncate ${done ? 'bg-accent text-on-accent' : missed ? 'border border-dashed border-line-strong text-muted' : 'bg-accent-soft text-accent'}`}
                      >
                        {done && <Check size={13} strokeWidth={3} className="inline -mt-0.5 mr-1" />}{sw._displayName}
                        {missed && <span className="font-semibold"> · Not done</span>}
                      </button>
                    )
                  })}
                  {evs.length > 0 && (
                    <span className="flex flex-col gap-1">
                      {evs.map((ev, i) => <EventLine key={i} ev={ev} onOpenTab={onOpenTab} />)}
                    </span>
                  )}
                  {canAdd && items.length === 0 && evs.length === 0 && (
                    <button type="button" onClick={() => setChooseFor(ds)} className="h-10 rounded-[12px] text-[13px] font-semibold text-faint hover:text-ink hover:bg-surface-2 inline-flex items-center gap-1.5 px-3 self-start">
                      <Plus size={14} /> Add
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </Card>

      <AddChooser open={!!chooseFor} date={chooseFor} clientFirst={firstName(client.full_name)} onClose={() => setChooseFor(null)} onPick={pick} />
      {planFor && (
        <MealPlanPicker
          open
          onClose={() => setPlanFor(null)}
          clientId={client.id}
          clientFirst={firstName(client.full_name)}
          currentPlanId={food.choice?.plan_id}
          currentStart={food.choice?.starts_on ?? null}
          startDay={planFor}
          calorieTarget={targets?.calories || 0}
          hasTargets={(targets?.calories || 0) > 0}
          onPicked={() => setFoodKey((k) => k + 1)}
          onTargets={(nt) => {
            tv.setCalorieTarget(String(nt.calorie_target)); tv.setProteinTarget(String(nt.protein_target_g))
            tv.setCarbsTarget(String(nt.carbs_target_g)); tv.setFatsTarget(String(nt.fats_target_g))
          }}
        />
      )}
      {recipeFor && (
        <RecipeDaySheet
          open date={recipeFor} clientId={client.id} clientFirst={firstName(client.full_name)}
          onClose={() => setRecipeFor(null)}
          onAdded={() => setFoodKey((k) => k + 1)}
        />
      )}
      {habitFor && (
        <HabitSheet
          open date={habitFor} clientId={client.id} clientFirst={firstName(client.full_name)} coachId={coachId}
          onClose={() => setHabitFor(null)}
          onAdded={(h) => { onHabitAdded?.(h); setOn((prev) => new Set([...prev, 'habits'])) }}
        />
      )}
      <FindWorkoutSheet
        open={!!addDate}
        date={addDate}
        onClose={() => setAddDate(null)}
        allPrograms={allPrograms}
        allProgramWorkouts={[...programWorkouts.filter((pw) => !allProgramWorkouts.some((a) => a.id === pw.id)), ...allProgramWorkouts]}
        workoutExercises={workoutExercises}
        programAssignment={programAssignment}
        onSchedule={onScheduleWorkout}
      />
      {fillOpen && programAssignment && (
        <FillScheduleSheet
          key={canTrain ? canTrain.join() : 'any'}
          open
          canTrain={canTrain}
          onClose={() => setFillOpen(false)}
          programAssignment={programAssignment}
          programWorkouts={programWorkouts}
          onAutoSchedule={async (from, days) => {
            const res = await onAutoSchedule(from, days)
            if (!res?.ok) return false
            setNotice(null)
            setFillOpen(false)
            setMonth(monthOf(from))
            setWeekStart(mondayOf(from))
            return true
          }}
        />
      )}
    </div>
  )
}

// Training: Workouts | Programs at the top. Workouts is the week's sessions (a week at a
// time, back and forward), then on-demand and saved workouts. Programs is the active
// program with its workouts, then on-demand programs. Adding, moving and copying sessions
// happen in sheets.
import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  ChevronRight, Plus, Sparkles, CalendarPlus, Check, Dumbbell, Bookmark, Play, Copy, Pencil,
} from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Button, Segmented, Sheet, SectionLabel, Chip, Field } from '../ui'
import { toLocalDateStr, formatShortDate, addDays, mondayOf, weekDays, weekLabel, shortDayLabel, dayMonth, parseDay } from './dates'
import { SCHEDULE_WINDOW, fetchMyPrograms } from './data'
import {
  isDone, workoutName, groupByDate, estMinutes, plural, muscleGroups, programWeeks, programProgress,
  sessionsInWeek, sessionStatusLine, sessionExercises, readiness, dailyCheckinFor,
} from './metrics'
import { parseAiJson } from './foods'
import { DayGrid, StepNav, Overlay, BackHeader } from './common'
import { scheduleOne, startProgram, stopProgram } from './programs'
import StartPlanFields from '../lib/StartPlanFields'
import { defaultStartDate, defaultTrainingDays, planReady, planWeeks, daysPerWeek, builtWeeks, builtWeekFor, clientEarliestStart } from '../lib/schedule.js'
import { exercisesForWeek } from '../lib/setTargets.js'
import WorkoutPreview from './WorkoutPreview'
import WeekPlan from './WeekPlan'
import TodaySession from './TodaySession'
import MyProgramEditor from './MyProgramEditor'

const cx = (...c) => c.filter(Boolean).join(' ')

function Row({ onClick, children, className }) {
  return (
    <button onClick={onClick} className={cx('w-full text-left flex items-center gap-3 px-4 py-3.5 min-h-[64px] hover:bg-surface-2 first:rounded-t-[20px] last:rounded-b-[20px]', className)}>
      {children}
    </button>
  )
}

/* ---------- Workout items ----------
   One shape for anything the client can start or add to the calendar:
   { key, type: 'program' | 'saved', id, name, eyebrow, badge, exercises | content, count, mins, muscles } */

// week: the block week, so the time and sets follow that week's targets.
function programItem(pw, exMap, extra = {}, week = null) {
  const exercises = exercisesForWeek(exMap?.[pw.id] ?? [], week)
  return {
    key: `p_${pw.id}`, type: 'program', id: pw.id, name: pw.name || 'Workout', dayNumber: pw.day_number,
    exercises, count: exercises.length, mins: estMinutes(exercises), muscles: muscleGroups(exercises), ...extra,
  }
}

function savedItem(w, extra = {}) {
  const parsed = parseAiJson(w.content || '')
  const exs = Array.isArray(parsed?.exercises) ? parsed.exercises : []
  return {
    key: `s_${w.id}`, type: 'saved', id: w.id, name: w.name || w.title || 'Workout', eyebrow: 'Saved workout', saved: w,
    content: w.content || '', count: exs.length, mins: estMinutes(exs), muscles: muscleGroups(exs), ...extra,
  }
}

// "Day 2" for a one-week program (it repeats), "Week 3, Day 2" when every week is written out.
const dayName = (pw, multiWeek) => (multiWeek ? `Week ${pw.week_number || 1}, Day ${pw.day_number}` : `Day ${pw.day_number}`)

const itemMeta = (it, short) => [it.count ? plural(it.count, 'exercise') : null, it.mins ? `${short ? '' : 'about '}${it.mins} min` : null].filter(Boolean).join(' · ')
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function ItemBadge({ item }) {
  const Icon = item.type === 'saved' ? Bookmark : item.onDemand ? Play : Dumbbell
  return (
    <span className="w-11 h-11 rounded-[14px] bg-accent-soft text-accent flex items-center justify-center shrink-0 text-[13px] font-bold">
      {item.dayNumber && !item.onDemand ? `D${item.dayNumber}` : <Icon size={19} />}
    </span>
  )
}

function ItemList({ items, onOpen, short }) {
  return (
    <Card padded={false} className="divide-y divide-line">
      {items.map((it) => (
        <Row key={it.key} onClick={() => onOpen(it)}>
          <ItemBadge item={it} />
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-bold text-ink truncate">{it.name}</p>
            {itemMeta(it, short) && <p className="text-[13px] text-muted">{itemMeta(it, short)}</p>}
            {!short && it.muscles.length > 0 && <p className="text-[12px] text-faint truncate mt-0.5">{it.muscles.join(' · ')}</p>}
          </div>
          <ChevronRight size={18} className="text-faint shrink-0" />
        </Row>
      ))}
    </Card>
  )
}

/* ---------- Program detail ---------- */

function ProgramDetail({
  eyebrow, program, days, exMap, note, footer, onBack, onOpenItem, onStartItem, onAddItem, progress, busy,
}) {
  const multiWeek = builtWeeks(days) > 1
  const items = days.map((pw) => programItem(pw, exMap, { eyebrow: `${dayName(pw, multiWeek)} of ${program.name}`, week: pw.week_number || 1 }))
  const weeks = multiWeek ? builtWeeks(days) : programWeeks(program)
  const perWeek = daysPerWeek(days)
  const avgMins = items.length ? Math.round(items.reduce((s, it) => s + it.mins, 0) / items.length) : 0
  // One list for a repeating week, a list per week when each week is written out.
  const groups = multiWeek
    ? [...new Set(items.map((it) => it.week))].map((w) => [`Week ${w}`, items.filter((it) => it.week === w)])
    : [['Workouts', items]]
  const stats = [
    weeks ? { label: weeks === 1 ? 'Week' : 'Weeks', value: weeks } : null,
    { label: perWeek === 1 ? 'Day a week' : 'Days a week', value: perWeek },
    avgMins ? { label: 'Min a session', value: `~${avgMins}` } : null,
  ].filter(Boolean)
  return (
    <Overlay>
      <BackHeader onBack={onBack} title={eyebrow} />
      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
        <div>
          <h2 className="font-display text-[30px] leading-[1.05] text-ink">{program.name}</h2>
          {program.description && <p className="text-[15px] text-muted leading-relaxed mt-2">{program.description}</p>}
        </div>
        <Card padded={false} className={cx('grid divide-x divide-line', stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
          {stats.map((s) => (
            <div key={s.label} className="py-3 text-center">
              <p className="font-display text-[26px] leading-none text-ink tabular-nums">{s.value}</p>
              <p className="text-xs text-muted mt-1">{s.label}</p>
            </div>
          ))}
        </Card>
        {progress && progress.total > 0 && (
          <div>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="font-bold text-ink">{progress.upcoming ? `Starts ${shortDayLabel(progress.start)}` : `Week ${progress.week} of ${progress.weeks}`}</span>
              <span className="text-muted tabular-nums">{progress.done} of {plural(progress.total, 'session')} done</span>
            </div>
            <div className="h-2 rounded-full bg-surface-2 overflow-hidden mt-1.5">
              <div className="h-full rounded-full bg-accent" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          </div>
        )}
        {note && <p className="text-[15px] text-ink bg-accent-soft rounded-[16px] px-4 py-3 leading-relaxed">{note}</p>}
        {groups.map(([label, list]) => (
        <section key={label}>
          <SectionLabel>{label}</SectionLabel>
          <Card padded={false} className="divide-y divide-line">
            {list.map((it) => (
              <div key={it.key} className="flex items-center gap-2 pr-3">
                <Row onClick={() => onOpenItem(it)} className="flex-1 min-w-0 pr-1">
                  <ItemBadge item={it} />
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-bold text-ink truncate">{it.name}</p>
                    {itemMeta(it) && <p className="text-[13px] text-muted truncate">{itemMeta(it, true)}</p>}
                  </div>
                </Row>
                <button onClick={() => onAddItem(it)} aria-label={`Add ${it.name} to calendar`} className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 shrink-0">
                  <CalendarPlus size={19} />
                </button>
                <Button variant="soft" size="sm" disabled={busy} onClick={() => onStartItem(it)}>Start</Button>
              </div>
            ))}
          </Card>
        </section>
        ))}
      </div>
      {footer && (
        <div className="shrink-0 border-t border-line bg-bg px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)] space-y-2">{footer}</div>
      )}
    </Overlay>
  )
}

/* ---------- Active program ---------- */

// Name, who set it, week and dates, progress, description (two lines, then More) and,
// for a program the client started, stop.
function ProgramHeader({ assignment, progress, coachProgram, busy, onStop, onCopy, onEdit }) {
  const [more, setMore] = useState(false)
  const program = assignment.programs ?? {}
  const desc = program.description || ''
  const long = desc.length > 90
  const meta = [
    progress.upcoming ? `Starts ${shortDayLabel(progress.start)}` : progress.week ? `Week ${progress.week} of ${progress.weeks}` : null,
    progress.start && progress.end ? `${dayMonth(progress.start)} to ${dayMonth(progress.end)}` : null,
  ].filter(Boolean).join(' · ')
  return (
    <Card className="space-y-3">
      <div>
        <p className="text-[13px] font-bold text-muted">{coachProgram ? 'From your coach' : 'Started by you'}</p>
        <p className="font-display text-[26px] leading-tight text-ink">{program.name}</p>
        {meta && <p className="text-[13px] text-muted mt-0.5 tabular-nums">{meta}</p>}
      </div>
      {progress.total > 0 && (
        <div>
          <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
          <p className="text-[13px] text-muted mt-1.5 tabular-nums">{progress.done} of {plural(progress.total, 'session')} done</p>
        </div>
      )}
      {desc && (
        <div>
          <p className={cx('text-[15px] text-ink leading-relaxed', !more && 'line-clamp-2')}>{desc}</p>
          {long && (
            <button onClick={() => setMore((m) => !m)} className="text-[13px] font-bold text-accent mt-0.5">{more ? 'Less' : 'More'}</button>
          )}
        </div>
      )}
      <div className="pt-1 flex gap-2">
        {onEdit && <Button variant="secondary" size="sm" className="flex-1" disabled={busy} onClick={onEdit}><Pencil size={15} /> Edit</Button>}
        {onCopy && <Button variant="secondary" size="sm" className="flex-1" disabled={busy} onClick={onCopy}><Copy size={15} /> Make my own copy</Button>}
        {!coachProgram && <Button variant="secondary" size="sm" className="flex-1" disabled={busy} onClick={onStop}>Stop program</Button>}
      </div>
    </Card>
  )
}

/* The emerald block on Workouts: the program, who set it, and a bar per week (done,
   this week in tan, still to come). Tapping it opens Programs. */
function ProgramHero({ assignment, progress, coachProgram, onOpen }) {
  const weeks = progress.weeks || 0
  // Past its last day: every week reads done and the line says what happens next.
  const finished = !!progress.end && toLocalDateStr() > progress.end
  const current = finished ? weeks + 1 : progress.week || 0
  return (
    // A slim line: the full program card lives on Programs (All its days), so it isn't shown twice.
    <Card as="button" onClick={onOpen} className="w-full text-left block !py-3.5">
      <span className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-semibold text-muted">{coachProgram ? 'Your program' : 'Started by you'}</span>
          <span className="block text-[16px] font-bold text-ink truncate">{assignment.programs?.name}</span>
        </span>
        <span className="text-[13px] font-semibold text-muted tabular-nums whitespace-nowrap inline-flex items-center gap-0.5">
          {finished ? 'Done' : progress.upcoming ? `Starts ${shortDayLabel(progress.start)}` : progress.week ? `Week ${progress.week} of ${progress.weeks}` : `${progress.done} of ${progress.total}`}
          <ChevronRight size={16} className="text-faint" />
        </span>
      </span>
      {weeks > 0 && (
        <span className="mt-2.5 grid gap-1" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
          {Array.from({ length: weeks }, (_, i) => (
            <span
              key={i}
              className="h-1.5 rounded-full"
              style={{ backgroundColor: i + 1 < current ? 'var(--ink)' : i + 1 === current ? 'var(--tan)' : 'var(--surface-2)' }}
            />
          ))}
        </span>
      )}
      {finished && <span className="block text-[13px] text-muted mt-2">{`${progress.done} of ${plural(progress.total, 'session')} done. ${coachProgram ? 'Your coach is setting up what comes next.' : 'Start your next program in Programs.'}`}</span>}
    </Card>
  )
}

/* ---------- Tab ---------- */

export default function TrainTab({
  client, scheduledWorkouts, completedIds, workoutLogs, workoutExercises, showToast,
  view, setView, assignment, programWorkouts,
  savedWorkouts, onDemand, reloadScheduledWorkouts, reloadAssignment,
  onOpenWorkout, onStartWorkout, onPreviewWorkout, onBuildWorkout, dailyCheckins, exercisesFor,
}) {
  const today = toLocalDateStr()
  const earliestAdd = addDays(today, -7)
  const [weekStart, setWeekStart] = useState(() => mondayOf(today))
  const byDate = groupByDate(scheduledWorkouts)
  // Today's session still to do, shown in full at the top of Workouts.
  const todaySw = (byDate[today] ?? []).find((sw) => !isDone(sw, completedIds)) ?? null
  const todayReady = readiness(dailyCheckinFor(dailyCheckins, today))
  const weekSessions = sessionsInWeek(scheduledWorkouts, weekStart)

  const [detailSw, setDetailSw] = useState(null) // options for one scheduled session
  const [dateMode, setDateMode] = useState(null) // 'move' | 'duplicate'
  const [pickedDate, setPickedDate] = useState(today)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerMore, setPickerMore] = useState({}) // picker groups opened past their first few
  const [pickerSelected, setPickerSelected] = useState(null)
  const [addDate, setAddDate] = useState(today)

  const [previewItem, setPreviewItem] = useState(null)
  const [calItem, setCalItem] = useState(null) // add to calendar
  const [calDates, setCalDates] = useState([])
  const [openProgram, setOpenProgram] = useState(null) // an on-demand program
  const [confirmStop, setConfirmStop] = useState(false)
  const [startFor, setStartFor] = useState(null) // the program in the Start sheet
  const [startDate, setStartDate] = useState(today)
  const [trainingDays, setTrainingDays] = useState([])
  const [sheetError, setSheetError] = useState(null)
  const [busy, setBusy] = useState(false)

  const userId = client.user_id
  const coachProgram = !!assignment && assignment.assigned_by !== userId
  const ownProgram = !!assignment && assignment.assigned_by === userId
  // A client with a coach sticks to the coach's plan: no browsing or copying programs, no
  // making their own, unless the coach lets them (clients.can_browse_programs). They can
  // still add one of the coach's Workouts as an extra day.
  const limited = !!client.pt_id && !client.can_browse_programs

  // Programs the client made (from scratch or as their own copy of another).
  const [mine, setMine] = useState({ programs: [], exercises: {} })
  const [editingId, setEditingId] = useState(null) // a program of theirs open in the editor
  const [naming, setNaming] = useState(null) // name for a new program
  const reloadMine = useCallback(() => fetchMyPrograms(userId).then(setMine), [userId])
  useEffect(() => { reloadMine() }, [reloadMine])
  const exMap = useMemo(() => ({ ...mine.exercises, ...workoutExercises }), [mine.exercises, workoutExercises])
  const isMine = (programId) => mine.programs.some((p) => p.id === programId)

  /* ----- what's on offer ----- */
  const programDayIds = new Set(programWorkouts.map((pw) => pw.id))
  const programName = assignment?.programs?.name || 'your program'
  const multiWeek = builtWeeks(programWorkouts) > 1
  const progress = assignment ? programProgress({ assignment, programWorkouts, workoutLogs, today }) : null
  // A program with every week written out shows this week's workouts here (all weeks are in
  // the program page).
  // Same rule as the coach side: weeks 1 to k with no gaps repeat in turn, gaps mean "this
  // until the next one" (builtWeekFor).
  const shownWeek = multiWeek ? builtWeekFor(programWorkouts, progress?.week || 1) : null
  const myProgramItems = programWorkouts
    .filter((pw) => !shownWeek || (pw.week_number || 1) === shownWeek)
    .map((pw) => programItem(pw, exMap, { eyebrow: `${dayName(pw, multiWeek)} of ${programName}` }, progress?.week ?? null))

  // Sessions the coach put on the calendar that aren't days of the program, one each
  // (offered in the add sheet).
  const coachExtras = []
  const seen = new Set()
  for (const sw of scheduledWorkouts) {
    if (!sw.created_by || sw.created_by === userId || sw.scheduled_date < today || isDone(sw, completedIds)) continue
    if (sw.program_workout_id && programDayIds.has(sw.program_workout_id)) continue
    const k = sw.program_workout_id || `s${sw.custom_workout_id}`
    if (seen.has(k)) continue
    seen.add(k)
    if (sw.program_workout_id) coachExtras.push(programItem({ id: sw.program_workout_id, name: workoutName(sw) }, exMap, { eyebrow: 'From your coach' }))
    else if (sw._customWorkout) coachExtras.push(savedItem(sw._customWorkout, { eyebrow: 'From your coach' }))
  }
  // One of each name (the coach's library can hold copies), newest first as listed.
  const coachWorkoutItems = onDemand.workouts.filter((p) => p.fromCoach).filter((p, i, all) => all.findIndex((x) => x.name?.trim().toLowerCase() === p.name?.trim().toLowerCase()) === i).map((p) => programItem(p.days[0], exMap, { key: `cw_${p.id}`, name: p.name, eyebrow: 'From your coach', onDemand: true }))
  const onDemandItems = onDemand.workouts.filter((p) => !p.fromCoach).map((p) => programItem(p.days[0], exMap, { key: `od_${p.id}`, name: p.name, eyebrow: 'On demand', onDemand: true }))
  const savedItems = savedWorkouts.map((w) => savedItem(w))
  // Programs is always there: a client can make their own even with nothing else to show.
  const tab = view === 'programs' ? 'programs' : 'workouts'

  /* ----- the shown week ----- */
  const days = weekDays(weekStart)
  const canAdd = days[6] >= earliestAdd // keep the 7-days-back limit

  function openPicker() {
    setPickerMore({})
    setSheetError(null)
    setPickerSelected(null)
    const first = days.includes(today) ? today : days[0]
    setAddDate(first < earliestAdd ? earliestAdd : first)
    setPickerOpen(true)
  }

  // Dragged to another day in This week.
  async function moveSession(sw, date) {
    const { data, error } = await supabase.from('scheduled_workouts').update({ scheduled_date: date }).eq('id', sw.id).select('id')
    if (error || !data?.length) {
      console.error('Move workout error:', error ?? 'no row changed')
      showToast("Couldn't move that session. Try again.", { ms: 4000 })
      return
    }
    await reloadScheduledWorkouts()
    showToast(`${workoutName(sw)} moved to ${formatShortDate(date)}`)
  }

  async function handleMoveWorkout(date) {
    if (!detailSw || !date) return
    try {
      const { data, error } = await supabase.from('scheduled_workouts').update({ scheduled_date: date }).eq('id', detailSw.id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('No row changed')
      await reloadScheduledWorkouts()
      setDateMode(null)
      setDetailSw(null)
      showToast(`Moved to ${formatShortDate(date)}`)
    } catch (e) {
      console.error('Move workout error:', e)
      setSheetError("Couldn't move that session. Try again.")
    }
  }

  async function handleDuplicateWorkout(date) {
    if (!detailSw || !date || busy) return
    setBusy(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const { error } = await supabase.from('scheduled_workouts').insert({
        client_id: client.id,
        program_workout_id: detailSw.program_workout_id ?? null,
        custom_workout_id: detailSw.custom_workout_id ?? null,
        scheduled_date: date,
        created_by: user.id,
      })
      if (error) throw error
      await reloadScheduledWorkouts()
      setDateMode(null)
      setDetailSw(null)
      showToast(`Copied to ${formatShortDate(date)}`)
    } catch (e) {
      console.error('Duplicate workout error:', e)
      setSheetError("Couldn't copy that session. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function handlePickerConfirm() {
    if (!pickerSelected) return
    setBusy(true)
    setSheetError(null)
    const { error } = await scheduleOne({ client, item: pickerSelected, date: addDate })
    if (error) {
      setBusy(false)
      setSheetError("Couldn't add that session. Try again.")
      return
    }
    await reloadScheduledWorkouts()
    setBusy(false)
    setPickerOpen(false)
    setPickerSelected(null)
    showToast(`Added to ${formatShortDate(addDate)}`)
  }

  /* ----- start now / add to calendar ----- */
  const sameWorkout = (sw, item) => (item.type === 'program' ? sw.program_workout_id === item.id : sw.custom_workout_id === item.id)

  // Starts a workout today without ever doubling it up:
  //   1. it's already on today and not done: use that session
  //   2. it was missed in the last week: move that session to today and use it
  //   3. otherwise put a new one on today (created: true, so leaving untouched removes it)
  async function startNow(item) {
    setBusy(true)
    const todays = (byDate[today] ?? []).find((s) => sameWorkout(s, item) && !isDone(s, completedIds))
    const missed = todays ? null : scheduledWorkouts
      .filter((s) => sameWorkout(s, item) && !isDone(s, completedIds) && s.scheduled_date < today && s.scheduled_date >= addDays(today, -6))
      .sort((x, y) => (x.scheduled_date < y.scheduled_date ? 1 : -1))[0]
    let sw = todays
    if (!sw && missed) {
      const { data, error } = await supabase.from('scheduled_workouts').update({ scheduled_date: today }).eq('id', missed.id).select('id')
      if (error || !data?.length) console.error('Move missed workout error:', error ?? 'no row changed')
      else {
        sw = { ...missed, scheduled_date: today }
        await reloadScheduledWorkouts()
      }
    }
    if (!sw) {
      const { data, error } = await scheduleOne({ client, item, date: today })
      if (error || !data) {
        setBusy(false)
        showToast("Couldn't start that one. Try again.", { ms: 4000 })
        return
      }
      sw = item.type === 'program'
        ? { ...data, program_workouts: { id: item.id, name: item.name, day_number: item.dayNumber ?? 0 }, _isCustom: false, _customWorkout: null }
        : { ...data, program_workouts: { name: item.name, day_number: 0 }, saved_workouts: item.saved, _isCustom: true, _customWorkout: item.saved }
      sw._createdNow = true
      await reloadScheduledWorkouts()
    }
    setBusy(false)
    setPreviewItem(null)
    setOpenProgram(null)
    onStartWorkout(sw)
  }

  function openAddToCalendar(item) {
    setSheetError(null)
    setCalDates([])
    setCalItem(item)
  }

  async function handleAddToCalConfirm() {
    if (!calDates.length || !calItem) return
    setBusy(true)
    setSheetError(null)
    let added = 0
    const failed = []
    for (const date of calDates) {
      if (scheduledWorkouts.some((sw) => sameWorkout(sw, calItem) && sw.scheduled_date === date)) continue
      const { error } = await scheduleOne({ client, item: calItem, date })
      if (error) failed.push(date)
      else added++
    }
    await reloadScheduledWorkouts()
    setBusy(false)
    if (failed.length > 0) {
      // Keep the sheet open with only the days that didn't go in, so Add tries them again.
      setCalDates(failed)
      setSheetError(added > 0
        ? `Added to ${plural(added, 'day')}, but ${plural(failed.length, "day didn't", "days didn't")} go in. Try again.`
        : "Couldn't add that to your calendar. Try again.")
      return
    }
    setCalItem(null)
    setCalDates([])
    if (added > 0) showToast(`Added to ${plural(added, 'day')}`)
  }

  /* ----- programs ----- */
  function openStartSheet(program) {
    setStartDate(defaultStartDate(today))
    setTrainingDays(defaultTrainingDays(daysPerWeek(program.days)))
    setStartFor(program)
  }

  async function handleStartProgram() {
    const program = startFor
    if (!program) return
    setBusy(true)
    const current = ownProgram ? assignment : null
    const res = await startProgram({
      client, program, current, startDate, trainingDays,
    })
    await Promise.all([reloadAssignment(), reloadScheduledWorkouts()])
    setBusy(false)
    if (res.error) { showToast("Couldn't start that program. Try again.", { ms: 4000 }); return }
    setStartFor(null)
    setOpenProgram(null)
    setView('programs')
    showToast(res.count > 0 ? `Program started. ${plural(res.count, 'session')} on your calendar.` : 'Program started')
  }

  async function handleStopProgram() {
    setBusy(true)
    const { error } = await stopProgram(assignment, client)
    await Promise.all([reloadAssignment(), reloadScheduledWorkouts()])
    setBusy(false)
    setConfirmStop(false)
    if (error) { showToast("Couldn't stop that program. Try again.", { ms: 4000 }); return }
    setOpenProgram(null)
    showToast('Program stopped')
  }

  // Their own copy of any program they can see (the coach's, an on-demand one). The
  // original is never touched; the copy opens straight in the editor.
  async function copyProgram(program) {
    if (busy) return
    setBusy(true)
    const { data: newId, error } = await supabase.rpc('copy_program', { p_program: program.id })
    if (error || !newId) {
      setBusy(false)
      console.error('Copy program error:', error)
      showToast("Couldn't copy that program. Try again.", { ms: 4000 })
      return
    }
    const { error: nameErr } = await supabase.from('programs').update({ name: `${program.name} (my version)`.slice(0, 80) }).eq('id', newId)
    if (nameErr) console.error('Name copy error:', nameErr)
    await reloadMine()
    setBusy(false)
    setOpenProgram(null)
    setView('programs')
    setEditingId(newId)
    showToast('Copied. This one is yours to change.')
  }

  async function createProgram() {
    const name = naming?.trim().slice(0, 80)
    if (!name || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('programs').insert({ name, created_by: userId, kind: 'program', is_on_demand: false }).select('id').single()
    setBusy(false)
    if (error || !data) { console.error('Create program error:', error); showToast("Couldn't create it. Try again.", { ms: 4000 }); return }
    setNaming(null)
    await reloadMine()
    setEditingId(data.id)
  }

  // Picker groups for adding to a day.
  const pickerGroups = [
    ['Your program', myProgramItems],
    ['From your coach', coachExtras],
    ['Extra workouts from your coach', coachWorkoutItems],
    ...mine.programs.filter((p) => p.id !== assignment?.programs?.id).map((p) => [p.name, p.days.map((d) => programItem(d, exMap, { eyebrow: `${d.name} of ${p.name}` }))]),
    ['On demand', onDemandItems],
    ['Saved workouts', savedItems],
  ].filter(([, list]) => list.length > 0)

  /* ----- program detail ----- */
  let programPage = null
  if (openProgram) {
    const current = !!assignment && assignment.programs?.id === openProgram.id
    const program = current ? { ...assignment.programs, days: programWorkouts } : openProgram
    const made = isMine(program.id)
    let note = null
    const buttons = []
    if (current && ownProgram) {
      buttons.push(<Button key="stop" size="lg" block variant="secondary" disabled={busy} onClick={() => setConfirmStop(true)}>Stop program</Button>)
    } else if (!current && coachProgram) {
      note = "You're on your coach's program. Add any of these workouts to your calendar."
    } else if (!current) {
      if (ownProgram) note = `Starting this one stops ${assignment.programs?.name} and takes its upcoming sessions off your calendar. Sessions you've done stay in your history.`
      if (program.days?.length) buttons.push(<Button key="start" size="lg" block disabled={busy} onClick={() => openStartSheet(program)}>Start program</Button>)
    }
    if (made) buttons.unshift(<Button key="edit" size="lg" block variant="secondary" disabled={busy} onClick={() => { setOpenProgram(null); setEditingId(program.id) }}><Pencil size={18} /> Edit program</Button>)
    else if (!limited) buttons.push(<Button key="copy" size="lg" block variant="secondary" disabled={busy} onClick={() => copyProgram(program)}><Copy size={18} /> Make my own copy</Button>)
    const footer = buttons.length ? <>{buttons}</> : null
    programPage = (
      <ProgramDetail
        eyebrow={made ? 'Made by you' : current ? (coachProgram ? 'From your coach' : 'Your program') : 'On demand program'}
        program={program}
        days={program.days ?? []}
        exMap={exMap}
        note={note}
        footer={footer}
        progress={current ? progress : null}
        busy={busy}
        onBack={() => setOpenProgram(null)}
        onOpenItem={setPreviewItem}
        onStartItem={startNow}
        onAddItem={openAddToCalendar}
      />
    )
  }

  return (
    <div className="px-4 md:px-8 pt-[max(env(safe-area-inset-top),24px)] md:pt-10 space-y-4">
      <div className="px-1">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[40px] md:text-[48px] leading-none text-ink">Training</h1>
          <Segmented
            className="shrink-0"
            options={[{ value: 'workouts', label: 'Workouts' }, { value: 'programs', label: 'Programs' }]}
            value={tab}
            onChange={setView}
          />
        </div>
        {assignment && progress?.week && !progress.upcoming && (
          <p className="text-[14px] text-muted mt-1.5">Week {progress.week} of {progress.weeks} · {assignment.programs?.name}</p>
        )}
      </div>

      {tab === 'workouts' && (
        <div className="flex flex-col gap-7 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          <div className="flex flex-col gap-4 lg:col-span-8">
          {todaySw && (
            <TodaySession
              sw={todaySw}
              exercises={exercisesFor ? exercisesFor(todaySw) : sessionExercises(todaySw, exMap)}
              clientId={client.id}
              ready={todayReady}
              onStart={() => onStartWorkout(todaySw)}
              onOpen={() => onOpenWorkout(todaySw)}
            />
          )}
          {/* A week at a time: back into what was done, forward into what's planned */}
          <div className="space-y-4">
            {assignment && progress && (
              <div className="lg:hidden"><ProgramHero assignment={assignment} progress={progress} coachProgram={coachProgram} onOpen={() => setView('programs')} /></div>
            )}
            <StepNav
              label={weekLabel(weekStart, today)}
              onPrev={() => setWeekStart(addDays(weekStart, -7))}
              onNext={() => setWeekStart(addDays(weekStart, 7))}
              prevDisabled={addDays(weekStart, -7) < mondayOf(addDays(today, -SCHEDULE_WINDOW.back))}
              nextDisabled={addDays(weekStart, 7) > addDays(today, SCHEDULE_WINDOW.ahead)}
              prevLabel="Previous week"
              nextLabel="Next week"
            />
            {/* Monday to Sunday, every day shown; drag a session to the day it's done on. */}
            <WeekPlan
              days={days}
              today={today}
              earliest={earliestAdd}
              sessionsFor={(ds) => weekSessions.filter((sw) => sw.scheduled_date === ds)}
              isDone={(sw) => isDone(sw, completedIds)}
              nameOf={workoutName}
              lineOf={(sw) => (sessionStatusLine(sw, { completedIds, workoutLogs, exMap, today }) || '').replace(/^Completed( · )?/, '')}
              onOpen={onOpenWorkout}
              onOptions={setDetailSw}
              onAdd={(ds) => { setSheetError(null); setPickerSelected(null); setAddDate(ds); setPickerOpen(true) }}
              onMove={moveSession}
            />
            {canAdd && (
              <Button variant="secondary" block onClick={openPicker}><Plus size={18} /> Add a session</Button>
            )}
          </div>
          </div>

          <div className="flex flex-col gap-7 lg:col-span-4">
          {assignment && progress && (
            <div className="max-lg:hidden"><ProgramHero assignment={assignment} progress={progress} coachProgram={coachProgram} onOpen={() => setView('programs')} /></div>
          )}

          {/* One way in: Add a session holds your coach's extra workouts, on demand, saved and
              AI. Only a week you can't add to any more lists them here to start straight away. */}
          {!canAdd && coachWorkoutItems.length > 0 && (
            <section>
              <SectionLabel>Extra workouts from your coach</SectionLabel>
              <ItemList items={coachWorkoutItems} onOpen={setPreviewItem} />
            </section>
          )}
          {!canAdd && onDemandItems.length > 0 && (
            <section>
              <SectionLabel>On demand</SectionLabel>
              <ItemList items={onDemandItems} onOpen={setPreviewItem} />
            </section>
          )}
          {!canAdd && savedItems.length > 0 && (
            <section>
              <SectionLabel>Saved</SectionLabel>
              <ItemList items={savedItems} onOpen={setPreviewItem} />
            </section>
          )}
          </div>
        </div>
      )}

      {tab === 'programs' && (
        <div className="space-y-7 max-w-[640px]">
          {limited && !assignment && mine.programs.length === 0 && (
            <Card><p className="text-[15px] text-muted">Your coach sets your program. It shows here as soon as it's ready.</p></Card>
          )}
          {assignment && (
            <section className="space-y-3">
              <ProgramHeader
                assignment={assignment}
                progress={progress}
                coachProgram={coachProgram}
                busy={busy}
                onStop={() => setConfirmStop(true)}
                onEdit={isMine(assignment.programs?.id) ? () => setEditingId(assignment.programs.id) : null}
                onCopy={isMine(assignment.programs?.id) || limited ? null : () => copyProgram(assignment.programs)}
              />
              {myProgramItems.length > 0 && <ItemList items={myProgramItems} onOpen={setPreviewItem} short />}
            </section>
          )}
          {(!limited || mine.programs.length > 0) && <section>
            <SectionLabel>My programs</SectionLabel>
            <div className="space-y-3">
              {mine.programs.map((p) => {
                const current = assignment?.programs?.id === p.id
                const workouts = p.days.length
                return (
                  <Card key={p.id} as="button" onClick={() => setOpenProgram(p)} className="block">
                    <div className="flex items-start gap-3">
                      <p className="flex-1 min-w-0 font-display text-[22px] leading-tight text-ink">{p.name}</p>
                      <ChevronRight size={18} className="text-faint shrink-0 mt-1" />
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {current && <Chip tone="solid">You're on this</Chip>}
                      {workouts > 0 ? <Chip>{plural(daysPerWeek(p.days), 'day')} a week</Chip> : <Chip>No days yet</Chip>}
                      {builtWeeks(p.days) > 1 && <Chip>{plural(builtWeeks(p.days), 'week')}</Chip>}
                    </div>
                  </Card>
                )
              })}
              {!limited && <Button variant="secondary" block onClick={() => setNaming('')}><Plus size={18} /> Create a program</Button>}
              {!limited && mine.programs.length === 0 && (
                <p className="text-[13px] text-muted px-1">Build your own from the exercise library, or open any program and tap Make my own copy.</p>
              )}
            </div>
          </section>}

          {onDemand.programs.length > 0 && (
            <section>
              <SectionLabel>On demand programs</SectionLabel>
              <div className="space-y-3">
                {onDemand.programs.map((p) => {
                  const weeks = planWeeks(p, p.days)
                  const current = assignment?.programs?.id === p.id
                  const mins = p.days.map((d) => estMinutes(exMap[d.id])).filter(Boolean)
                  const avg = mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : 0
                  return (
                    <Card key={p.id} as="button" onClick={() => setOpenProgram(p)} className="block">
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="font-display text-[22px] leading-tight text-ink">{p.name}</p>
                          {p.description && <p className="text-[13px] text-muted mt-1 line-clamp-2">{p.description}</p>}
                        </div>
                        <ChevronRight size={18} className="text-faint shrink-0 mt-1" />
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {current && <Chip tone="solid">You're on this</Chip>}
                        {weeks && <Chip>{plural(weeks, 'week')}</Chip>}
                        <Chip>{plural(daysPerWeek(p.days), 'day')} a week</Chip>
                        {avg > 0 && <Chip>about {avg} min</Chip>}
                      </div>
                    </Card>
                  )
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {programPage}

      {/* A workout: look at it, start it now or add it to the calendar */}
      {previewItem && (
        <WorkoutPreview
          eyebrow={previewItem.eyebrow}
          title={previewItem.name}
          exercises={previewItem.exercises ?? []}
          customContent={previewItem.type === 'saved' ? previewItem.content : null}
          onBack={() => setPreviewItem(null)}
          footer={
            <div className="space-y-2">
              <Button size="lg" block disabled={busy} onClick={() => startNow(previewItem)}><Dumbbell size={19} /> {busy ? 'Starting...' : 'Start now'}</Button>
              <Button variant="secondary" size="lg" block onClick={() => openAddToCalendar(previewItem)}><CalendarPlus size={19} /> Add to calendar</Button>
            </div>
          }
        />
      )}

      {/* Options for a scheduled session */}
      <Sheet open={!!detailSw && !dateMode} onClose={() => setDetailSw(null)} title={detailSw ? workoutName(detailSw) : ''}>
        {detailSw && (
          <div className="space-y-2.5">
            <p className="text-[13px] text-muted -mt-1 mb-3">{formatShortDate(detailSw.scheduled_date)}</p>
            <Button size="lg" block onClick={() => { onPreviewWorkout(detailSw); setDetailSw(null) }}>Open workout</Button>
            {/* A done session stays on the day it was done. A session from the coach's program
                can be moved but not copied, so the plan isn't doubled. */}
            {!isDone(detailSw, completedIds) && (
              <Button variant="secondary" size="lg" block onClick={() => { setSheetError(null); setPickedDate(today); setDateMode('move') }}>Move to another day</Button>
            )}
            {!isDone(detailSw, completedIds) && !(detailSw.program_workout_id && programDayIds.has(detailSw.program_workout_id) && coachProgram) && (
              <Button variant="secondary" size="lg" block onClick={() => { setSheetError(null); setPickedDate(today); setDateMode('duplicate') }}>Copy to another day</Button>
            )}
          </div>
        )}
      </Sheet>

      {/* Pick a day for move / copy */}
      <Sheet
        open={!!dateMode}
        onClose={() => { setDateMode(null); setDetailSw(null) }}
        title={dateMode === 'move' ? 'Move to another day' : 'Copy to another day'}
        footer={<Button size="lg" block disabled={busy} onClick={() => (dateMode === 'move' ? handleMoveWorkout(pickedDate) : handleDuplicateWorkout(pickedDate))}>{dateMode === 'move' ? 'Move' : 'Copy'} to {formatShortDate(pickedDate)}</Button>}
      >
        <DayGrid days={28} selected={[pickedDate]} onToggle={setPickedDate} busy={new Set(Object.keys(byDate))} />
        {sheetError && <p role="alert" className="text-[13px] font-semibold text-bad mt-3">{sheetError}</p>}
      </Sheet>

      {/* Add a workout to a day of the shown week */}
      <Sheet
        open={pickerOpen}
        onClose={() => { setPickerOpen(false); setPickerSelected(null) }}
        title={`Add to ${formatShortDate(addDate)}`}
        footer={pickerGroups.length > 0 && <Button size="lg" block disabled={!pickerSelected || busy} onClick={handlePickerConfirm}>{busy ? 'Adding...' : pickerSelected ? `Add ${pickerSelected.name}` : 'Pick a workout'}</Button>}
      >
        {pickerGroups.length === 0 ? (
          <div className="py-4 space-y-3">
            <p className="text-muted">Nothing to add yet. Your coach can set you a program, or you can build a workout now.</p>
            <Button variant="soft" block onClick={() => { setPickerOpen(false); onBuildWorkout() }}><Sparkles size={16} /> Build with AI</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-7 gap-1" role="group" aria-label="Day">
              {days.map((d, i) => {
                const on = d === addDate
                return (
                  <button
                    key={d}
                    disabled={d < earliestAdd}
                    onClick={() => setAddDate(d)}
                    aria-pressed={on}
                    aria-label={formatShortDate(d)}
                    className={cx(
                      'h-14 rounded-[14px] flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-30',
                      on ? 'bg-accent text-on-accent' : d === today ? 'ring-2 ring-inset ring-accent text-ink' : 'text-ink hover:bg-surface-2',
                    )}
                  >
                    <span className={cx('text-[11px] font-bold', on ? '' : 'text-faint')}>{DAY_LETTERS[i]}</span>
                    <span className="text-sm font-bold tabular-nums">{parseDay(d).getDate()}</span>
                  </button>
                )
              })}
            </div>
            {pickerGroups.map(([label, list]) => {
              // Long lists (the coach's whole workout library) start short.
              const long = list.length > 5 && !pickerMore[label]
              const shownItems = long ? list.slice(0, 4) : list
              return (
              <div key={label}>
                <p className="text-[13px] font-semibold text-muted mb-2">{label}</p>
                <div className="rounded-[16px] border border-line divide-y divide-line overflow-hidden">
                  {shownItems.map((it) => {
                    const on = pickerSelected?.key === it.key
                    return (
                      <button key={it.key} onClick={() => setPickerSelected(it)} className={cx('w-full text-left flex items-center gap-3 px-4 py-3 min-h-[56px]', on ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-bold text-ink truncate">{it.name}</p>
                          <p className="text-[13px] text-muted">{[it.dayNumber && !it.onDemand ? `Day ${it.dayNumber}` : null, itemMeta(it) || null].filter(Boolean).join(' · ') || it.eyebrow}</p>
                        </div>
                        {on && <Check size={20} strokeWidth={3} className="text-accent shrink-0" />}
                      </button>
                    )
                  })}
                </div>
                {long && (
                  <button onClick={() => setPickerMore((m) => ({ ...m, [label]: true }))} className="mt-2 text-[13px] font-bold text-accent">
                    Show {list.length - 4} more
                  </button>
                )}
              </div>
              )
            })}
            {sheetError && <p role="alert" className="text-[13px] font-semibold text-bad">{sheetError}</p>}
            <Button variant="soft" block onClick={() => { setPickerOpen(false); onBuildWorkout() }}><Sparkles size={16} /> Or build one with AI</Button>
          </div>
        )}
      </Sheet>

      {/* Add a workout to one or more days */}
      <Sheet
        open={!!calItem}
        onClose={() => { setCalItem(null); setCalDates([]) }}
        title="Add to calendar"
        footer={<Button size="lg" block disabled={calDates.length === 0 || busy} onClick={handleAddToCalConfirm}>{busy ? 'Adding...' : calDates.length === 0 ? 'Pick one or more days' : `Add to ${plural(calDates.length, 'day')}`}</Button>}
      >
        <p className="text-[13px] text-muted -mt-1 mb-3">{calItem?.name}. Dots show days it's already on.</p>
        <DayGrid
          days={42}
          selected={calDates}
          onToggle={(d) => setCalDates((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]))}
          busy={new Set(calItem ? scheduledWorkouts.filter((sw) => sameWorkout(sw, calItem)).map((sw) => sw.scheduled_date) : [])}
        />
        {sheetError && <p role="alert" className="text-[13px] font-semibold text-bad mt-3">{sheetError}</p>}
      </Sheet>

      {/* Start an on-demand program: when, and which days */}
      <Sheet
        open={!!startFor}
        onClose={() => setStartFor(null)}
        title={startFor ? `Start ${startFor.name}` : ''}
        footer={
          <Button
            size="lg"
            block
            disabled={busy || !startFor || !planReady({ dayCount: daysPerWeek(startFor.days), startDate, trainingDays, minDate: clientEarliestStart(today) })}
            onClick={handleStartProgram}
          >
            {busy ? 'Starting...' : 'Start program'}
          </Button>
        }
      >
        {startFor && (
          <>
            <p className="text-[13px] text-muted -mt-1 mb-4">Every week of the program goes on your calendar. You can move any session later.</p>
            <StartPlanFields
              dayCount={daysPerWeek(startFor.days)}
              weeks={planWeeks(startFor)}
              startDate={startDate}
              onStartDate={setStartDate}
              trainingDays={trainingDays}
              onTrainingDays={setTrainingDays}
              today={today}
              minDate={clientEarliestStart(today)}
            />
          </>
        )}
      </Sheet>

      {editingId && (
        <MyProgramEditor
          programId={editingId}
          showToast={showToast}
          onClose={() => setEditingId(null)}
          onChanged={() => { reloadMine(); if (assignment?.programs?.id === editingId) reloadAssignment() }}
        />
      )}

      {/* Name a new program */}
      <Sheet
        open={naming !== null}
        onClose={() => setNaming(null)}
        title="Create a program"
        footer={<Button size="lg" block disabled={busy || !naming?.trim()} onClick={createProgram}>{busy ? 'Creating...' : 'Create and add days'}</Button>}
      >
        <Field
          label="Program name"
          placeholder="For example Summer strength"
          value={naming ?? ''}
          maxLength={80}
          autoFocus
          onChange={(e) => setNaming(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') createProgram() }}
        />
      </Sheet>

      {/* Stop a program the client started */}
      <Sheet
        open={confirmStop}
        onClose={() => setConfirmStop(false)}
        title="Stop this program?"
        footer={
          <div className="flex gap-2.5">
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setConfirmStop(false)}>Keep going</Button>
            <Button variant="danger" size="lg" className="flex-1" disabled={busy} onClick={handleStopProgram}>{busy ? 'Stopping...' : 'Stop program'}</Button>
          </div>
        }
      >
        <p className="text-[15px] text-muted">Its upcoming sessions come off your calendar. Sessions you've done stay in your history. You can start this or another program any time.</p>
      </Sheet>
    </div>
  )
}

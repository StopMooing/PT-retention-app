import { useState, useEffect, useCallback } from 'react'
import { Plus, ChevronRight, Trash2, ClipboardList, Dumbbell, Check, UserPlus, PlayCircle, Pencil, Copy, Sparkles, Link2, TrendingUp, CalendarDays, Users } from 'lucide-react'
import { supabase } from './supabase'
import { fetchAllPages } from './lib/exerciseLibrary'
import { PageTitle, Card, Button, Chip, Sheet, EmptyState, Field, Segmented, SectionLabel } from './ui'
import { Loading, Toast, BackLink, Select, TextArea, Toggle } from './tools/kit'
import { useToast } from './tools/useToast'
import { toLocalDateStr } from './tools/dates'
import { addDays as addDaysStr } from './client/dates'
import StartPlanFields from './lib/StartPlanFields'
import { programPlan, planWeeks, planEndDate, daysPerWeek, builtWeeks, builtWeekFor, defaultStartDate, defaultTrainingDays, planReady, PAST_START_NOTE } from './lib/schedule.js'
import { prescriptionText, supersets, exerciseLabels } from './lib/setTargets.js'
import { estMinutes } from './client/metrics'
import WorkoutEditor from './coach/WorkoutEditor'
import ProgressSheet from './coach/profile/ProgressSheet'
import { assignBlock } from './lib/planWrites'
import { fetchWorkoutLibrary, addWorkoutToProgram } from './lib/programCopy'
import CopyDaysSheet from './coach/CopyDaysSheet'

// What the "New program" sheet can build. On-demand ones only show once the database
// has the on-demand columns (see onDemandOK below).
const NEW_TYPES = [
  { value: 'coaching', label: 'Coaching program', hint: 'Built for you to assign to clients. Each client gets their own copy.' },
  { value: 'coach_workout', label: 'Workout', hint: 'A single session for your Workouts. Add it to any client program, and your clients can add it as an extra day.' },
  { value: 'program', label: 'On-demand program', hint: 'A multi-day plan anyone on the app can start.', publish: true },
  { value: 'workout', label: 'On-demand workout', hint: 'A single session anyone on the app can start.', publish: true },
]
const EMPTY_NEW_PROGRAM = { name: '', description: '', type: 'coaching' }

// Each program exercise with its name and its set rows.
const DAY_EXERCISES = '*, exercises(id, name, muscle_group, equipment, category), workout_exercise_sets(set_number, set_type, reps, weight_kg, rpe, rest_seconds), workout_exercise_week_sets(week_number, set_number, set_type, reps, weight_kg, rpe, rest_seconds)'

// Program days in order: week 1 day 1, week 1 day 2, ... then week 2.
const byWeekDay = (a, b) => (a.week_number || 1) - (b.week_number || 1) || a.day_number - b.day_number

// What "Add week" can add to the working sets of the copied week (warm-ups stay the same).
const PROGRESSIONS = [
  { value: 'same', label: 'Same as last week', hint: 'An exact copy to change by hand.', kg: 0, reps: 0 },
  { value: 'kg', label: '+2.5 kg on every working set', hint: 'Sets with a kg target go up 2.5 kg.', kg: 2.5, reps: 0 },
  { value: 'reps', label: '+1 rep on every working set', hint: '8 becomes 9, 8-12 becomes 9-13.', kg: 0, reps: 1 },
]

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function formatDate(dateStr) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
}

// ─── Main component ───────────────────────────────────────────────────────────

// openProgramId: opened from a client's Training tab, straight into one of their blocks
// (no program list, no Assign); onExit goes back there, exitLabel names it.
// onScheduleDay (inside a client's profile): a Schedule button on each day, so the coach can
// put that session on the client's calendar while building.
export default function ProgramBuilder({ user, openProgramId = null, onExit = null, exitLabel = 'Programs', onScheduleDay = null }) {
  const embedded = !!openProgramId
  // Programs
  const [programs, setPrograms] = useState([])
  // The UNFNSHD library: every on-demand program and workout, whoever made it. Every coach
  // can view, assign and copy them; only the person who made one can edit it.
  const [library, setLibrary] = useState([])
  // How many of this coach's clients are on each program right now: { programId: n }
  const [inUse, setInUse] = useState({})
  const [copying, setCopying] = useState(false)
  const [loadingPrograms, setLoadingPrograms] = useState(true)
  const [selectedProgram, setSelectedProgram] = useState(null)
  const [newProgram, setNewProgram] = useState(EMPTY_NEW_PROGRAM)
  const [savingProgram, setSavingProgram] = useState(false)

  // On-demand library. onDemandOK stays false until the database has programs.is_on_demand
  // (migration pending_on_demand_library). Until then every on-demand control is hidden and
  // is_on_demand / kind are never sent.
  const [onDemandOK, setOnDemandOK] = useState(false)
  const [listView, setListView] = useState('coaching') // 'coaching' (your programs) | 'workouts' | 'library'
  const [workoutLib, setWorkoutLib] = useState(null) // the coach's Workouts, for "Add from workouts"
  const [addingWorkout, setAddingWorkout] = useState(false)
  const [savingOnDemand, setSavingOnDemand] = useState(false)

  // Workout days and their exercises (exercisesByDay: day id -> ordered rows)
  const [workoutDays, setWorkoutDays] = useState([])
  const [exercisesByDay, setExercisesByDay] = useState({})
  const [loadingDays, setLoadingDays] = useState(false)
  const [newDay, setNewDay] = useState({ name: '', day_number: '' })
  const [savingDay, setSavingDay] = useState(false)

  // The exercise library (for the workout editor's picker)
  const [allExercises, setAllExercises] = useState([])

  // Which day is open in the workout editor (its id), which week the program page shows,
  // and the "Add week" sheet's progression choice.
  const [editingDayId, setEditingDayId] = useState(null)
  const [week, setWeek] = useState(1)
  const [progression, setProgression] = useState('same')
  const [addingWeek, setAddingWeek] = useState(false)

  // Assign to a client
  const [clients, setClients] = useState([])
  const [assignClientId, setAssignClientId] = useState('')
  // The chosen client's current program ({ name }), so the sheet can say it gets replaced
  const [assignCurrent, setAssignCurrent] = useState(null)
  // Local date, not UTC: toISOString() gives yesterday's date before 9:30am in Adelaide
  const [assignStartDate, setAssignStartDate] = useState(() => defaultStartDate(toLocalDateStr()))
  const [assignWeeks, setAssignWeeks] = useState(null) // null: the program's own length
  const [assignDays, setAssignDays] = useState([])
  const [assignLoading, setAssignLoading] = useState(false)
  const [assignError, setAssignError] = useState('')

  // Editing the open program (name, description) or one of its days (number, name)
  const [editProgram, setEditProgram] = useState({ name: '', description: '' })
  const [editDay, setEditDay] = useState(null)
  const [savingEdits, setSavingEdits] = useState(false)

  // Which sheet is open: 'program' | 'day' | 'week' | 'assign' | 'editProgram' | 'editDay' | null
  const [sheet, setSheet] = useState(null)
  const [weeksFor, setWeeksFor] = useState(null) // a day whose Week by week sheet is open
  const [toast, showToast] = useToast()

  // ── Fetch programs ──
  const fetchPrograms = useCallback(async () => {
    setLoadingPrograms(true)
    const { data, error } = await supabase
      .from('programs')
      .select('*, program_workouts(id, week_number)')
      .eq('created_by', user.id)
      .is('client_id', null)
      .order('created_at', { ascending: false })
    if (!error && data) setPrograms(data)
    const { data: lib } = await supabase
      .from('programs')
      .select('*, program_workouts(id, week_number)')
      .eq('is_on_demand', true)
      .order('name')
    setLibrary(lib ?? [])
    setLoadingPrograms(false)
  }, [user.id])

  // ── Fetch all exercises for the search ──
  const fetchAllExercises = useCallback(async () => {
    const { data } = await fetchAllPages((from, to) => supabase
      .from('exercises')
      .select('id, name, muscle_group, equipment, category, is_global, exercise_aliases(alias)')
      .or(`is_global.eq.true,created_by.eq.${user.id}`)
      .order('name')
      .order('id')
      .range(from, to))
    if (data) setAllExercises(data)
  }, [user.id])

  useEffect(() => {
    let cancelled = false
    supabase.from('programs').select('is_on_demand').limit(1).then(({ error }) => {
      if (cancelled) return
      if (error) console.warn('On-demand library hidden: programs.is_on_demand is not available yet.', error.message)
      else setOnDemandOK(true)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    fetchPrograms()
    fetchAllExercises()
    supabase.from('clients').select('id, full_name').eq('pt_id', user.id).is('archived_at', null).order('full_name')
      .then(async ({ data }) => {
        if (!data) return
        setClients(data)
        if (!data.length) return
        // Each client's block is their own copy, so a program counts the active blocks copied
        // from it (programs.copied_from), plus any client on the program itself.
        const { data: active } = await supabase.from('program_assignments').select('program_id, programs(copied_from)').eq('is_active', true).in('client_id', data.map((c) => c.id))
        const counts = {}
        for (const a of active ?? []) {
          const id = a.programs?.copied_from ?? a.program_id
          counts[id] = (counts[id] || 0) + 1
        }
        setInUse(counts)
      })
  }, [fetchPrograms, fetchAllExercises, user.id])

  useEffect(() => {
    if (!openProgramId) return
    let live = true
    supabase.from('programs').select('*, program_workouts(id, week_number)').eq('id', openProgramId).single()
      .then(({ data }) => { if (live && data) openProgram(data) })
    return () => { live = false }
    // openProgram only sets state and loads the days
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openProgramId])

  async function openWorkoutPicker() {
    setSheet('pickWorkout')
    if (!workoutLib) setWorkoutLib(await fetchWorkoutLibrary(user.id))
  }

  // A workout from the coach's Workouts copied in as the next day of the week on show.
  async function handleAddWorkout(workout) {
    if (addingWorkout || !workout.dayId) return
    const shown = Math.min(week, builtWeeks(workoutDays))
    const next = workoutDays.filter(d => (d.week_number || 1) === shown).reduce((max, d) => Math.max(max, d.day_number || 0), 0) + 1
    setAddingWorkout(true)
    const { error } = await addWorkoutToProgram({ programId: selectedProgram.id, week: shown, dayNumber: next, workout })
    if (!error) await fetchWorkoutDays(selectedProgram.id)
    setAddingWorkout(false)
    if (error) { showToast('Could not add that workout. Try again.', 'bad'); return }
    setSheet(null)
    showToast(`${workout.name} added as day ${next}`)
  }

  // A client's program kept for reuse: a copy, as it is now, in the coach's own Programs.
  async function handleSaveToPrograms() {
    if (copying) return
    setCopying(true)
    const { data: id, error } = await supabase.rpc('copy_program', { p_program: selectedProgram.id })
    setCopying(false)
    if (error || !id) { console.error('copy_program', error); showToast('Could not save a copy. Try again.', 'bad'); return }
    showToast('Saved to your Programs, ready to give anyone. Later changes here stay with this client.')
  }

  function openAssign() {
    setAssignError('')
    setAssignClientId('')
    setAssignCurrent(null)
    setAssignStartDate(defaultStartDate(toLocalDateStr()))
    setAssignWeeks(null)
    setAssignDays(defaultTrainingDays(daysPerWeek(workoutDays)))
    setSheet('assign')
  }

  async function pickAssignClient(id) {
    setAssignClientId(id)
    setAssignCurrent(null)
    if (!id) return
    const { data } = await supabase.from('program_assignments').select('end_date, programs(name)').eq('client_id', id).eq('is_active', true).limit(1)
    const cur = data?.[0]
    const today = toLocalDateStr()
    // A current block that runs on: start after it by default (it takes over on the day).
    const after = cur?.end_date && cur.end_date >= today ? addDaysStr(cur.end_date, 1) : null
    setAssignCurrent(cur?.programs ? { name: cur.programs.name, after } : null)
    if (after) setAssignStartDate(after)
  }

  // Gives the client their own copy from the start date in one database step
  // (assign_block): lined up when the start is after today (it takes over on the day),
  // otherwise it replaces their current block now. Every week goes on their calendar.
  async function handleAssignProgram() {
    if (!assignClientId) return
    setAssignLoading(true)
    setAssignError('')
    const blockWeeks = assignWeeks || planWeeks(selectedProgram, workoutDays)
    const days = [...workoutDays].sort(byWeekDay)
    const plan = programPlan({ days, weeks: blockWeeks, startDate: assignStartDate, trainingDays: assignDays })
    const { data, error } = await assignBlock({
      clientId: assignClientId, sourceId: selectedProgram.id, startDate: assignStartDate,
      endDate: planEndDate(assignStartDate, blockWeeks), plan, days,
    })
    setAssignLoading(false)
    if (error || !data) { setAssignError('Something went wrong. Nothing was changed. Please try again.'); return }
    const name = clients.find(c => c.id === assignClientId)?.full_name ?? 'client'
    setSheet(null)
    setAssignClientId('')
    showToast(data.queued
      ? `Lined up for ${name.split(' ')[0]}, starting ${formatDate(assignStartDate)}`
      : `Assigned to ${name.split(' ')[0]}, starting ${formatDate(assignStartDate)}`)
  }

  async function fetchDayExercises(workoutId) {
    const { data, error } = await supabase
      .from('workout_exercises')
      .select(DAY_EXERCISES)
      .eq('program_workout_id', workoutId)
      .order('order_index')
      .order('created_at')
    if (!error && data) setExercisesByDay(prev => ({ ...prev, [workoutId]: data }))
  }

  async function fetchWorkoutDays(programId) {
    setLoadingDays(true)
    const { data, error } = await supabase
      .from('program_workouts')
      .select('*')
      .eq('program_id', programId)
      .order('week_number')
      .order('day_number')
    if (!error && data) {
      setWorkoutDays(data)
      // Each day's exercises, in order and with names, using the same per-day query as before.
      await Promise.all(data.map(d => fetchDayExercises(d.id)))
    }
    setLoadingDays(false)
  }

  function openProgram(program, openWeek = 1) {
    setSelectedProgram(program)
    setWorkoutDays([])
    setExercisesByDay({})
    setEditingDayId(null)
    setWeek(openWeek)
    fetchWorkoutDays(program.id)
  }

  function closeProgram() {
    if (onExit) { onExit(); return }
    // Land on the list the program now belongs to, so a just-toggled one is easy to find.
    setListView(isOnDemand(selectedProgram) || selectedProgram?.created_by !== user.id ? 'library' : isSingleWorkout(selectedProgram) ? 'workouts' : 'coaching')
    setSelectedProgram(null)
    setEditingDayId(null)
  }

  /* ── Rename and delete. The database refuses to delete anything a client has used
     (its calendar or history depends on it), so those come back as "in_use". ── */
  const IN_USE_PROGRAM = "Clients have used this, so it stays to keep their history. You can still rename it."
  const IN_USE_DAY = "This day is on a client's calendar or in their history, so it stays. You can still rename it."

  function openEditProgram() {
    setEditProgram({ name: selectedProgram.name ?? '', description: selectedProgram.description ?? '' })
    setSheet('editProgram')
  }

  async function handleUpdateProgram(e) {
    e.preventDefault()
    if (!editProgram.name.trim() || savingEdits) return
    setSavingEdits(true)
    const fields = { name: editProgram.name.trim(), description: editProgram.description.trim() || null }
    const { data, error } = await supabase.from('programs').update(fields).eq('id', selectedProgram.id).select('id')
    setSavingEdits(false)
    if (error || !data?.length) { showToast('Could not save that. Try again.', 'bad'); return }
    setSelectedProgram(p => ({ ...p, ...fields }))
    setPrograms(prev => prev.map(p => (p.id === selectedProgram.id ? { ...p, ...fields } : p)))
    setSheet(null)
    showToast('Saved')
  }

  async function handleDeleteProgram() {
    if (savingEdits) return
    if (!window.confirm(`Delete ${selectedProgram.name}? This can't be undone.`)) return
    setSavingEdits(true)
    const { data, error } = await supabase.from('programs').delete().eq('id', selectedProgram.id).select('id')
    setSavingEdits(false)
    if (error?.message?.includes('in_use')) { showToast(IN_USE_PROGRAM, 'bad'); return }
    if (error || !data?.length) { showToast('Could not delete that. Try again.', 'bad'); return }
    const gone = selectedProgram.id
    setSheet(null)
    closeProgram()
    setPrograms(prev => prev.filter(p => p.id !== gone))
    showToast('Deleted')
  }

  function openEditDay(day) {
    setEditDay({ id: day.id, name: day.name ?? '', day_number: String(day.day_number ?? '') })
    setSheet('editDay')
  }

  async function handleUpdateDay(e) {
    e.preventDefault()
    if (!editDay?.name.trim() || !editDay.day_number || savingEdits) return
    setSavingEdits(true)
    const fields = { name: editDay.name.trim(), day_number: parseInt(editDay.day_number, 10) }
    const { data, error } = await supabase.from('program_workouts').update(fields).eq('id', editDay.id).select('id')
    setSavingEdits(false)
    if (error || !data?.length) { showToast('Could not save that. Try again.', 'bad'); return }
    setWorkoutDays(prev => prev.map(d => (d.id === editDay.id ? { ...d, ...fields } : d)).sort(byWeekDay))
    setSheet(null)
    showToast('Saved')
  }

  // A day on clients' calendars: its sessions that aren't done come off (after a yes).
  // Returns null when the coach says no, else { removed, hasHistory }.
  async function clearDaySessions(day) {
    const { data: sessions } = await supabase.from('scheduled_workouts').select('id').eq('program_workout_id', day.id)
    const ids = (sessions ?? []).map((x) => x.id)
    const { data: logs } = await supabase.from('workout_logs').select('id, scheduled_workout_id, completed').eq('program_workout_id', day.id)
    const doneIds = new Set((logs ?? []).filter((l) => l.completed).map((l) => l.scheduled_workout_id))
    const hasHistory = (logs ?? []).length > 0
    const open = ids.filter((id) => !doneIds.has(id))
    if (!open.length) return { removed: 0, hasHistory: true }
    const what = hasHistory ? 'It has finished sessions, so the day stays for the history.' : 'Then the day is deleted.'
    if (!window.confirm(`${editDay.name} has ${open.length} ${open.length === 1 ? 'session' : 'sessions'} on clients' calendars that ${open.length === 1 ? "isn't" : "aren't"} done. Take ${open.length === 1 ? 'it' : 'them'} off? ${what}`)) return null
    const { error } = await supabase.from('scheduled_workouts').delete().in('id', open)
    if (error) { showToast("Couldn't take those sessions off. Try again.", 'bad'); return null }
    return { removed: open.length, hasHistory }
  }

  async function handleDeleteDay() {
    if (!editDay || savingEdits) return
    if (!window.confirm(`Delete ${editDay.name} and its exercises? This can't be undone.`)) return
    setSavingEdits(true)
    let { data, error } = await supabase.from('program_workouts').delete().eq('id', editDay.id).select('id')
    if (error?.message?.includes('in_use')) {
      // On a calendar: offer to take its sessions that aren't done off first. A day with
      // finished sessions stays for the history; its upcoming sessions can still come off.
      const res = await clearDaySessions(editDay)
      if (!res) { setSavingEdits(false); return }
      if (res.hasHistory) {
        setSavingEdits(false)
        setSheet(null)
        showToast(res.removed ? `${res.removed} upcoming ${res.removed === 1 ? 'session' : 'sessions'} taken off. The day stays for the history.` : IN_USE_DAY)
        return
      }
      ;({ data, error } = await supabase.from('program_workouts').delete().eq('id', editDay.id).select('id'))
    }
    setSavingEdits(false)
    if (error?.message?.includes('in_use')) { showToast(IN_USE_DAY, 'bad'); return }
    if (error || !data?.length) { showToast('Could not delete that. Try again.', 'bad'); return }
    const gone = editDay.id
    setWorkoutDays(prev => prev.filter(d => d.id !== gone))
    setExercisesByDay(prev => { const next = { ...prev }; delete next[gone]; return next })
    setPrograms(prev => prev.map(p => (p.id === selectedProgram.id ? { ...p, program_workouts: (p.program_workouts ?? []).filter(w => w.id !== gone) } : p)))
    setSheet(null)
    showToast('Day deleted')
  }

  function openNewProgram() {
    setNewProgram({ ...EMPTY_NEW_PROGRAM, type: listView === 'workouts' ? 'coach_workout' : canPublish && listView === 'library' ? 'workout' : 'coaching' })
    setSheet('program')
  }

  // A single on-demand workout is a program with exactly one day, named after the workout.
  async function createWorkoutDay(program) {
    const { data, error } = await supabase
      .from('program_workouts')
      .insert({ program_id: program.id, name: program.name, day_number: 1 })
      .select()
      .single()
    return error ? null : data
  }

  async function handleSaveProgram(e) {
    e.preventDefault()
    if (!newProgram.name.trim()) return
    const pick = NEW_TYPES.find(t => t.value === newProgram.type)
    const type = pick && (!pick.publish || canPublish) ? pick.value : 'coaching'
    const isWorkout = type === 'workout' || type === 'coach_workout'
    const row = { name: newProgram.name.trim(), description: newProgram.description.trim() || null, created_by: user.id }
    if (onDemandOK) {
      row.is_on_demand = type === 'program' || type === 'workout'
      row.kind = isWorkout ? 'workout' : 'program'
    }
    setSavingProgram(true)
    const { data, error } = await supabase.from('programs').insert(row).select().single()
    let day = null
    if (!error && isWorkout) day = await createWorkoutDay(data)
    setSavingProgram(false)
    if (error) { showToast(isWorkout ? 'Could not save workout.' : 'Could not save program.', 'bad'); return }
    const withMeta = { ...data, program_workouts: day ? [{ id: day.id, week_number: 1 }] : [] }
    setPrograms(prev => [withMeta, ...prev])
    if (row.is_on_demand) setLibrary(prev => [withMeta, ...prev])
    if (type === 'coach_workout') setWorkoutLib(null)
    setNewProgram(EMPTY_NEW_PROGRAM)
    setSheet(null)
    setListView(type === 'coaching' ? 'coaching' : type === 'coach_workout' ? 'workouts' : 'library')
    showToast(isWorkout ? 'Workout created' : 'Program created')
    openProgram(withMeta)
  }

  // Workout editor with no day yet (its day failed to save on create): make it, then add.
  async function addToSingleWorkout() {
    let day = workoutDays[0]
    if (!day) {
      day = await createWorkoutDay(selectedProgram)
      if (!day) { showToast('Could not set up this workout. Try again.', 'bad'); return }
      setWorkoutDays([{ ...day, workout_exercises: [] }])
      setExercisesByDay(prev => ({ ...prev, [day.id]: [] }))
      setPrograms(prev => prev.map(p => p.id === selectedProgram.id ? { ...p, program_workouts: [{ id: day.id, week_number: 1 }] } : p))
    }
    setEditingDayId(day.id)
  }

  async function handleToggleOnDemand(next) {
    if (!onDemandOK || savingOnDemand) return
    setSavingOnDemand(true)
    const { data, error } = await supabase
      .from('programs')
      .update({ is_on_demand: next })
      .eq('id', selectedProgram.id)
      .select('id')
    setSavingOnDemand(false)
    // A blocked update returns no error and no rows, so check both.
    if (error || !data || data.length === 0) { showToast('Could not change that. Try again.', 'bad'); return }
    setSelectedProgram(p => ({ ...p, is_on_demand: next }))
    setPrograms(prev => prev.map(p => p.id === selectedProgram.id ? { ...p, is_on_demand: next } : p))
    setLibrary(prev => next ? [{ ...selectedProgram, is_on_demand: true }, ...prev.filter(p => p.id !== selectedProgram.id)] : prev.filter(p => p.id !== selectedProgram.id))
    showToast(next ? 'Added to the on-demand library' : 'Taken out of the on-demand library')
  }

  // A ready-made program becomes the coach's own: every week, day, exercise, superset and
  // set, free to change. One step in the database (copy_program), so it never half copies.
  // The original stays as it is.
  async function handleCopyProgram() {
    if (copying || !selectedProgram) return
    setCopying(true)
    const { data: id, error } = await supabase.rpc('copy_program', { p_program: selectedProgram.id })
    const { data: prog } = id ? await supabase.from('programs').select('*, program_workouts(id, week_number)').eq('id', id).single() : { data: null }
    setCopying(false)
    if (error || !prog) { console.error('copy_program', error); showToast('Could not copy that program. Try again.', 'bad'); return }
    setPrograms((prev) => [prog, ...prev])
    showToast('Copied to your programs. Change anything you like.')
    openProgram(prog)
  }

  // A new week at the end, copied from the last one, with the progression the coach picked
  // added to the working sets (copy_program_week does it in one step).
  async function handleAddWeek() {
    if (addingWeek) return
    const from = builtWeeks(workoutDays)
    const step = PROGRESSIONS.find((p) => p.value === progression) ?? PROGRESSIONS[0]
    setAddingWeek(true)
    const { data: newWeek, error } = await supabase.rpc('copy_program_week', { p_program: selectedProgram.id, p_from_week: from, p_kg: step.kg, p_reps: step.reps })
    if (!error) await fetchWorkoutDays(selectedProgram.id)
    setAddingWeek(false)
    if (error) { console.error('copy_program_week', error); showToast(error.message?.includes('too_many_weeks') ? 'A program can have up to 52 weeks.' : 'Could not add the week. Try again.', 'bad'); return }
    const { data: ids } = await supabase.from('program_workouts').select('id, week_number').eq('program_id', selectedProgram.id)
    if (ids) setPrograms((prev) => prev.map((p) => (p.id === selectedProgram.id ? { ...p, program_workouts: ids } : p)))
    setSheet(null)
    setWeek(newWeek)
    showToast(`Week ${newWeek} added`)
  }

  // Removing the last week (only the last, so the weeks stay in order). The database keeps
  // any day a client has already used.
  async function handleRemoveWeek() {
    const last = builtWeeks(workoutDays)
    if (last < 2 || savingEdits) return
    if (!window.confirm(`Remove week ${last} and its workouts? This can't be undone.`)) return
    setSavingEdits(true)
    const { data, error } = await supabase.from('program_workouts').delete().eq('program_id', selectedProgram.id).eq('week_number', last).select('id')
    setSavingEdits(false)
    if (error?.message?.includes('in_use')) { showToast(IN_USE_DAY, 'bad'); return }
    if (error || !data?.length) { showToast('Could not remove that week. Try again.', 'bad'); return }
    const gone = new Set(data.map((d) => d.id))
    setWorkoutDays((prev) => prev.filter((d) => !gone.has(d.id)))
    setPrograms((prev) => prev.map((p) => (p.id === selectedProgram.id ? { ...p, program_workouts: (p.program_workouts ?? []).filter((w) => !gone.has(w.id)) } : p)))
    setWeek(last - 1)
    showToast(`Week ${last} removed`)
  }

  // Only whoever runs the library (has published to it) can add to it or change what is in
  // it. Everyone else builds their own programs and uses the library as it is.
  const canPublish = onDemandOK && library.some((p) => p.created_by === user.id)

  function isOnDemand(program) {
    return onDemandOK && !!program?.is_on_demand
  }

  function isSingleWorkout(program) {
    return onDemandOK && program?.kind === 'workout'
  }

  function openNewDay() {
    const next = workoutDays.filter(d => (d.week_number || 1) === week).reduce((max, d) => Math.max(max, d.day_number || 0), 0) + 1
    setNewDay({ name: '', day_number: String(next) })
    setSheet('day')
  }

  async function handleSaveDay(e) {
    e.preventDefault()
    if (!newDay.name.trim() || !newDay.day_number) return
    setSavingDay(true)
    const { data, error } = await supabase
      .from('program_workouts')
      .insert({ program_id: selectedProgram.id, name: newDay.name.trim(), day_number: parseInt(newDay.day_number, 10), week_number: week })
      .select()
      .single()
    setSavingDay(false)
    if (error) { showToast('Could not save day.', 'bad'); return }
    setWorkoutDays(prev => [...prev, data].sort(byWeekDay))
    setExercisesByDay(prev => ({ ...prev, [data.id]: [] }))
    setPrograms(prev => prev.map(p =>
      p.id === selectedProgram.id
        ? { ...p, program_workouts: [...(p.program_workouts ?? []), { id: data.id, week_number: data.week_number }] }
        : p
    ))
    setNewDay({ name: '', day_number: '' })
    setSheet(null)
    showToast(`${data.name} added`)
  }

  // "3 days a week", or "4 weeks · 3 days a week" when each week is written out.
  function daysLine(program) {
    const days = selectedProgram?.id === program.id ? workoutDays : program.program_workouts ?? []
    const weeks = builtWeeks(days)
    const perWeek = daysPerWeek(days)
    if (perWeek === 0) return 'No sessions yet'
    return weeks > 1 ? `${plural(weeks, 'week')} · ${plural(perWeek, 'day')} a week` : `${plural(perWeek, 'day')} a week`
  }

  // ─── Sheets ────────────────────────────────────────────────────────────────

  const newIsWorkout = newProgram.type === 'coach_workout' || (canPublish && newProgram.type === 'workout')
  const newProgramSheet = (
    <Sheet open={sheet === 'program'} onClose={() => setSheet(null)} title="Create new">
      <form onSubmit={handleSaveProgram} className="flex flex-col gap-4">
        {(
          <div role="radiogroup" aria-label="What are you building?" className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink mb-0.5">What are you building?</span>
            {NEW_TYPES.filter(t => !t.publish || canPublish).map(t => {
              const on = newProgram.type === t.value
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setNewProgram(p => ({ ...p, type: t.value }))}
                  className={`w-full flex items-center gap-3 px-3 min-h-[56px] py-2 rounded-[14px] border text-left transition-colors ${on ? 'bg-accent-soft border-accent' : 'border-line hover:bg-surface-2'}`}
                >
                  <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${on ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}`}>
                    {on && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold text-ink">{t.label}</span>
                    <span className="block text-[13px] text-muted">{t.hint}</span>
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <Field
          label="Name" autoFocus required placeholder={newIsWorkout ? 'e.g. 30 minute dumbbell session' : 'e.g. 12 week strength'}
          value={newProgram.name} onChange={e => setNewProgram(p => ({ ...p, name: e.target.value }))}
        />
        <TextArea
          label="What is it for? (optional)" rows={2} placeholder={newIsWorkout ? 'e.g. Quick full body, dumbbells only' : 'e.g. Full body build for beginners'}
          value={newProgram.description} onChange={e => setNewProgram(p => ({ ...p, description: e.target.value }))}
        />
        <Button type="submit" size="lg" block disabled={savingProgram || !newProgram.name.trim()}>
          {savingProgram ? 'Creating…' : newIsWorkout ? 'Create workout' : 'Create program'}
        </Button>
      </form>
    </Sheet>
  )

  const newDaySheet = (
    <Sheet open={sheet === 'day'} onClose={() => setSheet(null)} title="Add workout day">
      <form onSubmit={handleSaveDay} className="flex flex-col gap-4">
        <div className="grid grid-cols-[96px_1fr] gap-3">
          <Field
            label="Day" type="number" inputMode="numeric" min="1" required
            value={newDay.day_number} onChange={e => setNewDay(d => ({ ...d, day_number: e.target.value }))}
          />
          <Field
            label="Name" autoFocus required placeholder="e.g. Upper A"
            value={newDay.name} onChange={e => setNewDay(d => ({ ...d, name: e.target.value }))}
          />
        </div>
        <Button type="submit" size="lg" block disabled={savingDay || !newDay.name.trim() || !newDay.day_number}>
          {savingDay ? 'Adding…' : 'Add day'}
        </Button>
      </form>
    </Sheet>
  )

  const editProgramSheet = (
    <Sheet open={sheet === 'editProgram'} onClose={() => setSheet(null)} title="Edit">
      <form onSubmit={handleUpdateProgram} className="flex flex-col gap-4">
        <Field label="Name" required value={editProgram.name} onChange={e => setEditProgram(p => ({ ...p, name: e.target.value }))} />
        <TextArea label="What is it for? (optional)" rows={4} value={editProgram.description} onChange={e => setEditProgram(p => ({ ...p, description: e.target.value }))} />
        <Button type="submit" size="lg" block disabled={savingEdits || !editProgram.name.trim()}>{savingEdits ? 'Saving...' : 'Save'}</Button>
        {/* Deleting is rare and can't be undone: a quiet link, well away from Save. */}
        <button type="button" onClick={handleDeleteProgram} disabled={savingEdits} className="self-center mt-2 h-10 px-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-bad hover:underline underline-offset-2">
          <Trash2 size={15} /> Delete this {selectedProgram && isSingleWorkout(selectedProgram) ? 'workout' : 'program'}
        </button>
      </form>
    </Sheet>
  )

  const editDaySheet = (
    <Sheet open={sheet === 'editDay'} onClose={() => setSheet(null)} title="Edit workout day">
      {editDay && (
        <form onSubmit={handleUpdateDay} className="flex flex-col gap-4">
          <div className="grid grid-cols-[96px_1fr] gap-3">
            <Field label="Day" type="number" inputMode="numeric" min="1" required value={editDay.day_number} onChange={e => setEditDay(d => ({ ...d, day_number: e.target.value }))} />
            <Field label="Name" required value={editDay.name} onChange={e => setEditDay(d => ({ ...d, name: e.target.value }))} />
          </div>
          <Button type="submit" size="lg" block disabled={savingEdits || !editDay.name.trim() || !editDay.day_number}>{savingEdits ? 'Saving...' : 'Save'}</Button>
          <Button type="button" variant="danger" block onClick={handleDeleteDay} disabled={savingEdits}>
            <Trash2 size={18} /> Delete day
          </Button>
        </form>
      )}
    </Sheet>
  )

  const lastWeek = builtWeeks(workoutDays)
  const weekSheet = (
    <Sheet
      open={sheet === 'week'}
      onClose={() => setSheet(null)}
      title={`Add week ${lastWeek + 1}`}
      footer={<Button size="lg" block onClick={handleAddWeek} disabled={addingWeek}>{addingWeek ? 'Adding...' : `Add week ${lastWeek + 1}`}</Button>}
    >
      <div className="flex flex-col gap-3">
        <p className="text-[15px] text-muted">Week {lastWeek + 1} starts as a copy of week {lastWeek}: the same days, exercises and sets. Then change anything you like.</p>
        <div role="radiogroup" aria-label="Progression" className="flex flex-col gap-1.5">
          {PROGRESSIONS.map(p => {
            const on = progression === p.value
            return (
              <button
                key={p.value} type="button" role="radio" aria-checked={on} onClick={() => setProgression(p.value)}
                className={`w-full flex items-center gap-3 px-3 min-h-[56px] py-2 rounded-[14px] border text-left transition-colors ${on ? 'bg-accent-soft border-accent' : 'border-line hover:bg-surface-2'}`}
              >
                <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${on ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}`}>
                  {on && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-bold text-ink">{p.label}</span>
                  <span className="block text-[13px] text-muted">{p.hint}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </Sheet>
  )

  const assignReady = workoutDays.length > 0
    ? planReady({ dayCount: daysPerWeek(workoutDays), startDate: assignStartDate, trainingDays: assignDays, minDate: null }) && (assignWeeks ?? 1) > 0
    : !!assignStartDate
  const assignSheet = (
    <Sheet
      open={sheet === 'assign'}
      onClose={() => setSheet(null)}
      title="Assign to a client"
      footer={
        <Button size="lg" block onClick={handleAssignProgram} disabled={assignLoading || !assignClientId || !assignReady}>
          {assignLoading ? 'Saving' : assignStartDate > toLocalDateStr() && assignCurrent ? 'Line it up' : 'Assign program'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[15px] text-muted">
          Your client gets their own copy of <span className="font-bold text-ink">{selectedProgram?.name}</span>, with every week on their schedule from the start date. Change it for them in their Training tab; this one stays as it is.
        </p>
        {clients.length === 0 ? (
          <p className="text-sm text-muted bg-surface-2 rounded-[14px] px-4 py-3">Add a client from the dashboard first.</p>
        ) : (
          <Select label="Client" value={assignClientId} onChange={e => pickAssignClient(e.target.value)}>
            <option value="">Choose a client</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        )}
        {workoutDays.length > 0 ? (
          <StartPlanFields
            dayCount={daysPerWeek(workoutDays)}
            weeks={assignWeeks ?? planWeeks(selectedProgram, workoutDays)}
            onWeeks={setAssignWeeks}
            startDate={assignStartDate}
            onStartDate={setAssignStartDate}
            trainingDays={assignDays}
            onTrainingDays={setAssignDays}
            minDate={null}
            pastNote={PAST_START_NOTE}
          />
        ) : (
          <>
            <p className="text-[13px] font-semibold text-warn bg-warn-soft rounded-[14px] px-4 py-3">This program has no sessions yet, so they would get an empty program. Add its sessions first.</p>
            <Field label="Start date" type="date" value={assignStartDate} onChange={e => e.target.value && setAssignStartDate(e.target.value)} />
          </>
        )}
        {assignCurrent && (
          <div className="flex flex-col gap-2">
            {assignCurrent.after && (
              <div className="flex gap-2">
                <Button type="button" size="sm" variant={assignStartDate === assignCurrent.after ? 'primary' : 'secondary'} onClick={() => setAssignStartDate(assignCurrent.after)}>After {assignCurrent.name}</Button>
                <Button type="button" size="sm" variant={assignStartDate === toLocalDateStr() ? 'primary' : 'secondary'} onClick={() => setAssignStartDate(toLocalDateStr())}>Replace it today</Button>
              </div>
            )}
            <p className="m-0 text-[13px] text-muted bg-surface-2 rounded-[14px] px-4 py-3">
              {assignStartDate > toLocalDateStr()
                ? <>{clients.find(c => c.id === assignClientId)?.full_name?.split(' ')[0] ?? 'Your client'} keeps <span className="font-bold text-ink">{assignCurrent.name}</span> until then, and this takes over on {formatDate(assignStartDate)}.</>
                : <>This replaces <span className="font-bold text-ink">{assignCurrent.name}</span> today. Its upcoming sessions come off {clients.find(c => c.id === assignClientId)?.full_name?.split(' ')[0] ?? 'the client'}'s calendar. Completed ones stay.</>}
            </p>
          </div>
        )}
        {assignError && <p className="m-0 text-sm text-bad bg-bad-soft rounded-[14px] px-4 py-3">{assignError}</p>}
      </div>
    </Sheet>
  )

  const workoutPickerSheet = (
    <Sheet open={sheet === 'pickWorkout'} onClose={() => setSheet(null)} title="Add from workouts">
      {!workoutLib ? <Loading /> : workoutLib.length === 0 ? (
        <p className="text-[15px] text-muted">No workouts yet. Make them under Programs, Workouts.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-[14px] text-muted mb-1">It goes in as the next day of week {Math.min(week, builtWeeks(workoutDays))}, ready to change for this program.</p>
          {workoutLib.map(w => (
            <button
              key={w.id} type="button" disabled={addingWorkout || !w.exerciseCount} onClick={() => handleAddWorkout(w)}
              className="w-full text-left flex items-center gap-3 px-3.5 min-h-[60px] py-2 rounded-[14px] border border-line hover:bg-surface-2 disabled:opacity-50"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-ink">{w.name}</span>
                <span className="block text-[13px] text-muted">{[w.description, plural(w.exerciseCount, 'exercise')].filter(Boolean).join(' · ')}</span>
              </span>
              <Plus size={18} className="text-muted shrink-0" />
            </button>
          ))}
        </div>
      )}
    </Sheet>
  )

  // ─── Program list ──────────────────────────────────────────────────────────

  if (!selectedProgram && embedded) return <Loading />

  if (!selectedProgram) {
    const programCard = (program) => {
      const single = isSingleWorkout(program)
      const Icon = single ? PlayCircle : Dumbbell
      return (
        <Card key={program.id} as="button" onClick={() => openProgram(program)} className="flex items-center gap-3 min-h-[88px]">
          <span className="w-11 h-11 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <Icon size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-[17px] leading-snug font-bold text-ink line-clamp-2">{program.name}</span>
            {program.description && <span className="text-[13px] text-muted line-clamp-2">{program.description}</span>}
            <span className="flex flex-wrap items-center gap-2 mt-0.5">
              <span className="text-[13px] text-muted">{single ? (program.description ? '' : 'One session') : daysLine(program)}</span>
              {inUse[program.id] > 0 && <Chip tone="accent">{plural(inUse[program.id], 'client')}</Chip>}
            </span>
            {/* The shape of a week at a glance: a filled dot per training day. */}
            {!single && daysPerWeek(program.program_workouts ?? []) > 0 && (
              <span className="flex gap-1 mt-2" aria-hidden="true">
                {Array.from({ length: 7 }, (_, i) => (
                  <span key={i} className={`w-3.5 h-3.5 rounded-full ${i < Math.min(7, daysPerWeek(program.program_workouts ?? [])) ? 'bg-accent' : 'border border-dashed border-line-strong'}`} />
                ))}
              </span>
            )}
          </span>
          <ChevronRight size={20} className="text-faint shrink-0" />
        </Card>
      )
    }
    const grid = (list) => <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map(programCard)}</div>
    const showLibrary = listView === 'library' && library.length > 0
    const coaching = programs.filter(p => !isOnDemand(p) && !isSingleWorkout(p))
    const coachWorkouts = programs.filter(p => !isOnDemand(p) && isSingleWorkout(p))
    const libWorkouts = library.filter(p => p.kind === 'workout')
    const libPrograms = library.filter(p => p.kind !== 'workout')
    const libInUse = libPrograms.reduce((n, p) => n + (inUse[p.id] || 0), 0)
    const newButton = label => <Button onClick={openNewProgram}><Plus size={18} /> {label}</Button>

    return (
      <div className="flex flex-col gap-6">
        <PageTitle title="Programs" action={showLibrary ? (canPublish ? newButton('New program') : null) : newButton(listView === 'workouts' ? 'New workout' : 'New program')} />
        <Segmented
          className="max-w-[480px] -mt-2"
          value={listView}
          onChange={setListView}
          options={[{ value: 'coaching', label: 'Your programs' }, { value: 'workouts', label: 'Workouts' }, ...(library.length > 0 ? [{ value: 'library', label: 'Ready-made' }] : [])]}
        />
        {loadingPrograms ? (
          <Loading />
        ) : listView === 'workouts' ? (
          <>
            <Card className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0"><PlayCircle size={20} /></span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-ink">Your workouts</span>
                <span className="block text-[14px] text-muted mt-0.5">Single sessions to drop into any client's program with Add from workouts. Your clients can also add one as an extra day.</span>
              </span>
            </Card>
            {coachWorkouts.length ? grid(coachWorkouts) : (
              <Card><EmptyState icon={PlayCircle} title="No workouts yet" body="Build a session once, then add it to any client's program." action={newButton('New workout')} /></Card>
            )}
          </>
        ) : showLibrary ? (
          <>
            <Card className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0"><Sparkles size={20} /></span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-ink">Ready-made programs</span>
                <span className="block text-[14px] text-muted mt-0.5">
                  {plural(libPrograms.length, 'program')}{libWorkouts.length ? ` and ${plural(libWorkouts.length, 'single workout')}` : ''}, beginner to advanced.{' '}
                  {canPublish
                    ? 'You made these: anyone on the app without a coach can start them, and every coach can assign them.'
                    : 'Assign one to a client as it is, or copy it into your programs to change it. Anyone on the app without a coach can also start these themselves.'}
                  {libInUse > 0 && ` ${plural(libInUse, 'client')} of yours ${libInUse === 1 ? 'is' : 'are'} on one now.`}
                </span>
              </span>
            </Card>
            {libPrograms.length > 0 && <section><SectionLabel>Programs</SectionLabel>{grid(libPrograms)}</section>}
            {libWorkouts.length > 0 && <section><SectionLabel>Single workouts</SectionLabel>{grid(libWorkouts)}</section>}
          </>
        ) : coaching.length === 0 ? (
          <Card>
            <EmptyState
              icon={ClipboardList}
              title="No programs of your own yet"
              body={library.length > 0
                ? `Build your own, or start from the library of ${plural(library.filter(p => p.kind !== 'workout').length, 'program')}${Object.keys(inUse).length ? '. Your clients on library programs show there.' : '.'}`
                : 'Build a program once, then assign it to as many clients as you like.'}
              action={library.length > 0 ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setListView('library')}><Sparkles size={18} /> Open the library</Button>
                  <Button variant="secondary" onClick={openNewProgram}><Plus size={18} /> New program</Button>
                </div>
              ) : newButton('New program')}
            />
          </Card>
        ) : (
          grid(coaching)
        )}
        {newProgramSheet}
        <Toast toast={toast} />
      </div>
    )
  }

  // ─── One program ───────────────────────────────────────────────────────────

  // A ready-made program (someone else's) is view only: assign it, or copy it to change it.
  const readOnly = selectedProgram.created_by !== user.id
  const single = isSingleWorkout(selectedProgram)
  const weeks = builtWeeks(workoutDays)
  const shownWeek = Math.min(week, weeks)
  // How many weeks the Week by week sheet covers: the program's length, or further if
  // any exercise already has targets for later weeks.
  const lastTargetWeek = Math.max(0, ...Object.values(exercisesByDay).flat().flatMap((ex) => (ex.workout_exercise_week_sets ?? []).map((r) => r.week_number)))
  const programLength = Math.max(selectedProgram ? planWeeks(selectedProgram, workoutDays) : 1, lastTargetWeek)
  const weekDays = single ? workoutDays.slice(0, 1) : workoutDays.filter(d => (d.week_number || 1) === shownWeek)
  const exerciseCount = workoutDays.reduce((t, d) => t + (exercisesByDay[d.id]?.length ?? 0), 0)

  // The workout editor takes over the page while a day is open.
  const editingDay = editingDayId ? workoutDays.find(d => d.id === editingDayId) : null
  if (editingDay) {
    return (
      <>
        <WorkoutEditor
          key={editingDay.id}
          day={editingDay}
          dayLabel={single ? 'Single workout' : weeks > 1 ? `Week ${editingDay.week_number || 1} · Day ${editingDay.day_number}` : `Day ${editingDay.day_number}`}
          title={single ? selectedProgram.name : editingDay.name}
          rows={exercisesByDay[editingDay.id] ?? []}
          library={allExercises}
          readOnly={readOnly}
          showToast={showToast}
          onBack={() => setEditingDayId(null)}
          onSaved={() => { fetchDayExercises(editingDay.id); setEditingDayId(null) }}
        />
        <Toast toast={toast} />
      </>
    )
  }

  const programActions = (cls) => (
    <div className={`flex gap-2 shrink-0 ${cls}`}>
      {readOnly ? (
        <Button variant="secondary" onClick={handleCopyProgram} disabled={copying || loadingDays}>
          <Copy size={18} /> {copying ? 'Copying' : 'Copy to edit'}
        </Button>
      ) : (
        <Button variant="secondary" onClick={openEditProgram}>
          <Pencil size={18} /> Edit
        </Button>
      )}
      {embedded ? (
        <Button variant="secondary" onClick={handleSaveToPrograms} disabled={copying || loadingDays}>
          <Copy size={18} /> {copying ? 'Saving' : 'Save to my programs'}
        </Button>
      ) : !(single && !isOnDemand(selectedProgram)) && (
        <Button onClick={openAssign} disabled={loadingDays}>
          <UserPlus size={18} /> Assign
        </Button>
      )}
    </div>
  )

  // One day as a card: every exercise with its sets written out, tap to open the editor.
  const dayCard = (day) => {
    const list = exercisesByDay[day.id] ?? []
    const marks = supersets(list)
    const labels = exerciseLabels(list)
    return (
      <Card key={day.id} padded={false} className="overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            {!single && <p className="text-[13px] font-semibold text-accent">Day {day.day_number}</p>}
            <h2 className="text-[17px] font-bold text-ink truncate">{single ? 'Exercises' : day.name}</h2>
          </div>
          <span className="flex flex-col items-end gap-1.5 shrink-0">
          {onScheduleDay && !single && (
            <Button variant="secondary" size="sm" onClick={() => onScheduleDay(day)}><CalendarDays size={16} /> Schedule</Button>
          )}
          <span className="flex items-center gap-1">
            {list.length > 0 && <span className="text-[13px] text-muted">{plural(list.length, 'exercise')} · about {estMinutes(list)} min</span>}
            {!readOnly && !single && (
              <button onClick={() => openEditDay(day)} aria-label={`Rename or delete ${day.name}`} className="w-9 h-9 -mr-2 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-surface-2">
                <Pencil size={16} />
              </button>
            )}
          </span>
          </span>
        </div>
        {list.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {list.map((ex) => {
              const mark = marks[ex.id]
              return (
                <li key={ex.id} className="px-4 py-2.5 flex items-start gap-3">
                  <span className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums ${mark ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}>
                    {labels[ex.id]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-ink">{ex.exercises?.name || 'Exercise'}</span>
                    <span className="block text-[13px] text-muted">{prescriptionText(ex) || 'No sets yet'}{ex.workout_exercise_week_sets?.length > 0 && <span className="font-semibold text-accent"> · changes by week</span>}</span>
                    {ex.notes && <span className="block text-[13px] text-faint truncate">{ex.notes}</span>}
                  </span>
                  {mark?.first && <Link2 size={16} className="text-accent shrink-0 mt-1" aria-label={`Superset ${mark.letter}`} />}
                </li>
              )
            })}
          </ul>
        )}
        <div className={list.length > 0 ? 'border-t border-line' : ''}>
          <button
            type="button"
            onClick={() => setEditingDayId(day.id)}
            className="w-full h-12 px-4 flex items-center gap-2 text-[15px] font-bold text-accent hover:bg-surface-2"
          >
            {readOnly ? <><ChevronRight size={18} /> See sets and client view</> : list.length ? <><Pencil size={17} /> Edit sets and exercises</> : <><Plus size={18} /> Add exercises</>}
          </button>
          {/* Each week's targets (waves, deloads): the sets above are week 1 and any week
              without its own. */}
          {!readOnly && !single && list.length > 0 && (
            <button
              type="button"
              onClick={() => setWeeksFor(day)}
              className="w-full h-12 px-4 flex items-center gap-2 text-[15px] font-bold text-accent hover:bg-surface-2 border-t border-line"
            >
              <TrendingUp size={17} /> Week by week
            </button>
          )}
        </div>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <BackLink onClick={closeProgram}>{exitLabel}</BackLink>
        <PageTitle
          className="mt-1 items-start [&_h1]:whitespace-normal [&_h1]:break-words"
          title={selectedProgram.name}
          action={programActions('max-md:hidden')}
        />
        {/* On a phone the buttons sit under the name, so a long name keeps whole words. */}
        {programActions('md:hidden mt-3')}
        {selectedProgram.description && <p className="text-[15px] text-muted mt-1.5">{selectedProgram.description}</p>}
        {!loadingDays && workoutDays.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {single ? <Chip>Single workout</Chip> : <Chip>{daysLine(selectedProgram)}</Chip>}
            <Chip>{plural(exerciseCount, 'exercise')}</Chip>
          </div>
        )}
      </div>

      {readOnly && (
        <Card className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <Sparkles size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-ink">From the UNFNSHD library</span>
            <span className="block text-[13px] text-muted">Assign it as it is, or copy it to change weeks, days, exercises and sets.</span>
          </span>
        </Card>
      )}

      {canPublish && !readOnly && !embedded && (
        <Card className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <PlayCircle size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-ink">On demand</span>
            <span className="block text-[13px] text-muted">Every client can see and start this in their app.</span>
          </span>
          <Toggle
            checked={!!selectedProgram.is_on_demand}
            onChange={handleToggleOnDemand}
            disabled={savingOnDemand}
            label="On demand: every client can see and start this"
          />
        </Card>
      )}

      {loadingDays ? (
        <Loading />
      ) : single && workoutDays.length === 0 ? (
        <Card>
          <EmptyState
            icon={Dumbbell}
            title="No exercises yet"
            body="Add the exercises for this workout, in the order they're done."
            action={<Button onClick={addToSingleWorkout}><Plus size={18} /> Add exercises</Button>}
          />
        </Card>
      ) : workoutDays.length === 0 ? (
        <Card>
          <EmptyState
            icon={Dumbbell}
            title="No workout days yet"
            body="Add the first day, then fill it with exercises and sets."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={openNewDay}><Plus size={18} /> Add workout day</Button>
                <Button variant="secondary" onClick={openWorkoutPicker}><PlayCircle size={18} /> Add from workouts</Button>
                <Button variant="secondary" onClick={() => setSheet('copyFromClient')}><Users size={18} /> Copy from a client</Button>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          {!single && (
            <div className="flex flex-col gap-2">
              {weeks > 1 && (
                <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1" role="tablist" aria-label="Weeks">
                  {Array.from({ length: weeks }, (_, i) => i + 1).map(w => (
                    <button
                      key={w} role="tab" aria-selected={w === shownWeek} onClick={() => setWeek(w)}
                      className={`h-10 px-4 rounded-full text-sm font-bold whitespace-nowrap shrink-0 transition-colors ${w === shownWeek ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted hover:text-ink'}`}
                    >
                      Week {w}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[13px] text-muted">
                {weeks === 1
                  ? `These sessions repeat every week of the program.${readOnly ? '' : ' To change sets or weights for a week (a wave, a deload), use Week by week on a session.'}`
                  : `Week ${shownWeek} of ${weeks}. Clients do each week once, in order.`}
              </p>
            </div>
          )}
          <div className={`grid gap-3 items-start ${single ? 'max-w-[720px]' : 'lg:grid-cols-2'}`}>
            {weekDays.map(dayCard)}
          </div>
          {!single && !readOnly && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={openNewDay}>
                <Plus size={18} /> {weeks > 1 ? `Add day to week ${shownWeek}` : 'Add a session'}
              </Button>
              <Button variant="secondary" onClick={openWorkoutPicker}>
                <PlayCircle size={18} /> Add from workouts
              </Button>
              <Button variant="secondary" onClick={() => setSheet('copyFromClient')}>
                <Users size={18} /> Copy from a client
              </Button>
              {weeks > 1 && shownWeek === weeks && (
                <Button variant="ghost" onClick={handleRemoveWeek} disabled={savingEdits}>
                  <Trash2 size={18} /> Remove week {weeks}
                </Button>
              )}
            </div>
          )}
        </>
      )}

      {newDaySheet}
      {editProgramSheet}
      {editDaySheet}
      {weekSheet}
      {weeksFor && (
        <ProgressSheet
          open
          onClose={() => setWeeksFor(null)}
          session={weeksFor}
          sessionName={weeksFor.name || `Day ${weeksFor.day_number}`}
          exercises={exercisesByDay[weeksFor.id] ?? []}
          weeks={programLength}
          runsIn={(w) => builtWeekFor(workoutDays, w) === (weeksFor.week_number || 1)}
          currentWeek={null}
          onSaved={() => fetchDayExercises(weeksFor.id)}
        />
      )}
      {assignSheet}
      {workoutPickerSheet}
      {selectedProgram && (
        <CopyDaysSheet
          open={sheet === 'copyFromClient'} onClose={() => setSheet(null)}
          coachId={user.id} targetProgramId={selectedProgram.id} week={single ? 1 : shownWeek} excludeClientId={selectedProgram.client_id ?? null}
          onCopied={async (n) => { await fetchWorkoutDays(selectedProgram.id); showToast(`Added ${n} ${n === 1 ? 'session' : 'sessions'}.`) }}
        />
      )}
      <Toast toast={toast} />
    </div>
  )
}

// Coach view of one client. This file loads the data and owns every save; the tabs in
// src/coach/profile/ only draw it. Reply to a check-in is the first thing on Overview.
import { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { ChevronLeft, Mail, MessageCircle, MessageSquare, Pencil, MessageCircleHeart, Sun, Pause, MoreHorizontal, Archive } from 'lucide-react'
import { supabase } from './supabase'
import { FOOD_LOG_SELECT } from './lib/meals'
import { fetchExercisesFor } from './client/data'
import { exercisesForWeek } from './lib/setTargets.js'
import { Avatar, Chip, Button, Mark, Card, EmptyState } from './ui'
import { toLocalDateStr, clientStatus, awaitingReply, STATUS, relativeDay, sessionsLast7, formatDate, startedByClient, firstName, lastActivity, missedInARow, nudgeReason, isPaused, pauseEnded, breakEnd, fetchLastAppDays } from './coach/lib'
import TimelineTab from './coach/profile/TimelineTab'
const WorkoutLogging = lazy(() => import('./client/WorkoutLogging'))
import NudgeSheet from './coach/NudgeSheet'
import OverviewTab from './coach/profile/OverviewTab'
import CheckinsTab from './coach/profile/CheckinsTab'
import CalendarTab from './coach/profile/CalendarTab'
import TrainingTab from './coach/profile/TrainingTab'
import NutritionTab from './coach/profile/NutritionTab'
import ReplySheet from './coach/ReplySheet'
import { fetchUnreadCounts, saveCheckinReply, fetchLatestPerThread } from './lib/messages'
import { useMessageEvent, READ, REPLIED } from './coach/messages/events'
import WorkoutSheet from './coach/profile/WorkoutSheet'
import EditDetailsSheet from './coach/profile/EditDetailsSheet'
import { programPlan, planEndDate, defaultStartDate, assignmentWeeks, assignmentEndDate, blockWeekOf, daysPerWeek, trainingDaysFor, defaultTrainingDays } from './lib/schedule.js'
import { fetchIntake } from './lib/intake'
import { addDays } from './coach/lib'
import { insertPlannedSessions, clearUpcoming, assignBlock, clearProgramWeights } from './lib/planWrites'
import { liftBests } from './lib/exerciseLoad.js'
import { InviteButton } from './coach/clientParts'
import { GoalLine } from './coach/profile/AboutPanels'

// Five tabs, so they fit across a phone. Goal, injuries, notes, photos, starting answers,
// tasks and habits live on Overview; messages open from the Message button over whichever
// tab is showing. The Calendar holds the client's month (sessions, check-ins, body, food);
// Training the programs. The full history (Timeline) opens from Overview, with no tab.
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'checkins', label: 'Check-ins' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'training', label: 'Training' },
  { id: 'nutrition', label: 'Nutrition' },
]
const VIEWS = [...TABS.map((t) => t.id), 'timeline']

// The tab row. Fades at an edge only when tabs are hidden past it (a narrow phone).
function TabRow({ tabs, active, awaiting, onPick }) {
  const ref = useRef(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', check); ro.disconnect() }
  }, [])
  const mask = edges.left || edges.right
    ? `linear-gradient(to right, ${edges.left ? 'transparent, black 32px' : 'black'}, ${edges.right ? 'black calc(100% - 32px), transparent' : 'black'})`
    : undefined
  return (
    <div ref={ref} role="tablist" className="border-b border-line overflow-x-auto [scrollbar-width:none]" style={{ maskImage: mask, WebkitMaskImage: mask }}>
      <div className="flex md:gap-1 min-w-max max-md:min-w-full">
        {tabs.map((t) => {
          const on = active === t.id
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={(e) => { onPick(t.id); e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' }) }}
              className={`relative h-11 px-1 md:px-3 max-md:flex-1 text-[13px] md:text-[15px] font-bold whitespace-nowrap transition-colors ${on ? 'text-ink' : 'text-muted hover:text-ink'}`}
            >
              {t.label}
              {t.id === 'checkins' && awaiting > 0 && (
                <span className="ml-1 inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-warn-soft text-warn text-xs tabular-nums">{awaiting}</span>
              )}
              {on && <span className="absolute left-1.5 right-1.5 md:left-2 md:right-2 -bottom-px h-[3px] rounded-full bg-ink" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// The header's More button: a small list of less used actions.
function MoreMenu({ items }) {
  const [open, setOpen] = useState(false)
  const list = items.filter(Boolean)
  return (
    <div className="relative">
      <Button variant="secondary" size="sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={16} /> More
      </Button>
      {open && (
        <>
          <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 max-md:left-0 max-md:right-auto top-11 z-40 min-w-[200px] rounded-[18px] bg-surface border border-line shadow-lg p-1.5">
            {list.map((it) => {
              const cls = 'w-full flex items-center gap-2.5 h-11 px-3 rounded-[12px] text-[15px] font-semibold text-ink hover:bg-surface-2 text-left'
              const body = <><it.icon size={17} className="text-muted" /> {it.label}</>
              return it.href
                ? <a key={it.label} role="menuitem" href={it.href} className={cls} onClick={() => setOpen(false)}>{body}</a>
                : <button key={it.label} role="menuitem" type="button" className={cls} onClick={() => { setOpen(false); it.onClick() }}>{body}</button>
            })}
          </div>
        </>
      )}
    </div>
  )
}

const SW_SELECT = 'id, scheduled_date, created_at, program_workout_id, custom_workout_id, program_workouts(id, name, day_number, week_number), saved_workouts(id, name, content)'
const enrichSW = (sw) => ({ ...sw, _displayName: sw.program_workouts?.name || sw.saved_workouts?.name || 'Workout', _isCustom: !!sw.custom_workout_id })

export default function ClientProfile({ user }) {
  const { clientId } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  // Other screens can open a tab directly (the Nutrition page's ready-made plans link).
  const location = useLocation()
  const [activeTab, setActiveTab] = useState(() => (VIEWS.includes(location.state?.tab) ? location.state.tab : 'overview'))
  // The latest message in their thread: one they sent counts as activity (same rule as
  // the Clients list and Overview, so the status matches).
  // Their latest daily check-in, weigh-in or food log counts too (same loader as the list).
  const [latestMsg, setLatestMsg] = useState(null)
  const [lastAppDay, setLastAppDay] = useState(null)
  useEffect(() => {
    let live = true
    fetchLatestPerThread([clientId]).then((l) => { if (live) setLatestMsg(l[clientId] ?? null) })
    fetchLastAppDays([clientId]).then((d) => { if (live) setLastAppDay(d[clientId]?.last ?? null) })
    return () => { live = false }
  }, [clientId])
  // Phone: once the header scrolls away, the tab row shows the client's name.
  const [headerEl, headerRef] = useState(null)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    if (!headerEl) return
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { threshold: 0 })
    io.observe(headerEl)
    return () => io.disconnect()
  }, [headerEl])
  // Check-ins tab view: 'weekly' or 'daily'. The Overview feeling card opens 'daily'.
  const [checkinsView, setCheckinsView] = useState('weekly')
  const [client, setClient] = useState(null)
  const [checkins, setCheckins] = useState([])
  const [dailyCheckins, setDailyCheckins] = useState([])
  const [unreadMessages, setUnreadMessages] = useState(0)
  const [programAssignment, setProgramAssignment] = useState(null)
  const [blocksKey, setBlocksKey] = useState(0) // bumps to reload Program blocks
  const [coachLogging, setCoachLogging] = useState(null) // { sw, exercises } while logging for the client
  const [reloadKey, setReloadKey] = useState(0) // bumps to reload the whole profile (after editing a block)
  const [habits, setHabits] = useState([])
  const [habitLogs, setHabitLogs] = useState([])
  const [mealPlan, setMealPlan] = useState(null)
  const [workoutLogs, setWorkoutLogs] = useState([])
  const [personalBests, setPersonalBests] = useState([])
  const [sessionSetLogs, setSessionSetLogs] = useState({})
  const [savedNotes, setSavedNotes] = useState([])
  const [weightLogs, setWeightLogs] = useState([])
  const [progressPhotos, setProgressPhotos] = useState([])
  const [clientGoal, setClientGoal] = useState('')
  const [clientLimitations, setClientLimitations] = useState('')
  const [foodLogs, setFoodLogs] = useState([])
  const [waterLogs, setWaterLogs] = useState([])
  const [scheduledWorkouts, setScheduledWorkouts] = useState([])
  const [workoutExercises, setWorkoutExercises] = useState({})
  const [programWorkouts, setProgramWorkouts] = useState([])
  const [allPrograms, setAllPrograms] = useState([])
  const [allProgramWorkouts, setAllProgramWorkouts] = useState([])
  // Workout name by program_workouts id, including on-demand workouts outside the coach's
  // own list, so logged sessions without a schedule row still show their real name.
  const [workoutNames, setWorkoutNames] = useState({})
  const [selectedCalendarDay, setSelectedCalendarDay] = useState(null)
  // "Next block" in Needs you opens Training with the assign sheet up.
  const [assignOpen, setAssignOpen] = useState(() => !!location.state?.assign)
  const [editOpen, setEditOpen] = useState(false) // false, 'details' or 'pause'
  const [replyOpen, setReplyOpen] = useState(false)
  const [nudgeOpen, setNudgeOpen] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [restoreError, setRestoreError] = useState(null)

  // Check-in replies
  const [replyDrafts, setReplyDrafts] = useState({})
  const [savingReplyId, setSavingReplyId] = useState(null)
  const [editingReplyId, setEditingReplyId] = useState(null)
  const [replyError, setReplyError] = useState(null)

  // Nutrition targets (saved values, and the edit buffer while editing)
  const [calorieTarget, setCalorieTarget] = useState('')
  const [proteinTarget, setProteinTarget] = useState('')
  const [carbsTarget, setCarbsTarget] = useState('')
  const [fatsTarget, setFatsTarget] = useState('')
  const [savingTargets, setSavingTargets] = useState(false)
  const [waterTarget, setWaterTarget] = useState(2000)
  const [waterTargetInput, setWaterTargetInput] = useState('')
  const [savingWater, setSavingWater] = useState(false)

  useEffect(() => {
    async function fetchAll() {
      try {
        // Everything that does not depend on anything else is asked for at once. The few
        // reads that need an earlier answer (a program's days, then their exercises) are
        // chained on just that answer, so nothing waits on reads it does not need.
        const threeMonthsAgo = new Date()
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)
        const threeMonthsAhead = new Date()
        threeMonthsAhead.setMonth(threeMonthsAhead.getMonth() + 3)
        const ninetyDaysAgo = new Date()
        ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90)
        const thirtyDaysAgo = new Date()
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

        const habitsP = supabase.from('habits').select('*').eq('client_id', clientId).eq('is_active', true).then((r) => r)
        const habitLogsP = habitsP.then(({ data }) => (data?.length
          ? supabase.from('habit_logs').select('*').in('habit_id', data.map((h) => h.id)).gte('completed_date', toLocalDateStr(thirtyDaysAgo)).then((r) => r.data ?? [])
          : null))
        const coachIdP = user?.id ? Promise.resolve(user.id) : supabase.auth.getUser().then(({ data }) => data.user?.id)
        const programsP = coachIdP.then((coachId) => supabase
          .from('programs')
          .select('id, name, description, created_by, is_on_demand, kind')
          // The coach's own programs plus the ready-made library, which every coach can assign.
          // Blocks built for one client (client_id) stay with that client.
          .or(`created_by.eq.${coachId},is_on_demand.eq.true`)
          .is('client_id', null)
          .order('created_at', { ascending: false })
          .then((r) => (r.data ?? []).map((p) => ({ ...p, readyMade: p.created_by !== coachId }))))
        const allPWP = programsP.then((progs) => (progs.length > 0
          ? supabase.from('program_workouts').select('id, name, day_number, week_number, program_id').in('program_id', progs.map((p) => p.id)).order('day_number', { ascending: true }).then((r) => r.data ?? [])
          : []))
        const allPWExercisesP = allPWP.then((pws) => (pws.length > 0 ? fetchExercisesFor(pws.map((pw) => pw.id)) : {}))

        const [clientRes, checkinsRes, programRes, habitsRes, mealPlanRes, workoutRes, weightRes, dailyRes, unreadRes,
          ptNotesRes, pbRes, swRes, photoRes, foodRes, waterRes, habitLogs, fetchedPrograms, fetchedAllPW, allPWExercises] = await Promise.all([
          supabase.from('clients').select('*').eq('id', clientId).single(),
          supabase.from('checkins').select('*').eq('client_id', clientId).order('submitted_at', { ascending: false }),
          supabase.from('program_assignments').select('*, programs(*)').eq('client_id', clientId).eq('is_active', true).order('created_at', { ascending: false }).limit(1),
          habitsP,
          supabase.from('meal_plans').select('*').eq('client_id', clientId).eq('is_active', true).order('created_at', { ascending: false }).limit(1),
          supabase.from('workout_logs').select('*').eq('client_id', clientId).order('logged_at', { ascending: false }).limit(200),
          supabase.from('body_weight_logs').select('*').eq('client_id', clientId).order('logged_date', { ascending: true }),
          // Coaches can only read daily check-ins (no writes). Newest 60 days is plenty here.
          supabase.from('daily_checkins').select('id, checkin_date, energy, sleep, soreness, sore_spots, note, created_at').eq('client_id', clientId).order('checkin_date', { ascending: false }).limit(60),
          user?.id ? fetchUnreadCounts({ readerId: user.id, clientId }) : Promise.resolve({}),
          supabase.from('pt_notes').select('*').eq('client_id', clientId).order('created_at', { ascending: false }),
          supabase.from('personal_bests').select('id, exercise_id, pb_type, value, achieved_at, exercises(name, equipment)').eq('client_id', clientId).order('achieved_at', { ascending: false }),
          supabase.from('scheduled_workouts').select(SW_SELECT).eq('client_id', clientId)
            .gte('scheduled_date', toLocalDateStr(threeMonthsAgo)).lte('scheduled_date', toLocalDateStr(threeMonthsAhead)),
          supabase.from('progress_photos').select('id, photo_url, note, taken_date, created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(12),
          supabase.from('food_logs').select(FOOD_LOG_SELECT).eq('client_id', clientId).gte('logged_at', toLocalDateStr(ninetyDaysAgo)).order('logged_at', { ascending: false }),
          supabase.from('water_logs').select('id, amount_ml, logged_date, created_at').eq('client_id', clientId).gte('logged_date', toLocalDateStr(thirtyDaysAgo)).order('logged_date', { ascending: false }),
          habitLogsP,
          programsP,
          allPWP,
          allPWExercisesP,
        ])
        setClient(clientRes.data)
        setCheckins(checkinsRes.data ?? [])
        setProgramAssignment(programRes.data?.[0] ?? null)
        setHabits(habitsRes.data ?? [])
        setMealPlan(mealPlanRes.data?.[0] ?? null)
        setWorkoutLogs(workoutRes.data ?? [])
        setWeightLogs(weightRes.data ?? [])
        setDailyCheckins(dailyRes.data ?? [])
        setUnreadMessages(unreadRes[clientId] || 0)
        setSavedNotes(ptNotesRes.data ?? [])
        setPersonalBests(liftBests(pbRes.data))
        setAllPrograms(fetchedPrograms)

        const exerciseMap = { ...allPWExercises }
        if (fetchedPrograms.length > 0) {
          setAllProgramWorkouts(fetchedAllPW)
          setProgramWorkouts(fetchedAllPW.filter((pw) => pw.program_id === programRes.data?.[0]?.programs?.id))
        }

        const swData = swRes.data
        setScheduledWorkouts((swData ?? []).map(enrichSW))

        // Sessions can point at workouts outside the coach's own program list (an on-demand
        // workout the client started). Load those names and exercises too, so they read
        // exactly like program sessions. Both lookups run together.
        const known = new Set(fetchedAllPW.map((pw) => pw.id))
        const missing = [...new Set([...(swData ?? []), ...(workoutRes.data ?? [])].map((r) => r.program_workout_id).filter((pwId) => pwId && !known.has(pwId)))]
        const activeProgramId = programRes.data?.[0]?.programs?.id ?? programRes.data?.[0]?.program_id
        const needActive = activeProgramId && !fetchedPrograms.some((p) => p.id === activeProgramId)
        const [extraData, activePW] = await Promise.all([
          missing.length > 0 ? supabase.from('program_workouts').select('id, name, day_number, week_number, program_id').in('id', missing).then((r) => r.data ?? []) : [],
          needActive ? supabase.from('program_workouts').select('id, name, day_number, week_number, program_id').eq('program_id', activeProgramId).order('day_number', { ascending: true }).then((r) => r.data ?? []) : null,
        ])
        let extraPW = extraData
        if (activePW) {
          setProgramWorkouts(activePW)
          extraPW = [...extraPW, ...activePW]
        }
        const needExercises = [...new Set(extraPW.map((pw) => pw.id))].filter((id) => !exerciseMap[id])
        if (needExercises.length > 0) Object.assign(exerciseMap, await fetchExercisesFor(needExercises))
        setWorkoutExercises(exerciseMap)
        setWorkoutNames(Object.fromEntries([...fetchedAllPW, ...extraPW].map((pw) => [pw.id, pw.name || `Day ${pw.day_number}`])))

        setProgressPhotos(photoRes.data ?? [])

        setClientGoal(clientRes.data?.goal ?? '')
        setClientLimitations(clientRes.data?.limitations ?? '')
        setCalorieTarget(clientRes.data?.calorie_target ?? '')
        setProteinTarget(clientRes.data?.protein_target_g ?? '')
        setCarbsTarget(clientRes.data?.carbs_target_g ?? '')
        setFatsTarget(clientRes.data?.fats_target_g ?? '')

        setFoodLogs(foodRes.data ?? [])

        setWaterTarget(clientRes.data?.water_target_ml ?? 2000)
        setWaterTargetInput(String(clientRes.data?.water_target_ml ?? 2000))
        setWaterLogs(waterRes.data ?? [])

        if (habitLogs) setHabitLogs(habitLogs)
      } catch (e) {
        console.error(e)
      } finally {
        setLoading(false)
      }
    }
    fetchAll()
    // user.id is stable for the session; reloading on it is not wanted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, reloadKey])

  useMessageEvent(READ, useCallback(({ clientId: id }) => { if (id === clientId) setUnreadMessages(0) }, [clientId]))
  // A reply sent from the Messages tab shows on Overview and Check-ins straight away.
  useMessageEvent(REPLIED, useCallback((ci) => {
    if (ci.client_id === clientId) setCheckins((prev) => prev.map((c) => (c.id === ci.id ? { ...c, coach_reply: ci.coach_reply, replied_at: ci.replied_at } : c)))
  }, [clientId]))

  // The next block starts the day after the current program's last planned day (or next
  // Monday when that has passed or there's no program).
  const nextBlockStart = (() => {
    const first = defaultStartDate(toLocalDateStr())
    if (!programAssignment?.start_date) return first
    const after = addDays(assignmentEndDate(programAssignment, programWorkouts), 1)
    return after > toLocalDateStr() ? after : first
  })()

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Mark size={40} className="text-ink animate-pulse" />
      </div>
    )
  }

  if (!client) {
    return (
      <Card>
        <EmptyState title="Client not found" body="They may have been removed, or the link is wrong." action={<Button onClick={() => navigate('/clients')}>Back to clients</Button>} />
      </Card>
    )
  }

  /* ---------------- Saves ---------------- */

  async function handleSaveReply(checkinId) {
    const current = checkins.find((c) => c.id === checkinId)
    const text = (replyDrafts[checkinId] ?? current?.coach_reply ?? '').trim()
    if (!text) return
    setSavingReplyId(checkinId)
    setReplyError(null)
    // Shared with the chat: writes only coach_reply and replied_at (the column GRANT).
    const { data, error } = await saveCheckinReply({ checkinId, text })
    setSavingReplyId(null)
    if (error) {
      setReplyError({ id: checkinId, message: error.message })
      return
    }
    setCheckins((prev) => prev.map((c) => (c.id === checkinId ? { ...c, ...data } : c)))
    setReplyDrafts((prev) => {
      const next = { ...prev }
      delete next[checkinId]
      return next
    })
    setEditingReplyId(null)
  }

  async function handleSaveNote(text) {
    if (!text.trim()) return false
    try {
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      const { data, error } = await supabase
        .from('pt_notes')
        .insert({ client_id: clientId, pt_id: currentUser.id, text: text.trim() })
        .select()
        .single()
      if (error) throw error
      setSavedNotes((prev) => [data, ...prev])
      return true
    } catch (e) {
      console.error(e)
      return false
    }
  }

  async function handleLogWeight(value) {
    const w = parseFloat(value)
    if (!w || w <= 0 || w > 500) return false
    try {
      // One weigh-in per day each, same as the client app: the coach's own entry for today
      // is replaced, not doubled. A client's own entry is left alone (the newest counts).
      const today = toLocalDateStr()
      const { data: { user } } = await supabase.auth.getUser()
      const existing = weightLogs.find((l) => l.logged_date === today && l.logged_by === user.id)
      const { data, error } = existing
        ? await supabase.from('body_weight_logs').update({ weight_kg: w }).eq('id', existing.id).select().single()
        : await supabase.from('body_weight_logs').insert({ client_id: clientId, logged_by: user.id, weight_kg: w, logged_date: today }).select().single()
      if (error) throw error
      setWeightLogs((prev) => [...prev.filter((l) => l.id !== data.id), data].sort((a, b) => (a.logged_date < b.logged_date ? -1 : 1)))
      return true
    } catch (e) {
      console.error(e)
      return false
    }
  }

  // Name, email and phone. Returns an error message, or null when saved.
  async function handleSaveDetails(fields) {
    const { data, error } = await supabase.from('clients').update(fields).eq('id', clientId).select().single()
    if (error) { console.error('Save details error:', error); return "Couldn't save those details. Try again." }
    setClient(data)
    return null
  }

  // Pause coaching until a day (or until the coach ends it: until = null), or end a pause
  // (until = false). Returns an error message, or null when saved.
  async function handlePause(until) {
    // Ending a break keeps its end day (today, if it ended early): that day counts as
    // activity, so the time away never shows as slipping (breakEnd in coach/lib.js).
    const today = toLocalDateStr()
    const fields = until === false
      ? { paused_at: null, pause_until: client.pause_until && client.pause_until <= today ? client.pause_until : today }
      : { paused_at: new Date().toISOString(), pause_until: until }
    const { data, error } = await supabase.from('clients').update(fields).eq('id', clientId).select().single()
    if (error) { console.error('Pause error:', error); return until === false ? "Couldn't end the break. Try again." : "Couldn't pause. Try again." }
    setClient(data)
    return null
  }

  // Archive (or restore) a client. Their history stays; their app shows coaching has ended.
  // Leaving clients: off your lists and their app locks, but nothing is deleted.
  async function archiveWithConfirm() {
    const first = firstName(client.full_name) || 'this client'
    if (!window.confirm(`Archive ${client.full_name}? ${first} drops off your lists and their app shows that coaching has ended. Everything they logged is kept, and you can restore them any time from Clients, Archived.\n\nOnly taking a break? Use Pause coaching instead.`)) return
    const err = await handleArchive(true)
    if (err) window.alert(err)
  }

  async function handleArchive(archive) {
    const { data, error } = await supabase.from('clients').update({ archived_at: archive ? new Date().toISOString() : null }).eq('id', clientId).select().single()
    if (error) { console.error('Archive error:', error); return archive ? "Couldn't archive. Try again." : "Couldn't restore. Try again." }
    setClient(data)
    return null
  }

  // Returns an error message, or null when saved.
  async function handleSaveGoal(goal) {
    const { error } = await supabase.from('clients').update({ goal }).eq('id', clientId)
    if (error) { console.error(error); return 'Could not save the goal. Try again.' }
    setClientGoal(goal)
    setClient((prev) => ({ ...prev, goal }))
    return null
  }

  async function handleSaveLimitations(limitations) {
    const { error } = await supabase.from('clients').update({ limitations }).eq('id', clientId)
    if (error) { console.error(error); return 'Could not save. Try again.' }
    setClientLimitations(limitations)
    return null
  }

  async function handleSaveNutritionTargets() {
    setSavingTargets(true)
    try {
      const fields = {
        calorie_target: parseInt(calorieTarget) || null,
        protein_target_g: parseInt(proteinTarget) || null,
        carbs_target_g: parseInt(carbsTarget) || null,
        fats_target_g: parseInt(fatsTarget) || null,
      }
      const { error } = await supabase.from('clients').update(fields).eq('id', clientId)
      if (error) throw error
      setClient((prev) => ({ ...prev, ...fields }))
      // The water target sits in the same form, so save it with the macros.
      if ((parseInt(waterTargetInput) || 2000) !== waterTarget) {
        const ok = await handleSaveWaterTarget()
        if (!ok) return false
      }
      return true
    } catch (e) {
      console.error(e)
      return false
    } finally {
      setSavingTargets(false)
    }
  }

  function handleCancelTargets() {
    setCalorieTarget(client.calorie_target ?? '')
    setProteinTarget(client.protein_target_g ?? '')
    setCarbsTarget(client.carbs_target_g ?? '')
    setFatsTarget(client.fats_target_g ?? '')
    setWaterTargetInput(String(waterTarget))
  }

  async function handleSaveWaterTarget() {
    try {
      const ml = parseInt(waterTargetInput) || 2000
      const { error } = await supabase.from('clients').update({ water_target_ml: ml }).eq('id', clientId)
      if (error) throw error
      setWaterTarget(ml)
      setWaterTargetInput(String(ml))
      return true
    } catch (e) {
      console.error(e)
      return false
    }
  }

  async function handleLogWater(amountMl) {
    if (!amountMl || amountMl <= 0) return false
    setSavingWater(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const { data: newLog, error } = await supabase
        .from('water_logs')
        .insert({ client_id: clientId, logged_by: user.id, amount_ml: amountMl, logged_date: toLocalDateStr() })
        .select()
        .single()
      if (error) throw error
      setWaterLogs((prev) => [newLog, ...prev])
      return true
    } catch (e) {
      console.error(e)
      return false
    } finally {
      setSavingWater(false)
    }
  }

  async function handleDeleteWaterLog(logId) {
    if (!window.confirm('Remove this water entry?')) return
    const { data, error } = await supabase.from('water_logs').delete().eq('id', logId).select('id')
    if (error || !data?.length) { console.error('Delete water error:', error); return }
    setWaterLogs((prev) => prev.filter((w) => w.id !== logId))
  }

  async function loadSessionSets(log) {
    if (sessionSetLogs[log.id]) return
    const { data } = await supabase
      .from('workout_set_logs')
      .select('id, set_number, reps_completed, weight_kg, exercise_id, logged_at, exercises!workout_set_logs_exercise_id_fkey(name), swapped_from:exercises!workout_set_logs_swapped_from_exercise_id_fkey(name), added_by_client')
      .eq('workout_log_id', log.id)
      .order('set_number', { ascending: true })
    setSessionSetLogs((prev) => ({ ...prev, [log.id]: data ?? [] }))
  }

  async function handleSelectWorkout(workout, targetDate) {
    if (!workout || !targetDate) return false
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const { data, error } = await supabase
        .from('scheduled_workouts')
        .insert({ client_id: clientId, program_workout_id: workout.id, scheduled_date: toLocalDateStr(targetDate), created_by: user.id })
        .select(SW_SELECT)
        .single()
      if (error) throw error
      setScheduledWorkouts((prev) => [...prev, enrichSW(data)])
      return true
    } catch (e) {
      console.error(e)
      return false
    }
  }

  // Returns an error message, or null when removed. A done session is never removed.
  async function handleRemoveScheduledWorkout(scheduledWorkoutId) {
    if (workoutLogs.some((l) => l.scheduled_workout_id === scheduledWorkoutId && l.completed)) return 'That session is done, so it stays on the calendar.'
    const { data, error } = await supabase.from('scheduled_workouts').delete().eq('id', scheduledWorkoutId).select('id')
    if (error || !data?.length) {
      console.error('Remove session error:', error)
      return "Couldn't remove that session. Try again."
    }
    setScheduledWorkouts((prev) => prev.filter((sw) => sw.id !== scheduledWorkoutId))
    return null
  }

  // Puts a plan on the schedule and into state. Returns { error, count }.
  async function schedulePlan(plan, userId) {
    const { data, error, count } = await insertPlannedSessions({ clientId, createdBy: userId, plan, select: SW_SELECT })
    if (data.length > 0) setScheduledWorkouts((prev) => [...prev, ...data.map(enrichSW)])
    return { error, count }
  }

  // Takes a program's upcoming, not done sessions off this client's calendar and out of
  // state (clearUpcoming, shared with the client app). A failed clear is only logged.
  async function clearOldSessions(programId, keep) {
    const { ids } = await clearUpcoming({ clientId, programId, keep })
    if (ids.length > 0) setScheduledWorkouts((prev) => prev.filter((sw) => !ids.includes(sw.id)))
  }

  // Every way of giving this client a block (Change, Line up, New block) goes through
  // assign_block: one database step that copies the source (or starts blank), starts it now
  // or lines it up when it starts after today, takes the current block's sessions off from
  // the switch and puts the new sessions on. Then the profile reloads. Returns { ok, id }.
  async function giveBlock({ sourceId, name = null, copy = false, startDate, trainingDays, weeks }) {
    if (!startDate || !(weeks > 0)) return { ok: false }
    const { data: days } = sourceId
      ? await supabase.from('program_workouts').select('id, name, day_number, week_number').eq('program_id', sourceId)
      : { data: [] }
    const plan = programPlan({ days: days ?? [], weeks, startDate, trainingDays })
    const { data, error } = await assignBlock({
      clientId, sourceId, name, copy, startDate, endDate: planEndDate(startDate, weeks), plan, days: days ?? [],
    })
    if (error || !data) return { ok: false }
    setBlocksKey((k) => k + 1)
    setReloadKey((k) => k + 1)
    return { ok: true, id: data.program_id, queued: data.queued }
  }

  // A new program for this client (NewBlockSheet, the only way to add or change one): built
  // new, a copy of their current one or a copy of one of the coach's programs; after the
  // current program or replacing it now.
  async function handleNewBlock({ name, sourceId, startDate, trainingDays, weeks, keepWeights = true }) {
    const res = await giveBlock({ sourceId, name, copy: true, startDate, trainingDays, weeks })
    // Copied from another client without their weights: the targets start empty.
    if (res.ok && !keepWeights) await clearProgramWeights(res.id)
    return res
  }

  // Back from building one of this client's programs in their profile. A program built from
  // scratch has no sessions on the calendar yet (it had no days when it was made), so when it
  // is their current or next program, has days, and nothing of it is on the calendar from
  // today, its sessions go on: on the days the client said they can train, else the usual
  // spread. Anything already on the calendar is left alone. Returns how many went on.
  async function handleBuilderClosed(programId) {
    setBlocksKey((k) => k + 1)
    setReloadKey((k) => k + 1)
    if (!programId) return 0
    try {
      const today = toLocalDateStr()
      const [{ data: rows }, { data: days }] = await Promise.all([
        supabase.from('program_assignments').select('id, program_id, start_date, end_date, is_active, queued').eq('client_id', clientId).eq('program_id', programId),
        supabase.from('program_workouts').select('id, name, day_number, week_number').eq('program_id', programId),
      ])
      const row = (rows ?? []).find((r) => r.is_active || r.queued)
      if (!row || !days?.length) return 0
      const { count: already } = await supabase.from('scheduled_workouts').select('id', { count: 'exact', head: true })
        .eq('client_id', clientId).in('program_workout_id', days.map((d) => d.id)).gte('scheduled_date', today)
      if (already > 0) return 0
      const n = daysPerWeek(days)
      const { data: intake } = await fetchIntake(clientId)
      const preferred = intake?.training_days?.length ? intake.training_days : null
      const trainingDays = preferred ? trainingDaysFor(n, preferred) : defaultTrainingDays(n)
      const from = row.start_date > today ? row.start_date : today
      const plan = programPlan({ days, weeks: assignmentWeeks(row, days), startDate: row.start_date, trainingDays }).filter((p) => p.scheduled_date >= from)
      const { data: { user: me } } = await supabase.auth.getUser()
      const { error, count } = await schedulePlan(plan, me.id)
      if (error) throw error
      setReloadKey((k) => k + 1)
      return count
    } catch (e) {
      console.error('Fill after build error:', e)
      return -1
    }
  }

  // Takes the lined-up block off, with its sessions from its start day on.
  async function handleUnqueueProgram(row) {
    const { error } = await supabase.from('program_assignments').update({ queued: false }).eq('id', row.id)
    if (error) { console.error('Remove next block error:', error); return false }
    const { ids } = await clearUpcoming({ clientId, programId: row.program_id, fromDate: row.start_date })
    if (ids.length > 0) setScheduledWorkouts((prev) => prev.filter((sw) => !ids.includes(sw.id)))
    setBlocksKey((k) => k + 1)
    return true
  }

  async function handleRemoveProgram() {
    if (!programAssignment) return false
    try {
      const { error } = await supabase.from('program_assignments').update({ is_active: false, ended_at: new Date().toISOString() }).eq('id', programAssignment.id)
      if (error) throw error
      await clearOldSessions(programAssignment.programs?.id ?? programAssignment.program_id)
      setBlocksKey((k) => k + 1)
      setProgramAssignment(null)
      setProgramWorkouts([])
      return true
    } catch (e) {
      console.error(e)
      return false
    }
  }

  // Puts the current block on the schedule on the chosen weekdays, from fromDate to the
  // block's end (laid out from the block's own start, so each week gets its own sessions).
  // Sessions already there are skipped. Returns { ok, count }.
  async function handleAutoSchedule(fromDate, trainingDays) {
    if (!fromDate || !programAssignment?.start_date || programWorkouts.length === 0) return { ok: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const plan = programPlan({ days: programWorkouts, weeks: assignmentWeeks(programAssignment, programWorkouts), startDate: programAssignment.start_date, trainingDays })
        .filter((p) => p.scheduled_date >= fromDate)
      const { error, count } = await schedulePlan(plan, user.id)
      if (error) throw error
      return { ok: true, count }
    } catch (e) {
      console.error(e)
      return { ok: false }
    }
  }

  // The current block's new start, length and training days (Edit on the Training tab).
  // Saves the dates, then lays the sessions from today on out again: upcoming ones that
  // don't fit the new plan come off, missing ones go on. Done sessions stay.
  // Returns { ok, scheduleFailed }.
  async function handleUpdateBlock({ startDate, weeks, trainingDays }) {
    if (!programAssignment || !startDate || !weeks) return { ok: false }
    const end_date = planEndDate(startDate, weeks)
    const { data, error } = await supabase.from('program_assignments').update({ start_date: startDate, end_date }).eq('id', programAssignment.id).select('id')
    if (error || !data?.length) { console.error('Edit block error:', error); return { ok: false } }
    setProgramAssignment((a) => ({ ...a, start_date: startDate, end_date }))
    setBlocksKey((k) => k + 1)
    const today = toLocalDateStr()
    const { data: { user: me } } = await supabase.auth.getUser()
    const plan = programPlan({ days: programWorkouts, weeks, startDate, trainingDays }).filter((p) => p.scheduled_date >= today)
    await clearOldSessions(programAssignment.programs?.id ?? programAssignment.program_id, plan)
    const { error: planError } = await schedulePlan(plan, me.id)
    return { ok: true, scheduleFailed: !!planError }
  }

  // Returns true when moved. Done sessions stay where they were done.
  async function handleMoveWorkout(scheduledWorkoutId, newDateStr) {
    const existing = scheduledWorkouts.find((sw) => sw.id === scheduledWorkoutId)
    if (!existing || existing.scheduled_date === newDateStr) return false
    if (workoutLogs.some((l) => l.scheduled_workout_id === scheduledWorkoutId && l.completed)) return false
    setScheduledWorkouts((prev) => prev.map((sw) => (sw.id === scheduledWorkoutId ? { ...sw, scheduled_date: newDateStr } : sw)))
    const { data, error } = await supabase.from('scheduled_workouts').update({ scheduled_date: newDateStr }).eq('id', scheduledWorkoutId).select('id')
    if (error || !data?.length) {
      console.error('Move session error:', error ?? 'no row changed')
      setScheduledWorkouts((prev) => prev.map((sw) => (sw.id === scheduledWorkoutId ? { ...sw, scheduled_date: existing.scheduled_date } : sw)))
      return false
    }
    return true
  }

  // Loads a few sessions' exercises again after the coach changes them (Progress grid).
  async function refreshExercises(pwIds) {
    if (!pwIds?.length) return
    const fresh = await fetchExercisesFor(pwIds)
    setWorkoutExercises((prev) => ({ ...prev, ...fresh }))
  }

  function openWorkout(sw, completedLog) {
    setSelectedCalendarDay({
      date: sw.scheduled_date,
      workout: {
        id: sw.id,
        program_workout_id: sw.program_workout_id ?? null,
        name: sw._displayName || sw.program_workouts?.name || sw.saved_workouts?.name || 'Workout',
        // That week of the block's sets, when the coach changed them for that week.
        exercises: exercisesForWeek(workoutExercises[sw.program_workout_id] ?? [], programWorkouts.some((pw) => pw.id === sw.program_workout_id) ? blockWeekOf(programAssignment?.start_date, sw.scheduled_date) : null),
        _isCustom: sw._isCustom,
        customContent: sw.saved_workouts?.content || null,
        completedLog: completedLog ?? null,
      },
    })
  }

  /* ---------------- View ---------------- */

  const paused = isPaused(client)
  const breakOver = pauseEnded(client)
  const since = breakEnd(client)
  const lastMessageAt = client?.user_id && latestMsg?.sender_id === client.user_id ? latestMsg.created_at : null
  const status = paused ? 'Paused' : clientStatus({ lastCheckIn: checkins[0]?.submitted_at, workoutLogs, scheduledWorkouts, since, lastMessageAt, lastAppDay })
  // Same reason line and ready messages as the dashboard's Needs you list.
  const slipping = (status === 'Drifting' || status === 'At Risk') && !client?.archived_at && !breakOver
  const slipInfo = { status, lastActive: lastActivity({ lastCheckIn: checkins[0]?.submitted_at, workoutLogs, since, lastMessageAt, lastAppDay }), missed: missedInARow({ scheduledWorkouts, workoutLogs, since }) }
  const awaiting = awaitingReply(checkins) ? 1 : 0
  const week = sessionsLast7(workoutLogs)
  const reply = {
    drafts: replyDrafts, setDrafts: setReplyDrafts, savingId: savingReplyId,
    editingId: editingReplyId, setEditingId: setEditingReplyId, error: replyError, onSave: handleSaveReply,
  }
  const tv = {
    calorieTarget, setCalorieTarget, proteinTarget, setProteinTarget, carbsTarget, setCarbsTarget,
    fatsTarget, setFatsTarget, waterTarget, waterTargetInput, setWaterTargetInput,
  }
  const targets = {
    calories: parseInt(calorieTarget) || 0, protein: parseInt(proteinTarget) || 0,
    carbs: parseInt(carbsTarget) || 0, fats: parseInt(fatsTarget) || 0, water: waterTarget,
  }
  const shared = {
    client, checkins, dailyCheckins, reply, onOpenTab: setActiveTab,
    onOpenDaily: () => { setCheckinsView('daily'); setActiveTab('checkins') }, weightLogs, onLogWeight: handleLogWeight,
    clientGoal, onSaveGoal: handleSaveGoal, clientLimitations, onSaveLimitations: handleSaveLimitations,
    savedNotes, onSaveNote: handleSaveNote, progressPhotos, habits, habitLogs,
    scheduledWorkouts, workoutLogs, onOpenWorkout: openWorkout, foodLogs, waterLogs, targets, limitations: clientLimitations,
  }

  return (
    <div className="pb-8">
      {/* Back to wherever they came from (Overview, Clients, Messages); straight in from a link goes to Clients. */}
      <button
        onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/clients'))}
        className="inline-flex items-center gap-1 -ml-1 h-9 pr-2 text-sm font-semibold text-muted hover:text-ink"
      >
        <ChevronLeft size={18} /> Back
      </button>

      {client.archived_at && (
        <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-surface-2 px-4 py-3">
          <p className="flex-1 text-[15px] text-ink">
            <span className="font-bold">Archived {formatDate(client.archived_at, { day: 'numeric', month: 'short', year: 'numeric' })}.</span>{' '}
            Their app shows coaching has ended. Everything they logged is kept.
            {restoreError && <span role="alert" className="block text-[13px] font-semibold text-bad mt-1">{restoreError}</span>}
          </p>
          <Button variant="secondary" size="sm" onClick={async () => setRestoreError(await handleArchive(false))}>Restore</Button>
        </div>
      )}

      {/* Header */}
      <div className="mt-2 flex flex-col md:flex-row md:items-start gap-4">
        <div ref={headerRef} className="flex items-start gap-3 md:gap-4 flex-1 min-w-0">
          <Avatar name={client.full_name} src={client.profile_photo_url} size={48} className="md:hidden" />
          <Avatar name={client.full_name} src={client.profile_photo_url} size={64} className="max-md:hidden" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-[28px] md:text-[40px] leading-none text-ink">{client.full_name}</h1>
              <Chip tone={STATUS[status].tone}>{STATUS[status].label}</Chip>
            </div>
            <GoalLine clientGoal={clientGoal} onSaveGoal={handleSaveGoal} />
            <p className="text-[13px] text-muted mt-0.5">
              {/* A phone keeps the two facts that change week to week; the program name is on
                  Training and the join month on a bigger screen. */}
              {checkins.length ? `Weekly check-in ${relativeDay(checkins[0].submitted_at).toLowerCase()}` : 'No weekly check-ins yet'}
              {' · '}{week} {week === 1 ? 'session' : 'sessions'} in 7 days
              <span className="max-md:hidden">
                {programAssignment?.programs?.name ? ` · ${programAssignment.programs.name}` : ''}
                {programAssignment?.programs?.name && startedByClient(programAssignment, client) ? `, started by ${firstName(client.full_name)} (on demand)` : ''}
                {status !== 'New' && <>{' · '}Joined {formatDate(client.created_at, { month: 'short', year: 'numeric' })}</>}
              </span>
              {!client.user_id && client.invite_sent_at ? ` · Invite sent ${formatDate(client.invite_sent_at, { day: 'numeric', month: 'short' })}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {client.user_id ? (
            <Button size="sm" onClick={() => setReplyOpen(true)}>
              <MessageSquare size={16} /> Message
              {unreadMessages > 0 && <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-tan text-on-tan text-xs tabular-nums">{unreadMessages}</span>}
            </Button>
          ) : !client.email ? (
            <Button variant="soft" size="sm" onClick={() => setEditOpen('details')}><Mail size={16} /> Add an email to invite</Button>
          ) : (
            <InviteButton client={client} header onSent={(at) => setClient((c) => ({ ...c, invite_sent_at: at }))} />
          )}
          <MoreMenu
            items={[
              client.phone && { icon: MessageCircle, label: 'Text', href: `sms:${client.phone.replace(/\s+/g, '')}` },
              client.email && { icon: Mail, label: 'Email', href: `mailto:${client.email}` },
              { icon: Pencil, label: 'Edit details', onClick: () => setEditOpen('details') },
              !client.archived_at && !paused && { icon: Pause, label: 'Pause coaching', onClick: () => setEditOpen('pause') },
              !client.archived_at && { icon: Archive, label: 'Archive client', onClick: archiveWithConfirm },
            ]}
          />
        </div>
      </div>

      {slipping && (
        <div className={`mt-4 flex items-center gap-3 rounded-[16px] px-4 py-3 ${status === 'At Risk' ? 'bg-bad-soft' : 'bg-warn-soft'}`}>
          <p className="flex-1 min-w-0 text-[15px] text-ink">
            <span className="font-bold">{STATUS[status].label}.</span> {nudgeReason(slipInfo)}. A quick message now is the best way to bring {firstName(client.full_name)} back.
          </p>
          <Button size="sm" onClick={() => setNudgeOpen(true)} className="shrink-0"><MessageCircleHeart size={16} /> Reach out</Button>
        </div>
      )}
      {paused && !client.archived_at && (
        <div className="mt-4 flex items-center gap-3 rounded-[16px] bg-surface-2 px-4 py-3">
          <p className="flex-1 min-w-0 text-[15px] text-ink">
            <span className="font-bold">On a break{client.pause_until ? ` until ${formatDate(client.pause_until, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}.</span>{' '}
            Their reminders are off and they're out of Needs you. {client.pause_until ? "When it ends, a welcome-back message is ready for you." : 'End the break when they\'re ready.'}
          </p>
          <Button variant="secondary" size="sm" onClick={() => handlePause(false)} className="shrink-0">End break</Button>
        </div>
      )}
      {breakOver && !client.archived_at && (
        <div className="mt-4 flex items-center gap-3 rounded-[16px] bg-accent-soft px-4 py-3">
          <p className="flex-1 min-w-0 text-[15px] text-ink">
            <span className="font-bold">Back from a break {relativeDay(client.pause_until).toLowerCase()}.</span> A welcome back now makes the restart easy.
          </p>
          <Button size="sm" onClick={() => setWelcomeOpen(true)} className="shrink-0"><Sun size={16} /> Welcome back</Button>
        </div>
      )}
      <NudgeSheet open={nudgeOpen} clients={[{ ...client, ...slipInfo }]} coachId={user?.id} onClose={() => setNudgeOpen(false)} />
      <NudgeSheet
        open={welcomeOpen}
        clients={[client]}
        coachId={user?.id}
        kind="welcome"
        reason={`Back from a break ${relativeDay(client.pause_until).toLowerCase()}.`}
        onClose={() => setWelcomeOpen(false)}
        onLogged={(rows) => { if (rows.length) handlePause(false) }}
      />

      {/* Tabs. On a phone they stay at the top while scrolling, with the client's name once the
          header has gone past. The row only fades at an edge when there is more that way. */}
      <div className="mt-4 md:mt-5 -mx-4 md:mx-0 px-4 md:px-0 max-md:sticky max-md:top-0 max-md:z-20 bg-bg">
        {compact && (
          <div className="md:hidden flex items-center gap-2.5 pt-2.5 pb-1">
            <Avatar name={client.full_name} src={client.profile_photo_url} size={28} />
            <p className="flex-1 min-w-0 text-[16px] font-bold text-ink truncate">{client.full_name}</p>
            {client.user_id && (
              <button onClick={() => setReplyOpen(true)} aria-label={`Message ${firstName(client.full_name)}`} className="w-9 h-9 rounded-full flex items-center justify-center text-ink hover:bg-surface-2"><MessageSquare size={18} /></button>
            )}
          </div>
        )}
        <TabRow tabs={TABS} active={activeTab === 'timeline' ? 'overview' : activeTab} awaiting={awaiting} onPick={setActiveTab} />
      </div>

      {activeTab === 'timeline' && (
        <button onClick={() => setActiveTab('overview')} className="mt-3 inline-flex items-center gap-1 -ml-1 h-9 pr-2 text-sm font-semibold text-muted hover:text-ink">
          <ChevronLeft size={18} /> Full history
        </button>
      )}
      <div key={activeTab} className="mt-4 md:mt-5 animate-[rise-in_320ms_cubic-bezier(.2,.8,.2,1)]">
        {activeTab === 'overview' && <OverviewTab {...shared} />}
        {activeTab === 'timeline' && (
          <TimelineTab
            client={client}
            coachId={user?.id}
            checkins={checkins}
            dailyCheckins={dailyCheckins}
            workoutLogs={workoutLogs}
            workoutNames={workoutNames}
            weightLogs={weightLogs}
            progressPhotos={progressPhotos}
            savedNotes={savedNotes}
          />
        )}
        {activeTab === 'checkins' && <CheckinsTab client={client} checkins={checkins} dailyCheckins={dailyCheckins} reply={reply} view={checkinsView} onViewChange={setCheckinsView} />}
        {activeTab === 'calendar' && (
          <CalendarTab
            openFill={!!location.state?.fill}
            client={client}
            programAssignment={programAssignment}
            programWorkouts={programWorkouts}
            scheduledWorkouts={scheduledWorkouts}
            workoutLogs={workoutLogs}
            checkins={checkins}
            weightLogs={weightLogs}
            progressPhotos={progressPhotos}
            foodLogs={foodLogs}
            targets={targets}
            allPrograms={allPrograms}
            allProgramWorkouts={allProgramWorkouts}
            workoutExercises={workoutExercises}
            onScheduleWorkout={handleSelectWorkout}
            onRemoveScheduled={handleRemoveScheduledWorkout}
            onMoveWorkout={handleMoveWorkout}
            onOpenWorkout={openWorkout}
            onAutoSchedule={handleAutoSchedule}
            onOpenTab={setActiveTab}
            habits={habits}
            coachId={user?.id}
            tv={tv}
            onHabitAdded={(h) => setHabits((prev) => [...prev, h])}
          />
        )}
        {activeTab === 'training' && (
          <TrainingTab
            client={client}
            programAssignment={programAssignment}
            programWorkouts={programWorkouts}
            allPrograms={allPrograms}
            allProgramWorkouts={allProgramWorkouts}
            workoutExercises={workoutExercises}
            workoutNames={workoutNames}
            scheduledWorkouts={scheduledWorkouts}
            workoutLogs={workoutLogs}
            personalBests={personalBests}
            sessionSetLogs={sessionSetLogs}
            loadSessionSets={loadSessionSets}
            onOpenWorkout={openWorkout}
            onScheduleWorkout={handleSelectWorkout}
            onRemoveScheduled={handleRemoveScheduledWorkout}
            onRemoveProgram={handleRemoveProgram}
            onUpdateBlock={handleUpdateBlock}
            onRefreshExercises={refreshExercises}
            assignOpen={assignOpen}
            setAssignOpen={setAssignOpen}
            blocksKey={blocksKey}
            onNewBlock={handleNewBlock}
            onBuilderClosed={handleBuilderClosed}
            coachId={user?.id}
            onUnqueueProgram={handleUnqueueProgram}
            nextBlockStart={nextBlockStart}
          />
        )}
        {activeTab === 'nutrition' && (
          <NutritionTab
            clientFirst={client.full_name.split(' ')[0]}
            clientId={client.id}
            onApp={!!client.user_id}
            foodLogs={foodLogs}
            waterLogs={waterLogs}
            tv={tv}
            mealPlan={mealPlan}
            onSaveTargets={handleSaveNutritionTargets}
            onCancelTargets={handleCancelTargets}
            savingTargets={savingTargets}
            onLogWater={handleLogWater}
            onDeleteWater={handleDeleteWaterLog}
            savingWater={savingWater}
          />
        )}
      </div>

      <EditDetailsSheet open={!!editOpen} startPausing={editOpen === 'pause'} onClose={() => setEditOpen(false)} client={client} onSave={handleSaveDetails} onPause={handlePause} />
      {replyOpen && (
        <ReplySheet
          client={client}
          checkinId={awaitingReply(checkins)?.id ?? null}
          userId={user?.id}
          onClose={() => setReplyOpen(false)}
          onOpenMessages={() => navigate(`/messages/${client.id}`)}
        />
      )}

      <WorkoutSheet
        selectedDay={selectedCalendarDay}
        clientId={clientId}
        onClose={() => setSelectedCalendarDay(null)}
        onWorkoutDone={(newLog) => { if (newLog) setWorkoutLogs((prev) => [newLog, ...prev]) }}
        onMove={handleMoveWorkout}
        onRemove={handleRemoveScheduledWorkout}
        onStartLogging={(workout, date) => {
          setSelectedCalendarDay(null)
          setCoachLogging({
            sw: { id: workout.id, program_workout_id: workout.program_workout_id, scheduled_date: date, program_workouts: { name: workout.name } },
            exercises: workout.exercises ?? [],
          })
        }}
      />
      {/* Logging a session for the client: their own logging screen, so the rules and the
          numbers are the same as in their app. It stays on its planned day. */}
      {coachLogging && (
        <Suspense fallback={null}>
          <WorkoutLogging
            scheduledWorkout={coachLogging.sw}
            existingLog={null}
            exercises={coachLogging.exercises}
            client={client}
            moveToDoneDay={false}
            logDate={coachLogging.sw.scheduled_date}
            onBack={() => setCoachLogging(null)}
            onComplete={() => { setCoachLogging(null); setReloadKey((k) => k + 1) }}
          />
        </Suspense>
      )}
    </div>
  )
}

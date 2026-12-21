// The client app (PWA). This file loads the client's data, holds it in one place and
// shows the tabs: Home, Training, Nutrition, Progress and (with a coach) Messages. Each
// tab lives in src/client/.
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Home, Dumbbell, Utensils, TrendingUp, MessageCircle } from 'lucide-react'
import { supabase } from './supabase'
import { Button, TabBar, SideRail, Avatar, StatusBarCover } from './ui'
import { formatDateLabel, toLocalDateStr, addDays } from './client/dates'
import { completedKeys, workoutName, sessionsThisWeek, weekStreak, coachPlanTargets, isDone } from './client/metrics'
import RemoveFromWeek from './client/RemoveFromWeek'
import HomeGymStep from './client/HomeGymStep'
import {
  fetchScheduled, fetchExercisesFor, fetchWorkoutLogs, fetchFoodLogs, fetchWeightLogs,
  fetchStrength, fetchResources, fetchByClient, fetchAssignment, fetchOnDemand, fetchCoachName, fetchCoachPhoto, fetchDailyCheckins, FOOD_DAYS,
  fetchClientRow, readClientHint, writeClientHint, fetchWaterLogs, fetchCoachMealPlan,
} from './client/data'
import { fetchUnreadCounts, unseenReplyCount, markConversationOpened } from './lib/messages'
import { saveAiWorkout, saveAiMeal } from './client/aiSaves'
import { Loading, Toast } from './client/common'
import AIChat from './client/AIChat'
import WorkoutPreview from './client/WorkoutPreview'
import SessionSummary from './client/SessionSummary'
import WorkoutLogging, { WorkoutComplete } from './client/WorkoutLogging'
import HomeTab from './client/HomeTab'
import TrainTab from './client/TrainTab'
import FoodTab from './client/FoodTab'
import ProgressTab from './client/ProgressTab'
import MessagesTab from './client/MessagesTab'
import ProfileSheet from './client/ProfileSheet'
import ResourcesPage from './client/ResourcesPage'
import { exercisesForWeek } from './lib/setTargets.js'
import { applySwap } from './lib/swaps.js'
import { useSessionChanges } from './lib/sessionChanges.js'
import { blockWeekOf } from './lib/schedule.js'

const EMPTY = []

// Phones often reload a web app that was in the background. These keep the client where
// they were: the workout they had open (12 hours max) and the tab they were on.
// Storage can be blocked, so every call is guarded and the app works without it.
const ACTIVE_KEY = 'unfnshd-active-workout'
const TAB_KEY = 'unfnshd-tab'
function saveActiveWorkout(clientId, sw) {
  try {
    if (sw) localStorage.setItem(ACTIVE_KEY, JSON.stringify({ clientId, sw, at: Date.now() }))
    else localStorage.removeItem(ACTIVE_KEY)
  } catch { /* storage unavailable */ }
}
function readActiveWorkout(clientId) {
  try {
    const v = JSON.parse(localStorage.getItem(ACTIVE_KEY))
    if (v?.clientId === clientId && v.sw?.id && Date.now() - v.at < 12 * 3600 * 1000) return v.sw
  } catch { /* storage unavailable */ }
  return null
}
// A tab in the address (?tab=train, from a notification) wins, then the last tab used.
function readTab() {
  const fromLink = new URLSearchParams(window.location.search).get('tab')
  if (fromLink && ['home', 'train', 'food', 'progress', 'messages'].includes(fromLink)) {
    window.history.replaceState(null, '', window.location.pathname)
    return fromLink
  }
  try { return sessionStorage.getItem(TAB_KEY) || 'home' } catch { return 'home' }
}

const TABS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'train', label: 'Training', icon: Dumbbell },
  { id: 'food', label: 'Nutrition', icon: Utensils },
  { id: 'progress', label: 'Progress', icon: TrendingUp },
  { id: 'messages', label: 'Messages', icon: MessageCircle, coachOnly: true },
]

export default function ClientApp() {
  const [loading, setLoading] = useState(true)
  const [client, setClient] = useState(null)
  const [assignment, setAssignment] = useState(null)
  const [nextStart, setNextStart] = useState(null) // start day of a block lined up next
  const [programWorkouts, setProgramWorkouts] = useState([])
  const [allProgramExercises, setAllProgramExercises] = useState({})
  const [scheduledWorkouts, setScheduledWorkouts] = useState([])
  const [workoutExercises, setWorkoutExercises] = useState({})
  const [workoutLogs, setWorkoutLogs] = useState([])
  const [completedIds, setCompletedIds] = useState(new Set())
  const [foodLogs, setFoodLogs] = useState([])
  const [resources, setResources] = useState([])
  const [savedWorkouts, setSavedWorkouts] = useState([])
  const [savedMeals, setSavedMeals] = useState([])
  const [checkins, setCheckins] = useState([])
  const [progressPhotos, setProgressPhotos] = useState([])
  const [weightLogs, setWeightLogs] = useState([])
  const [strength, setStrength] = useState({ personalBests: [], heavySets: [] })
  const [nutritionTargets, setNutritionTargets] = useState({ calories: 0, protein: 0, carbs: 0, fats: 0 })
  const [coachMealPlan, setCoachMealPlan] = useState(null)
  const [onDemand, setOnDemand] = useState({ workouts: [], programs: [], exercises: {} })
  const [coachName, setCoachName] = useState(null)
  const [coachPhoto, setCoachPhoto] = useState(null)
  const [userId, setUserId] = useState(null)
  const [dailyCheckins, setDailyCheckins] = useState([])
  // Messages tab badge: unread coach messages plus check-in replies since Messages was last opened.
  const [unreadMessages, setUnreadMessages] = useState(0)
  const [unseenReplies, setUnseenReplies] = useState(0)

  // Navigation
  const [tab, setTab] = useState(readTab)
  const [trainView, setTrainView] = useState('workouts')
  const [foodView, setFoodView] = useState('log')
  const [addFoodOpen, setAddFoodOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [resourcesOpen, setResourcesOpen] = useState(false)
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)

  // Workout flow
  const [previewWorkout, setPreviewWorkout] = useState(null)
  const [summaryWorkout, setSummaryWorkout] = useState(null) // a done session's overview
  const [loggingWorkout, setLoggingWorkout] = useState(null)
  const [workoutCompleteData, setWorkoutCompleteData] = useState(null)

  // AI helper
  const [aiMode, setAiMode] = useState(null) // 'workout' | 'nutrition'
  // Water rows per day, shared by the Home tile and the Nutrition water card so both show
  // the same number. Today's comes with everything else when the app opens.
  const [waterByDate, setWaterByDate] = useState({})
  // A failed first load (no signal) is not the same as an account with no client record.
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    async function init() {
      // The session is already on the phone, so no network round trip is needed here.
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (!user) { setLoading(false); return }
      // Everything else at once rather than one after another.
      const loadAll = (id, ptId) => {
        const scheduledWithExercises = fetchScheduled(id).then(async (sw) => {
          const pwIds = [...new Set(sw.map((s) => s.program_workout_id).filter(Boolean))]
          return { sw, ex: pwIds.length > 0 ? await fetchExercisesFor(pwIds) : {} }
        })
        return Promise.all([
          fetchAssignment(id),
          scheduledWithExercises,
          fetchWorkoutLogs(id),
          fetchFoodLogs(id),
          fetchResources(ptId),
          fetchByClient('saved_workouts', id, 'created_at'),
          fetchByClient('saved_meals', id, 'created_at'),
          fetchByClient('checkins', id, 'submitted_at'),
          fetchByClient('progress_photos', id, 'taken_date'),
          fetchWeightLogs(id),
          fetchStrength(id),
          fetchCoachName(ptId),
          fetchDailyCheckins(id),
          ptId ? fetchUnreadCounts({ readerId: user.id, clientId: id }) : {},
          fetchWaterLogs(id, toLocalDateStr()),
          fetchCoachMealPlan(id, ptId),
        ])
      }
      // On a return visit the client id is already known, so the rest starts loading
      // alongside the client record. It is only used if the record agrees.
      const hint = readClientHint(user.id)
      const early = hint ? loadAll(hint.id, hint.pt_id) : null
      if (early) early.catch(() => {}) // a failure here is handled where it is used

      const { data: clientRow, error: clientError } = await fetchClientRow(user.id)
      if (clientError) { console.error('Client load error:', clientError); setLoadFailed(true); setLoading(false); return }
      if (!clientRow) { setLoading(false); return }
      // Archived by their coach: only the "coaching has ended" screen, nothing else loads.
      if (clientRow.archived_at) {
        setClient(clientRow)
        setCoachName(await fetchCoachName(clientRow.pt_id))
        setLoading(false)
        return
      }
      setClient(clientRow)
      setUserId(user.id)
      if (!clientRow.pt_id) setTab((t) => (t === 'messages' ? 'home' : t))
      const id = clientRow.id
      const hintOk = hint && hint.id === id && (hint.pt_id ?? null) === (clientRow.pt_id ?? null)
      writeClientHint(user.id, clientRow)

      // The on-demand library (or, with a coach, their Workouts) is only for the lists, so the
      // app opens without waiting for it and the lists fill in when it arrives.
      fetchOnDemand({ coachId: clientRow.pt_id ?? null, browse: !clientRow.pt_id || !!clientRow.can_browse_programs }).then(setOnDemand)
      const [asgn, sched, logs, food, res, savedW, savedM, ci, photos, weights, str, coach, daily, unread, water, mealPlan] = await (hintOk ? early : loadAll(id, clientRow.pt_id))
      setAssignment(asgn.assignment)
      setNextStart(asgn.nextStart ?? null)
      setProgramWorkouts(asgn.programWorkouts)
      setAllProgramExercises(asgn.exercises)
      setScheduledWorkouts(sched.sw)
      setWorkoutExercises(sched.ex)
      // Back into the workout they had open, unless it has been saved since.
      const active = readActiveWorkout(id)
      if (active && !logs.some((l) => l.scheduled_workout_id === active.id && l.completed)) setLoggingWorkout(active)
      setDailyCheckins(daily)
      if (water) setWaterByDate({ [toLocalDateStr()]: water })
      setUnreadMessages(unread[id] || 0)
      setUnseenReplies(clientRow.pt_id ? unseenReplyCount(ci, id) : 0)
      setCoachName(coach)
      setWorkoutLogs(logs)
      setCompletedIds(completedKeys(logs))
      setFoodLogs(food)
      setResources(res)
      setSavedWorkouts(savedW)
      setSavedMeals(savedM)
      setCheckins(ci)
      setProgressPhotos(photos)
      setWeightLogs(weights)
      setStrength(str)
      setCoachMealPlan(mealPlan)
      // The targets on the client's record are the ones the coach sees and edits, so they win;
      // the coach's meal plan fills in only when no target is set.
      const fromPlan = coachPlanTargets(mealPlan)
      setNutritionTargets(clientRow.calorie_target ? {
        calories: clientRow.calorie_target || 0,
        protein: clientRow.protein_target_g || 0,
        carbs: clientRow.carbs_target_g || 0,
        fats: clientRow.fats_target_g || 0,
      } : fromPlan || { calories: 0, protein: 0, carbs: 0, fats: 0 })
      setLoading(false)
    }
    init()
  }, [])

  // New coach messages show on the Messages badge while the app is open, and coming back
  // to the app re-checks messages and check-in replies.
  const tabRef = useRef(tab)
  useEffect(() => { tabRef.current = tab }, [tab])
  // Their coach's photo, once the client record is in (Messages and Profile show it).
  const coachId = client?.pt_id ?? null
  useEffect(() => {
    if (!coachId) return
    let live = true
    fetchCoachPhoto(coachId).then((url) => { if (live) setCoachPhoto(url) })
    return () => { live = false }
  }, [coachId])
  useEffect(() => {
    if (!client?.id || !client.pt_id || !userId) return
    const id = client.id
    const channel = supabase
      .channel(`client-badge-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'coach_messages', filter: `client_id=eq.${id}` }, (payload) => {
        if (payload.new?.sender_id !== userId && tabRef.current !== 'messages') setUnreadMessages((n) => n + 1)
      })
      .subscribe()
    async function refresh() {
      if (document.visibilityState !== 'visible' || tabRef.current === 'messages') return
      const [u, ci] = await Promise.all([fetchUnreadCounts({ readerId: userId, clientId: id }), fetchByClient('checkins', id, 'submitted_at')])
      setUnreadMessages(u[id] || 0)
      setCheckins(ci)
      setUnseenReplies(unseenReplyCount(ci, id))
    }
    document.addEventListener('visibilitychange', refresh)
    return () => { supabase.removeChannel(channel); document.removeEventListener('visibilitychange', refresh) }
  }, [client?.id, client?.pt_id, userId])

  // A short message near the bottom. Pass { action: { label, onClick }, ms } for an Undo.
  const showToast = useCallback((message, opts = {}) => {
    clearTimeout(toastTimer.current)
    const action = opts.action
      ? { label: opts.action.label, onClick: () => { clearTimeout(toastTimer.current); setToast(null); opts.action.onClick() } }
      : null
    setToast({ message, action })
    toastTimer.current = setTimeout(() => setToast(null), opts.ms || (action ? 5000 : 2500))
  }, [])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  // Exercises for any program day: what was loaded for the schedule, falling back to the
  // whole program, so a day scheduled after the app opened still shows its exercises.
  const exerciseMap = useMemo(
    () => ({ ...onDemand.exercises, ...allProgramExercises, ...workoutExercises }),
    [onDemand.exercises, allProgramExercises, workoutExercises],
  )
  // A session's exercises with that week of the block's sets (the coach can change sets week
  // by week). Kept stable while the session is open.
  const assignStart = assignment?.start_date ?? null
  // The week counts from the block the session belongs to: the current one, or the block
  // lined up next for a session on or after its start day (before the hourly switch).
  const weekOf = (sw) => {
    if (programWorkouts.some((pw) => pw.id === sw.program_workout_id)) return blockWeekOf(assignStart, sw.scheduled_date)
    if (nextStart && sw.scheduled_date >= nextStart) return blockWeekOf(nextStart, sw.scheduled_date)
    return null
  }
  const weekExercises = (sw) => (sw ? exercisesForWeek(exerciseMap[sw.program_workout_id] ?? EMPTY, weekOf(sw)) : EMPTY)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loggingExercises = useMemo(() => weekExercises(loggingWorkout), [loggingWorkout, exerciseMap, assignStart, nextStart, programWorkouts])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const previewBase = useMemo(() => weekExercises(previewWorkout), [previewWorkout, exerciseMap, assignStart, nextStart, programWorkouts])
  // The coach's changes to that one session show in the preview too.
  const { changes: previewChanges } = useSessionChanges(previewWorkout?.id ?? null)
  const previewExercises = useMemo(() => previewBase.map((ex) => applySwap(ex, previewChanges[ex.id] || null)), [previewBase, previewChanges])

  const clientId = client?.id
  // After the client starts or stops a program.
  const reloadAssignment = useCallback(async () => {
    if (!clientId) return
    const asgn = await fetchAssignment(clientId)
    setAssignment(asgn.assignment)
    setNextStart(asgn.nextStart ?? null)
    setProgramWorkouts(asgn.programWorkouts)
    setAllProgramExercises(asgn.exercises)
  }, [clientId])

  const reloadScheduledWorkouts = useCallback(async () => {
    if (!clientId) return
    const sw = await fetchScheduled(clientId)
    setScheduledWorkouts(sw)
    const missing = [...new Set(sw.map((s) => s.program_workout_id).filter(Boolean))].filter((id) => !exerciseMap[id])
    if (missing.length > 0) {
      const more = await fetchExercisesFor(missing)
      setWorkoutExercises((prev) => ({ ...prev, ...more }))
    }
  }, [clientId, exerciseMap])

  const loadWater = useCallback(async (date) => {
    if (!clientId) return
    const rows = await fetchWaterLogs(clientId, date)
    if (rows) setWaterByDate((prev) => ({ ...prev, [date]: rows }))
  }, [clientId])
  const setWaterFor = useCallback((date, update) => {
    setWaterByDate((prev) => ({ ...prev, [date]: update(prev[date] ?? []) }))
  }, [])

  // The last 90 days, plus the day being looked at when it's older than that.
  const refreshFoodLogs = useCallback(async (day) => {
    if (!clientId) return
    const oldest = addDays(toLocalDateStr(), -(FOOD_DAYS - 1))
    const [recent, older] = await Promise.all([
      fetchFoodLogs(clientId),
      day && day < oldest ? fetchFoodLogs(clientId, { from: day, to: day }) : [],
    ])
    setFoodLogs([...recent, ...older])
  }, [clientId])

  // A done session opens its summary (Edit stats from there, never logged again); others
  // open the preview.
  function openWorkout(sw) {
    const existing = sw?.id ? workoutLogs.find((l) => l.scheduled_workout_id === sw.id && l.completed) ?? null : null
    if (existing) setSummaryWorkout({ ...sw, _existingLog: existing })
    else setPreviewWorkout({ ...sw, _existingLog: null })
  }

  // Starting a session planned for a later day moves it to today first, so the week ring,
  // the calendar and the streak all agree on when it was done.
  async function beginSession(sw) {
    let next = { ...sw, _existingLog: null }
    const today = toLocalDateStr()
    if (sw?.id && sw.scheduled_date > today) {
      const { data, error } = await supabase.from('scheduled_workouts').update({ scheduled_date: today }).eq('id', sw.id).select('id')
      if (error || !data?.length) console.error('Move early session error:', error ?? 'no row changed')
      else { next = { ...next, scheduled_date: today }; reloadScheduledWorkouts() }
    }
    setLoggingWorkout(next)
  }

  function openWorkoutAI() {
    setAiMode('workout')
  }

  // Leaving a session that "Start now" put on today just for this, with nothing ticked,
  // takes it off the calendar again so browsing a program never leaves extra sessions.
  async function leaveWorkout(sw, opts) {
    setLoggingWorkout(null)
    if (!sw?._createdNow || sw._existingLog || opts?.keptDraft !== false) return
    const { error } = await supabase.from('scheduled_workouts').delete().eq('id', sw.id)
    if (error) console.error('Remove unstarted workout error:', error)
    reloadScheduledWorkouts()
  }

  // A session the client put in their own week, not done yet, can come off it again.
  // Sessions the coach planned stay (the database refuses those too).
  function canRemoveFromWeek(sw) {
    return !!sw?.id && !!client?.user_id && sw.created_by === client.user_id && !isDone(sw, completedIds)
  }
  async function removeFromWeek(sw) {
    const { error } = await supabase.from('scheduled_workouts').delete().eq('id', sw.id).eq('created_by', client.user_id)
    if (error) { showToast("Couldn't remove that. Try again."); return false }
    setPreviewWorkout(null)
    await reloadScheduledWorkouts()
    showToast('Removed from your week')
    return true
  }

  // Called only after the session is confirmed saved.
  async function handleWorkoutDone(key, stats) {
    setCompletedIds((prev) => new Set([...prev, key]))
    setLoggingWorkout(null)
    if (stats.edited) showToast('Session updated')
    else setWorkoutCompleteData(stats)
    // Refresh so Home, Train and Progress all count the new session and any new bests.
    // The schedule too: a session done on another day has moved to that day.
    const [logs, str] = await Promise.all([fetchWorkoutLogs(client.id), fetchStrength(client.id), reloadScheduledWorkouts()])
    setWorkoutLogs(logs)
    setCompletedIds((prev) => new Set([...prev, ...completedKeys(logs)]))
    setStrength(str)
  }

  async function handleSaveWorkout(content) {
    const { data, error, notice } = await saveAiWorkout(client, content)
    if (!data) { showToast(error, { ms: 5000 }); return }
    setSavedWorkouts((prev) => [data, ...prev])
    setAiMode(null)
    setTab('train')
    setTrainView('workouts')
    showToast(notice || 'Workout saved', notice ? { ms: 6000 } : undefined)
  }

  async function handleSaveMeal(content) {
    const { data, error } = await saveAiMeal(client, content)
    if (!data) { showToast(error, { ms: 5000 }); return }
    setSavedMeals((prev) => [data, ...prev])
    setAiMode(null)
    setTab('food')
    setFoodView('saved')
    showToast('Meal saved')
  }

  // Remember the open workout and tab so a reload puts the client back where they were.
  useEffect(() => {
    if (loading || !client?.id) return
    saveActiveWorkout(client.id, loggingWorkout && !loggingWorkout._existingLog ? loggingWorkout : null)
  }, [loading, client?.id, loggingWorkout])

  function goTab(id) {
    setTab(id)
    try { sessionStorage.setItem(TAB_KEY, id) } catch { /* storage unavailable */ }
    // Opening Messages marks the thread read (useThread) and the check-in replies seen, so
    // the badge clears.
    if (id === 'messages') {
      setUnreadMessages(0)
      setUnseenReplies(0)
      if (client?.id) markConversationOpened(client.id)
    }
    window.scrollTo(0, 0)
  }

  if (loading) return <Loading full />

  if (!client) return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-6">
      <div className="text-center max-w-sm w-full">
        {loadFailed ? (
          <>
            <p className="font-display text-[28px] text-ink">Couldn't load</p>
            <p className="text-muted mt-1">Check your signal and try again.</p>
            <Button size="lg" block className="mt-6" onClick={() => window.location.reload()}>Try again</Button>
          </>
        ) : (
          <>
            <p className="font-display text-[28px] text-ink">Account not linked</p>
            <p className="text-muted mt-1">This login isn't linked to a client yet. Sign out and sign in with the email your coach invited, or ask them for a new invite link.</p>
          </>
        )}
        <Button variant="secondary" size="lg" block className="mt-3" onClick={async () => { await supabase.auth.signOut(); window.location.href = '/login' }}>Sign out</Button>
      </div>
    </div>
  )

  if (client.archived_at) return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-6">
      <div className="text-center max-w-sm w-full">
        <p className="font-display text-[28px] text-ink">Your coaching has ended</p>
        <p className="text-muted mt-2">
          Everything you logged is saved. If you're coming back, ask {coachName || 'your coach'} to restore your account and you'll pick up right where you left off.
        </p>
        <Button variant="secondary" size="lg" block className="mt-6" onClick={async () => { await supabase.auth.signOut(); window.location.href = '/login' }}>Sign out</Button>
      </div>
    </div>
  )

  const shared = { client, scheduledWorkouts, completedIds, workoutLogs, workoutExercises: exerciseMap, showToast }

  let overlay = null
  if (aiMode === 'workout') {
    overlay = <AIChat context="Build a workout" placeholder="For example: a 45 minute upper body workout with dumbbells only" mode="workout" onClose={() => setAiMode(null)} onSave={handleSaveWorkout} saveLabel="Save workout" />
  } else if (aiMode === 'nutrition') {
    overlay = <AIChat context="Meal ideas" placeholder="For example: a high protein breakfast under 500 calories" mode="nutrition" onClose={() => setAiMode(null)} onSave={handleSaveMeal} saveLabel="Save meal" />
  } else if (workoutCompleteData) {
    overlay = (
      <WorkoutComplete
        workoutName={workoutCompleteData.workoutName}
        stats={workoutCompleteData}
        week={sessionsThisWeek(scheduledWorkouts, completedIds)}
        streak={weekStreak(workoutLogs)}
        coachName={coachName}
        hasCoach={!!client.pt_id}
        onDone={() => { setWorkoutCompleteData(null); setLoggingWorkout(null); goTab('home') }}
      />
    )
  } else if (summaryWorkout) {
    overlay = (
      <SessionSummary
        sw={summaryWorkout}
        log={summaryWorkout._existingLog}
        client={client}
        eyebrow={summaryWorkout.scheduled_date ? formatDateLabel(summaryWorkout.scheduled_date) : ''}
        title={workoutName(summaryWorkout)}
        onBack={() => setSummaryWorkout(null)}
        onEdit={() => { setLoggingWorkout(summaryWorkout); setSummaryWorkout(null) }}
      />
    )
  } else if (loggingWorkout) {
    overlay = (
      <WorkoutLogging
        scheduledWorkout={loggingWorkout}
        existingLog={loggingWorkout._existingLog ?? null}
        exercises={loggingExercises}
        client={client}
        restAlerts
        onBack={(opts) => leaveWorkout(loggingWorkout, opts)}
        onComplete={handleWorkoutDone}
      />
    )
  } else if (previewWorkout) {
    overlay = (
      <WorkoutPreview
        eyebrow={previewWorkout.scheduled_date ? formatDateLabel(previewWorkout.scheduled_date) : ''}
        title={workoutName(previewWorkout)}
        exercises={previewExercises}
        customContent={previewWorkout._isCustom || !previewWorkout.program_workout_id ? (previewWorkout._customWorkout?.content || previewWorkout.saved_workouts?.content || '') : null}
        onBack={() => setPreviewWorkout(null)}
        footer={(
          <div className="space-y-2">
            <Button size="lg" block onClick={() => { beginSession(previewWorkout); setPreviewWorkout(null) }}><Dumbbell size={20} /> Start workout</Button>
            {canRemoveFromWeek(previewWorkout) && <RemoveFromWeek name={workoutName(previewWorkout)} onRemove={() => removeFromWeek(previewWorkout)} />}
          </div>
        )}
      />
    )
  } else if (resourcesOpen) {
    overlay = <ResourcesPage resources={resources} onBack={() => setResourcesOpen(false)} />
  }

  const navItems = TABS.filter((t) => !t.coachOnly || client.pt_id).map(({ id, label, icon }) => ({
    key: id, label, icon, active: tab === id, onClick: () => goTab(id),
    badge: id === 'messages' && tab !== id ? unreadMessages + unseenReplies : 0,
  }))

  return (
    <div className="min-h-screen bg-bg">
      <StatusBarCover />
      {/* Redone tabs use the full desktop width; the others stay phone width until they're redone. */}
      <main className={`max-w-[480px] mx-auto pb-[calc(var(--tabbar-space)+24px)] md:pb-12 ${['home', 'train', 'food', 'progress'].includes(tab) ? 'md:max-w-[calc(720px+var(--rail-space))] lg:max-w-[1180px] md:pl-[var(--rail-space)]' : tab === 'messages' ? 'lg:max-w-[1180px] lg:pl-[var(--rail-space)]' : ''}`}>
        {tab === 'home' && (
          <HomeTab
            {...shared}
            setCheckins={setCheckins}
            checkins={checkins}
            dailyCheckins={dailyCheckins}
            setDailyCheckins={setDailyCheckins}
            assignment={assignment}
            foodLogs={foodLogs}
            nutritionTargets={nutritionTargets}
            coachName={coachName}
            onOpenWorkout={openWorkout}
            onStartWorkout={beginSession}
            onOpenProfile={() => setProfileOpen(true)}
            waterLogs={waterByDate[toLocalDateStr()]}
            setWaterLogs={(update) => setWaterFor(toLocalDateStr(), update)}
            setFoodLogs={setFoodLogs}
            refreshFoodLogs={refreshFoodLogs}
            weightLogs={weightLogs}
            strength={strength}
            programWorkouts={programWorkouts}
            onGoTab={goTab}
          />
        )}
        {tab === 'train' && (
          <TrainTab
            {...shared}
            view={trainView}
            setView={setTrainView}
            assignment={assignment}
            programWorkouts={programWorkouts}
            savedWorkouts={savedWorkouts}
            onDemand={onDemand}
            reloadScheduledWorkouts={reloadScheduledWorkouts}
            reloadAssignment={reloadAssignment}
            onOpenWorkout={openWorkout}
            onStartWorkout={beginSession}
            onBuildWorkout={openWorkoutAI}
          />
        )}
        {tab === 'food' && (
          <FoodTab
            client={client}
            setClient={setClient}
            showToast={showToast}
            foodLogs={foodLogs}
            setFoodLogs={setFoodLogs}
            refreshFoodLogs={refreshFoodLogs}
            savedMeals={savedMeals}
            setSavedMeals={setSavedMeals}
            nutritionTargets={nutritionTargets}
            setNutritionTargets={setNutritionTargets}
            coachPlan={coachMealPlan}
            view={foodView}
            setView={setFoodView}
            addOpen={addFoodOpen}
            setAddOpen={setAddFoodOpen}
            onOpenAI={() => setAiMode('nutrition')}
            waterByDate={waterByDate}
            setWaterFor={setWaterFor}
            loadWater={loadWater}
          />
        )}
        {tab === 'progress' && (
          <ProgressTab
            client={client}
            weightLogs={weightLogs}
            setWeightLogs={setWeightLogs}
            workoutLogs={workoutLogs}
            checkins={checkins}
            strength={strength}
            progressPhotos={progressPhotos}
            setProgressPhotos={setProgressPhotos}
            scheduledWorkouts={scheduledWorkouts}
            completedIds={completedIds}
            dailyCheckins={dailyCheckins}
            setDailyCheckins={setDailyCheckins}
            showToast={showToast}
            foodLogs={foodLogs}
          />
        )}
        {tab === 'messages' && client.pt_id && (
          <MessagesTab clientId={client.id} userId={userId} coachName={coachName} coachPhoto={coachPhoto} checkins={checkins} onAsk={setAiMode} onCheckin={() => goTab('home')} />
        )}
      </main>

      {/* Bottom bar on phones, floating rail on the left on desktop. Same tabs. */}
      <TabBar className="md:hidden" items={navItems} />
      <SideRail
        items={navItems}
        footer={(
          <button type="button" onClick={() => setProfileOpen(true)} aria-label="You and settings" className="block rounded-full focus-visible:outline-2 focus-visible:outline-accent">
            <Avatar name={client.full_name} src={client.profile_photo_url} size={42} />
          </button>
        )}
      />

      {!loggingWorkout && <HomeGymStep client={client} />}
      <ProfileSheet
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        client={client}
        setClient={setClient}
        hasResources={resources.length > 0}
        onOpenResources={() => { setProfileOpen(false); setResourcesOpen(true) }}
        coachName={coachName}
        coachPhoto={coachPhoto}
      />

      {overlay}
      <Toast toast={toast} />
    </div>
  )
}

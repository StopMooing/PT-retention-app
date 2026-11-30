// One source of truth for every number the client sees. If a number appears on more
// than one screen, it is worked out here so the screens always agree.
import { toLocalDateStr, mondayOf, addDays, weekDays, daysBetween, weekdayName } from './dates'
import { parseAiJson } from './foods'
import { programWeeks, planWeeks, daysPerWeek, planSessionCount, planEndDate } from '../lib/schedule.js'
import { plannedSets } from '../lib/setTargets.js'

// "1 exercise", "3 exercises".
export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

/* ---------- Workouts ---------- */

// Key used to match a completed log to a scheduled session.
export function workoutKey(programWorkoutId, scheduledWorkoutId, dateStr) {
  if (scheduledWorkoutId) return `sw_${scheduledWorkoutId}`
  const base = programWorkoutId || 'unknown'
  return `${base}_${dateStr}`
}

export function completedKeys(workoutLogs) {
  return new Set(
    (workoutLogs ?? [])
      .filter((l) => l.program_workout_id || l.scheduled_workout_id)
      .map((l) => workoutKey(l.program_workout_id, l.scheduled_workout_id, toLocalDateStr(new Date(l.logged_at)))),
  )
}

export function isDone(sw, completedIds) {
  return completedIds.has(workoutKey(sw.program_workout_id, sw.id, sw.scheduled_date))
}

export function workoutName(sw) {
  return sw?.program_workouts?.name || sw?._customWorkout?.name || sw?.saved_workouts?.name || 'Workout'
}

// The exercises in a scheduled session: the program day's rows, or the exercises in a
// saved (AI) workout. exMap is { [program_workout_id]: rows }.
export function sessionExercises(sw, exMap) {
  if (sw?.program_workout_id) return exMap?.[sw.program_workout_id] ?? []
  const parsed = parseAiJson(sw?._customWorkout?.content || sw?.saved_workouts?.content || '')
  return Array.isArray(parsed?.exercises) ? parsed.exercises : []
}

export function groupByDate(scheduledWorkouts) {
  return (scheduledWorkouts ?? []).reduce((acc, sw) => {
    ;(acc[sw.scheduled_date] ||= []).push(sw)
    return acc
  }, {})
}

// Rough session length: 2.5 minutes per set.
export function estMinutes(exercises) {
  return Math.round(totalSets(exercises) * 2.5)
}

// Planned sets across a workout, counted the same way the logging screen lays out rows.
export function totalSets(exercises) {
  return (exercises ?? []).reduce((sum, ex) => sum + plannedSets(ex).length, 0)
}

// Sessions in the week starting on monday ('YYYY-MM-DD'), Monday to Sunday, in date order.
export function sessionsInWeek(scheduledWorkouts, monday) {
  const sunday = addDays(monday, 6)
  return (scheduledWorkouts ?? [])
    .filter((sw) => sw.scheduled_date >= monday && sw.scheduled_date <= sunday)
    .sort((a, b) => (a.scheduled_date < b.scheduled_date ? -1 : a.scheduled_date > b.scheduled_date ? 1 : 0))
}

// The completed log for a scheduled session, or null.
export function sessionLog(sw, workoutLogs) {
  return (workoutLogs ?? []).find((l) => l.scheduled_workout_id === sw.id && l.completed !== false) ?? null
}

// How long a logged session took, in minutes: logged_at to completed_at. null unless both
// are there and the result is sensible (1 to 240 minutes).
export function sessionMinutes(log) {
  if (!log?.logged_at || !log?.completed_at) return null
  const m = Math.round((new Date(log.completed_at).getTime() - new Date(log.logged_at).getTime()) / 60000)
  return m >= 1 && m <= 240 ? m : null
}

// The planned size of a session: "6 exercises · about 45 min" (short: "6 exercises · 45 min").
export function plannedLine(exercises, short) {
  const mins = estMinutes(exercises)
  return [exercises?.length ? plural(exercises.length, 'exercise') : null, mins ? `${short ? '' : 'about '}${mins} min` : null].filter(Boolean).join(' · ')
}

// The status line under a scheduled session: "Completed · 6 exercises · 48 min" when done
// (minutes only when the log has a sensible length), "Not logged yet" for a past day, else
// what is planned ("5 exercises · about 40 min").
export function sessionStatusLine(sw, { completedIds, workoutLogs, exMap, today = toLocalDateStr() }) {
  if (isDone(sw, completedIds)) {
    const count = sessionExercises(sw, exMap).length
    const mins = sessionMinutes(sessionLog(sw, workoutLogs))
    return ['Completed', count ? plural(count, 'exercise') : null, mins ? `${mins} min` : null].filter(Boolean).join(' · ')
  }
  if (sw.scheduled_date < today) return 'Not logged yet'
  // Coming up: what is in it, the same line as the Today card.
  return plannedLine(sessionExercises(sw, exMap)) || null
}

// This week (Monday to Sunday): sessions scheduled and sessions done.
// A session put on the calendar for a day that had already passed (a backdated program
// start) only counts once it's done, so backdating never shows up as "missed".
function countsTowardWeek(sw, completedIds) {
  if (isDone(sw, completedIds)) return true
  if (!sw.created_at) return true
  return toLocalDateStr(new Date(sw.created_at)) <= sw.scheduled_date
}

export function sessionsThisWeek(scheduledWorkouts, completedIds, today = toLocalDateStr()) {
  const inWeek = sessionsInWeek(scheduledWorkouts, mondayOf(today)).filter((sw) => countsTowardWeek(sw, completedIds))
  return { scheduled: inWeek.length, done: inWeek.filter((sw) => isDone(sw, completedIds)).length }
}

// Next scheduled session after today that is not done yet.
export function nextSession(scheduledWorkouts, completedIds, today = toLocalDateStr()) {
  return (scheduledWorkouts ?? [])
    .filter((sw) => sw.scheduled_date > today && !isDone(sw, completedIds))
    .sort((a, b) => (a.scheduled_date < b.scheduled_date ? -1 : 1))[0] ?? null
}

function sessionDays(workoutLogs) {
  return (workoutLogs ?? []).filter((l) => l.completed !== false && l.logged_at).map((l) => toLocalDateStr(new Date(l.logged_at)))
}

// Streak = weeks in a row with at least one session. The current week counts once it has
// a session, and does not break the streak while it is still in progress.
export function weekStreak(workoutLogs, today = toLocalDateStr()) {
  const weeks = new Set(sessionDays(workoutLogs).map(mondayOf))
  let week = mondayOf(today)
  if (!weeks.has(week)) week = addDays(week, -7)
  let streak = 0
  while (weeks.has(week)) {
    streak++
    week = addDays(week, -7)
  }
  return streak
}

export function bestWeekStreak(workoutLogs) {
  const weeks = [...new Set(sessionDays(workoutLogs).map(mondayOf))].sort()
  let best = 0
  let run = 0
  weeks.forEach((w, i) => {
    run = i > 0 && addDays(weeks[i - 1], 7) === w ? run + 1 : 1
    best = Math.max(best, run)
  })
  return best
}

export function sessionsThisMonth(workoutLogs, today = toLocalDateStr()) {
  const month = today.slice(0, 7)
  return sessionDays(workoutLogs).filter((d) => d.slice(0, 7) === month).length
}

// Finished sessions in the last 7 days, today included. The coach's client list and
// profile use this too (re-exported from coach/lib.js), so both sides agree.
export function sessionsLast7(workoutLogs, today = toLocalDateStr()) {
  const from = addDays(today, -6)
  return sessionDays(workoutLogs).filter((d) => d >= from && d <= today).length
}

export function sessionsTotal(workoutLogs) {
  return sessionDays(workoutLogs).length
}

/* ---------- Check-ins ---------- */

// A check-in is due 7 calendar days after the last one (or straight away if there is
// none). Counted in whole local days, so it ticks over at midnight, not 24 hours later.
// On a break: the coach paused coaching (clients.paused_at), until pause_until or, with no
// end date, until the coach ends it. The coach side and the client's Home both use this.
export function isPaused(client, today = toLocalDateStr()) {
  return !!client?.paused_at && (!client.pause_until || client.pause_until > today)
}

export function checkinStatus(checkins, today = toLocalDateStr()) {
  const latest = checkins?.[0] ?? null
  const lastDay = latest ? toLocalDateStr(new Date(latest.submitted_at)) : null
  const daysSince = lastDay ? daysBetween(lastDay, today) : null
  const nextDate = lastDay ? addDays(lastDay, 7) : null
  const due = !latest || daysSince >= 7
  const daysToNext = due ? 0 : 7 - daysSince
  const lastReply = (checkins ?? []).find((c) => c.coach_reply) ?? null
  return { latest, daysSince, due, daysToNext, nextDate, lastReply }
}

/* ---------- Body weight ---------- */

const kg = (w) => parseFloat(w.weight_kg)
const newer = (a, b) => String(a.created_at ?? '') > String(b.created_at ?? '')

// One weigh-in per day: when a day has more than one row, the latest created_at wins.
// Oldest day first.
function dailyWeights(weightLogs) {
  const byDay = {}
  for (const w of weightLogs ?? []) {
    if (isNaN(kg(w)) || !w.logged_date) continue
    const cur = byDay[w.logged_date]
    if (!cur || newer(w, cur)) byDay[w.logged_date] = w
  }
  return Object.values(byDay).sort((a, b) => (a.logged_date < b.logged_date ? -1 : 1))
}

// The weigh-in that counts for one day (latest created_at), or null.
export function weightForDay(weightLogs, dateStr) {
  return dailyWeights(weightLogs).find((w) => w.logged_date === dateStr) ?? null
}

// Oldest first, each point with its 7-day rolling average (that day and the six before).
export function weightSeries(weightLogs) {
  const asc = dailyWeights(weightLogs)
  return asc.map((w) => {
    const from = addDays(w.logged_date, -6)
    const window = asc.filter((x) => x.logged_date >= from && x.logged_date <= w.logged_date)
    const avg = window.reduce((s, x) => s + kg(x), 0) / window.length
    return { date: w.logged_date, weight: kg(w), avg: Math.round(avg * 10) / 10 }
  })
}

export function currentWeight(weightLogs) {
  const s = weightSeries(weightLogs)
  return s.length ? s[s.length - 1].weight : null
}

// Average of the weigh-ins in the 7 days ending today, or null when there are none.
export function weightAverage7(weightLogs, today = toLocalDateStr()) {
  const from = addDays(today, -6)
  const recent = dailyWeights(weightLogs).filter((w) => w.logged_date >= from && w.logged_date <= today)
  if (!recent.length) return null
  return Math.round((recent.reduce((s, w) => s + kg(w), 0) / recent.length) * 10) / 10
}

/* ---------- Food ---------- */

export function logsForDate(foodLogs, dateStr) {
  // logged_at is a plain date column ("2026-11-02"): compare the text, no time zones involved.
  return (foodLogs ?? []).filter((f) => f.logged_at && String(f.logged_at).slice(0, 10) === dateStr)
}

export function foodTotals(logs) {
  const sum = (k) => Math.round((logs ?? []).reduce((s, f) => s + (parseFloat(f[k]) || 0), 0))
  return { kcal: sum('calories'), protein: sum('protein_g'), carbs: sum('carbs_g'), fats: sum('fats_g') }
}

export function nutritionTargetsFor(client, targets) {
  return {
    kcal: targets?.calories || client?.calorie_target || 0,
    protein: targets?.protein || client?.protein_target_g || 0,
    carbs: targets?.carbs || client?.carbs_target_g || 0,
    fats: targets?.fats || client?.fats_target_g || 0,
  }
}

/* ---------- Strength ---------- */

// Per lift: heaviest weight lifted (from set logs) and estimated 1RM (from personal bests).
export function liftBests(setRows, personalBests) {
  const map = {}
  for (const s of setRows ?? []) {
    const w = parseFloat(s.weight_kg) || 0
    if (!s.exercise_id || w <= 0) continue
    const m = (map[s.exercise_id] ||= { exerciseId: s.exercise_id, name: s.exercises?.name || 'Exercise', bestKg: 0, e1rm: 0 })
    if (w > m.bestKg) m.bestKg = w
  }
  for (const pb of personalBests ?? []) {
    if (pb.pb_type !== '1rm' || !pb.exercise_id) continue
    const m = (map[pb.exercise_id] ||= { exerciseId: pb.exercise_id, name: pb.exercises?.name || 'Exercise', bestKg: 0, e1rm: 0 })
    m.e1rm = Math.max(m.e1rm, parseFloat(pb.value) || 0)
    if (pb.exercises?.name) m.name = pb.exercises.name
  }
  return Object.values(map).sort((a, b) => (b.e1rm || b.bestKg) - (a.e1rm || a.bestKg))
}

// Most recent estimated-1RM best set in the last `days` days, or null.
export function latestPB(personalBests, days = 14, today = toLocalDateStr()) {
  const from = addDays(today, -days)
  return (personalBests ?? [])
    .filter((pb) => pb.pb_type === '1rm' && pb.achieved_at && toLocalDateStr(new Date(pb.achieved_at)) >= from)
    .sort((a, b) => (a.achieved_at < b.achieved_at ? 1 : -1))[0] ?? null
}

export const fmtKg = (n) => (n == null ? '' : `${Math.round(n * 10) / 10}`)

/* ---------- This week (the Home rings) ---------- */

// Days with food logged that make a full week: 5, so the ring can close without
// logging every single day.
export const FOOD_DAYS_GOAL = 5

// The daily check-in's three 1 to 5 scales (daily_checkins columns), with their end labels.
export const DAILY_SCALES = [
  { key: 'energy', label: 'Energy', low: 'Flat', high: 'Buzzing' },
  { key: 'sleep', label: 'Sleep', low: 'Rough', high: 'Great' },
  { key: 'soreness', label: 'Soreness', low: 'None', high: 'Very sore' },
]

// Today's daily check-in ("How are you today?"), or null.
export function dailyCheckinFor(dailyCheckins, dateStr = toLocalDateStr()) {
  return (dailyCheckins ?? []).find((d) => d.checkin_date === dateStr) ?? null
}

// This week's three rings (Monday to Sunday, local days), each value 0..1. All three
// lanes always show:
//   train:   counted sessions this week that are done. With none scheduled the lane is
//            empty: "Starts Monday" when the next session is later this week or next
//            week, else "No sessions this week". An empty lane doesn't count against
//            the week being complete.
//   fuel:    days this week with any food logged, out of FOOD_DAYS_GOAL
//   recover: daily check-ins this week, out of the days so far (Monday = 1, up to 7)
// Returns { parts: [{ key, name, value, done, label, empty? }], complete, started }.
export function weekRings({ scheduledWorkouts, completedIds, foodLogs, dailyCheckins, today = toLocalDateStr() }) {
  const days = weekDays(today).filter((d) => d <= today)
  const parts = []

  const s = sessionsThisWeek(scheduledWorkouts, completedIds, today)
  if (s.scheduled > 0) {
    const done = Math.min(s.done, s.scheduled)
    parts.push({ key: 'train', name: 'Train', value: done / s.scheduled, done: done >= s.scheduled, label: `${done} of ${plural(s.scheduled, 'session')}` })
  } else {
    const next = nextSession(scheduledWorkouts, completedIds, today)
    const soon = next && next.scheduled_date <= addDays(mondayOf(today), 13)
    parts.push({ key: 'train', name: 'Train', value: 0, done: false, empty: true, label: soon ? `Starts ${weekdayName(next.scheduled_date)}` : 'No sessions this week' })
  }

  const foodDays = Math.min(days.filter((d) => logsForDate(foodLogs, d).length > 0).length, FOOD_DAYS_GOAL)
  parts.push({ key: 'fuel', name: 'Fuel', value: foodDays / FOOD_DAYS_GOAL, done: foodDays >= FOOD_DAYS_GOAL, label: `${foodDays} of ${FOOD_DAYS_GOAL} days logged` })

  const elapsed = Math.min(days.length, 7)
  const dates = new Set((dailyCheckins ?? []).map((d) => d.checkin_date))
  const recovered = days.filter((d) => dates.has(d)).length
  parts.push({ key: 'recover', name: 'Recover', value: recovered / elapsed, done: recovered >= elapsed, label: `Daily check-ins, ${recovered} of ${plural(elapsed, 'day')}` })

  const counted = parts.filter((p) => !p.empty)
  return { parts, complete: counted.every((p) => p.done), started: parts.some((p) => p.value > 0) }
}

/* ---------- Programs ---------- */

// Program length in weeks lives with the calendar plan (src/lib/schedule.js), so the plan
// and these numbers always agree.
export { programWeeks }

// Where the client is in their active program: week (of weeks), sessions a week, and
// sessions done since it started out of the planned total (planSessionCount: days a week
// times weeks, the same plan Start program puts on the calendar), plus its start and end
// days. upcoming: the start date is still ahead (week is null until then).
export function programProgress({ assignment, programWorkouts, workoutLogs, today = toLocalDateStr() }) {
  const perWeek = daysPerWeek(programWorkouts)
  const weeks = planWeeks(assignment?.programs, programWorkouts)
  const start = assignment?.start_date || null
  const upcoming = !!start && start > today
  const ids = new Set((programWorkouts ?? []).map((pw) => pw.id))
  const since = (d) => !start || d >= start
  const rawWeek = start && !upcoming ? Math.floor(daysBetween(start, today) / 7) + 1 : null
  const done = (workoutLogs ?? []).filter((l) => ids.has(l.program_workout_id) && l.logged_at && since(toLocalDateStr(new Date(l.logged_at)))).length
  const total = planSessionCount(perWeek, weeks)
  const end = start ? planEndDate(start, weeks) : null
  return { perWeek, weeks, week: rawWeek ? Math.min(rawWeek, weeks) : null, upcoming, done: total ? Math.min(done, total) : done, total, start, end }
}

// Muscle groups worked by a list of exercise rows, in order, no repeats.
export function muscleGroups(exercises) {
  return [...new Set((exercises ?? []).map((ex) => ex.exercises?.muscle_group || ex.muscle_group).filter(Boolean))]
}

// Water in litres, the same on Home and Nutrition: nearest 50 ml, up to two decimals.
export function fmtLitres(ml) {
  return (Math.round((ml || 0) / 50) * 50 / 1000).toLocaleString('en-AU', { maximumFractionDigits: 2 })
}

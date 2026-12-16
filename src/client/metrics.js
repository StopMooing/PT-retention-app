// One source of truth for every number the client sees. If a number appears on more
// than one screen, it is worked out here so the screens always agree.
import { toLocalDateStr, mondayOf, addDays, weekDays, daysBetween, weekdayName, parseDay } from './dates'
import { parseAiJson } from './foods'
import { programWeeks, daysPerWeek, planSessionCount, assignmentWeeks, assignmentEndDate } from '../lib/schedule.js'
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

// Change in the 7-day average across the last `days` days: { change, from, latest, latestDate }
// or null with fewer than two weigh-ins in that time. Same rule as the weight cards (last
// average minus first, inside the window).
export function weightChange(weightLogs, days = 30, today = toLocalDateStr()) {
  const from = addDays(today, -days)
  const s = weightSeries(weightLogs).filter((p) => p.date >= from)
  if (s.length < 2) return null
  const first = s[0]
  const last = s[s.length - 1]
  return { change: Math.round((last.avg - first.avg) * 10) / 10, from: first.date, latest: last.weight, latestDate: last.date }
}

export function currentWeight(weightLogs) {
  const s = weightSeries(weightLogs)
  return s.length ? s[s.length - 1].weight : null
}

// Average of the weigh-ins in the 7 days ending today, or null when there are none.
export function weightAverage7(weightLogs, today = toLocalDateStr()) {
  const from = addDays(today, -6)
  const recent = dailyWeights(weightLogs).filter((w) => w.logged_date >= from && w.logged_date <= today)
  // Fewer than 3 weigh-ins in the week isn't much of an average: show the latest instead.
  if (recent.length < 3) return null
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

// A day's calories against the target: 'hit' within 10% either way, else 'under' or 'over'.
// null with no target or nothing logged. The Nutrition tab and the Calendar both use this.
export function calorieBand(kcal, target) {
  if (!target || !kcal) return null
  if (kcal >= target * 0.9 && kcal <= target * 1.1) return 'hit'
  return kcal < target * 0.9 ? 'under' : 'over'
}

// A coach meal plan's daily numbers (or, if the coach left those blank, what its foods add up
// to). Used only when the client has no targets of their own (ClientApp); saving a plan for a
// client also writes these to the client's record, so both agree. Null when the plan has no
// calories at all.
export function coachPlanTargets(plan) {
  if (!plan) return null
  const foods = (plan.meals ?? []).flatMap((m) => m.meal_foods ?? [])
  const sum = (k) => Math.round(foods.reduce((s, f) => s + (Number(f[k]) || 0), 0))
  const calories = plan.daily_calories || sum('calories')
  if (!calories) return null
  return {
    calories,
    protein: plan.protein_target_g || sum('protein_g'),
    carbs: plan.carbs_target_g || sum('carbs_g'),
    fats: plan.fats_target_g || sum('fats_g'),
  }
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

// Estimated one rep max (Epley): the weight itself for a single, else weight x (1 + reps / 30).
// Personal bests, the strength chart and the coach's view all use this.
export function estimated1RM(weight, reps) {
  const w = parseFloat(weight) || 0
  const r = parseFloat(reps) || 0
  if (w <= 0) return 0
  return r === 1 ? w : w * (1 + r / 30)
}

// Best estimated 1RM per training day for one lift, oldest first: [{ date, e1rm, weight, reps }].
// sets: workout_set_logs rows with weight_kg, reps_completed and logged_at.
export function strengthSeries(sets) {
  const byDay = {}
  for (const s of sets ?? []) {
    if (!s.logged_at) continue
    const e = estimated1RM(s.weight_kg, s.reps_completed)
    if (e <= 0) continue
    const d = toLocalDateStr(new Date(s.logged_at))
    if (!byDay[d] || e > byDay[d].e1rm) byDay[d] = { date: d, e1rm: Math.round(e * 10) / 10, weight: parseFloat(s.weight_kg), reps: parseFloat(s.reps_completed) }
  }
  return Object.values(byDay).sort((a, b) => (a.date < b.date ? -1 : 1))
}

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

// The number shown for a lift everywhere (Progress, Home): the estimated max to the nearest
// half kilo, or the heaviest weight used for machine, cable and smith lifts, where an
// estimated max means little. { kg, est }
export function liftShown(l) {
  const machine = /\((machine|cable|smith)/i.test(l.name)
  const est = !machine && l.e1rm > 0
  return { kg: est ? Math.round(l.e1rm * 2) / 2 : l.bestKg || l.e1rm, est }
}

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

// The day's Ready score from the daily check-in: energy and sleep count up, soreness counts
// down, each out of 5, so 20 (flat, no sleep, very sore) to 100. With a short title and one
// practical tip, always pointing at what to do today. Null without a full check-in.
export function readiness(daily) {
  const e = Number(daily?.energy) || 0
  const s = Number(daily?.sleep) || 0
  const so = Number(daily?.soreness) || 0
  if (!e || !s || !so) return null
  const score = Math.round(((e + s + (6 - so)) / 15) * 100)
  const title = score >= 75 ? 'Ready to go.' : score >= 55 ? 'Good to train. Ease the pace.' : 'Go easy today.'
  let tip
  if (s <= 2) tip = 'Sleep was short, so keep the heavy sets around RPE 7.'
  else if (so >= 4) tip = "You're sore, so warm up longer and go a little lighter."
  else if (e <= 2) tip = 'Energy is low. Keep it light today. It still counts.'
  else if (score >= 75) tip = 'A good day to push your top sets.'
  else tip = 'Train as planned and listen to your body.'
  return { score, title, tip }
}

// This week so far (Monday to today): kilos moved across finished sessions, and lifts with
// a new estimated-max best (counted the same way as weekRecap).
export function weekSoFar({ workoutLogs, personalBests, today = toLocalDateStr() }) {
  const monday = mondayOf(today)
  const inWeek = (d) => d >= monday && d <= today
  const logs = (workoutLogs ?? []).filter((l) => l.completed !== false && l.logged_at && inWeek(toLocalDateStr(new Date(l.logged_at))))
  const kg = Math.round(logs.reduce((t, l) => t + (parseFloat(l.total_volume_kg) || 0), 0))
  const bests = new Set((personalBests ?? []).filter((pb) => pb.pb_type === '1rm' && pb.achieved_at && inWeek(toLocalDateStr(new Date(pb.achieved_at)))).map((pb) => pb.exercise_id)).size
  return { kg, bests }
}

// Where it hurts, for "Anything sore?" on the daily check-in (daily_checkins.sore_spots).
// The client's screens and the coach's read from this one list.
export const SORE_SPOTS = ['Neck', 'Shoulders', 'Back', 'Arms', 'Hips', 'Legs', 'Knees', 'Feet']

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
  const weeks = assignmentWeeks(assignment, programWorkouts)
  const start = assignment?.start_date || null
  const upcoming = !!start && start > today
  const ids = new Set((programWorkouts ?? []).map((pw) => pw.id))
  const since = (d) => !start || d >= start
  const rawWeek = start && !upcoming ? Math.floor(daysBetween(start, today) / 7) + 1 : null
  const done = (workoutLogs ?? []).filter((l) => ids.has(l.program_workout_id) && l.logged_at && since(toLocalDateStr(new Date(l.logged_at)))).length
  const total = planSessionCount(perWeek, weeks)
  const end = start ? assignmentEndDate(assignment, programWorkouts) : null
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

/* ---------- Milestones ---------- */

// Steps on each track. A milestone is earned on the day its number was reached and stays
// earned (a streak badge is kept even after the streak ends).
export const MILESTONE_TRACKS = [
  { key: 'sessions', steps: [1, 5, 10, 25, 50, 75, 100, 150, 200, 300, 500], label: (n) => (n === 1 ? 'First session' : `${n} sessions`), unit: 'session' },
  { key: 'hours', steps: [5, 10, 25, 50, 100, 200, 300], label: (n) => `${n} hours trained`, unit: 'hour' },
  { key: 'streak', steps: [2, 4, 8, 12, 26, 52], label: (n) => `${n} weeks in a row`, unit: 'week' },
  { key: 'checkins', steps: [1, 4, 12, 26, 52], label: (n) => (n === 1 ? 'First weekly check-in' : `${n} weekly check-ins`), unit: 'check-in' },
]

// The day each step was reached on each track, from finished sessions and weekly check-ins.
// Returns { earned: [{ key, n, label, date }] newest first, next: { key, n, label, have,
// need, left, unit } | null, counts }. next is the step closest to done, as a share of it.
export function milestones({ workoutLogs, checkins, today = toLocalDateStr() }) {
  const logs = (workoutLogs ?? []).filter((l) => l.completed !== false && l.logged_at)
    .map((l) => ({ day: toLocalDateStr(new Date(l.logged_at)), mins: sessionMinutes(l) || 0, at: l.logged_at }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
  const reached = { sessions: [], hours: [], streak: [], checkins: [] } // reached[key][i] = day step i was hit

  logs.forEach((l, i) => { reached.sessions[i + 1] = l.day })
  let mins = 0
  for (const l of logs) {
    const before = Math.floor(mins / 60)
    mins += l.mins
    for (let h = before + 1; h <= Math.floor(mins / 60); h++) reached.hours[h] = l.day
  }
  const firstDayOfWeek = {}
  for (const l of logs) { const w = mondayOf(l.day); if (!firstDayOfWeek[w] || l.day < firstDayOfWeek[w]) firstDayOfWeek[w] = l.day }
  const weeks = Object.keys(firstDayOfWeek).sort()
  let run = 0
  let bestRun = 0
  weeks.forEach((w, i) => {
    run = i > 0 && addDays(weeks[i - 1], 7) === w ? run + 1 : 1
    if (run > bestRun) { bestRun = run; reached.streak[run] = firstDayOfWeek[w] }
  })
  const ci = [...(checkins ?? [])].filter((c) => c.submitted_at).sort((a, b) => (a.submitted_at < b.submitted_at ? -1 : 1))
  ci.forEach((c, i) => { reached.checkins[i + 1] = toLocalDateStr(new Date(c.submitted_at)) })

  const counts = { sessions: logs.length, hours: Math.floor(mins / 60), streak: weekStreak(workoutLogs, today), checkins: ci.length }
  const earned = []
  let next = null
  for (const t of MILESTONE_TRACKS) {
    for (const n of t.steps) {
      const date = reached[t.key][n]
      if (date) earned.push({ key: t.key, n, label: t.label(n), date })
    }
    const step = t.steps.find((n) => !reached[t.key][n])
    if (!step) continue
    const have = counts[t.key]
    const share = have / step
    if (!next || share > next.share) next = { key: t.key, n: step, label: t.label(step), have, need: step, left: step - have, unit: t.unit, share }
  }
  earned.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.n - a.n))
  return { earned, next, counts }
}

// A milestone reached in the last `days` days (newest first), or null: Home celebrates it.
export function recentMilestone(ms, days = 7, today = toLocalDateStr()) {
  const from = addDays(today, -(days - 1))
  return ms.earned.find((m) => m.date >= from && m.date <= today) ?? null
}

/* ---------- Weekly recap ---------- */

// A look back at one week (Monday to Sunday). On Sunday it's this week, on Monday the week
// just gone. Other days: null. Also null when nothing happened, so it never shows zeros.
// New bests: lifts with a new estimated-1RM best that week. The Sunday push
// (private.run_reminders) counts the same things.
export function weekRecap({ workoutLogs, personalBests, dailyCheckins, foodLogs, today = toLocalDateStr() }) {
  const dow = parseDay(today).getDay() // 0 Sunday, 1 Monday
  if (dow !== 0 && dow !== 1) return null
  const monday = dow === 0 ? mondayOf(today) : addDays(mondayOf(today), -7)
  const sunday = addDays(monday, 6)
  const inWeek = (d) => d >= monday && d <= sunday
  const logs = (workoutLogs ?? []).filter((l) => l.completed !== false && l.logged_at && inWeek(toLocalDateStr(new Date(l.logged_at))))
  const minutes = logs.reduce((s, l) => s + (sessionMinutes(l) || 0), 0)
  const bests = new Set((personalBests ?? []).filter((pb) => pb.pb_type === '1rm' && pb.achieved_at && inWeek(toLocalDateStr(new Date(pb.achieved_at)))).map((pb) => pb.exercise_id)).size
  const daily = (dailyCheckins ?? []).filter((d) => inWeek(d.checkin_date)).length
  const foodDays = weekDays(monday).filter((d) => logsForDate(foodLogs, d).length > 0).length
  if (logs.length === 0 && daily === 0 && foodDays === 0) return null
  return { thisWeek: dow === 0, monday, sunday, sessions: logs.length, minutes, bests, daily, foodDays }
}

// "1 hr 25 min", "45 min".
export function fmtDuration(mins) {
  if (!mins) return ''
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return [h ? `${h} hr` : null, m ? `${m} min` : null].filter(Boolean).join(' ')
}

/* ---------- Today's session, in blocks ---------- */

const PREP = new Set(['warmup', 'mobility', 'power', 'cardio', 'yoga'])
const exInfo = (ex) => ex?.exercises ?? ex ?? {}

// A session split the way a coach reads it: the drills at the start (Warm-up, or Power when
// any are power moves), the first two strength lifts (Main lifts), the rest (Accessories),
// and core work at the end (Core). Order inside each block is the coach's order. Blocks
// with nothing in them are left out. [{ key, label, items }]
export function sessionBlocks(exercises) {
  const list = [...(exercises ?? [])]
  const prep = []
  while (list.length && PREP.has(exInfo(list[0]).category)) prep.push(list.shift())
  const core = []
  while (list.length && exInfo(list[list.length - 1]).muscle_group === 'Core') core.unshift(list.pop())
  let mainN = 0
  for (const ex of list) { if (mainN < 2 && exInfo(ex).category === 'strength') mainN++; else break }
  const main = list.slice(0, mainN)
  const rest = list.slice(mainN)
  return [
    { key: 'prep', label: prep.some((e) => exInfo(e).category === 'power') ? 'Power' : 'Warm-up', items: prep },
    { key: 'main', label: 'Main lifts', items: main },
    { key: 'acc', label: main.length ? 'Accessories' : 'Exercises', items: rest },
    { key: 'core', label: 'Core', items: core },
  ].filter((b) => b.items.length)
}

// Today's target for one exercise, short: "4 × 6 at RPE 7", "3 × 10-12", "3 sets".
export function targetShort(ex) {
  const sets = plannedSets(ex).filter((st) => st.type !== 'warmup')
  const n = sets.length || Number(ex?.sets) || 0
  if (!n) return ''
  const reps = [...new Set(sets.map((st) => String(st.reps ?? '').trim()).filter(Boolean))]
  const kg = [...new Set(sets.map((st) => st.weight_kg).filter((v) => v != null))]
  const rpe = [...new Set(sets.map((st) => st.rpe).filter((v) => v != null))]
  let out = reps.length === 1 ? `${n} × ${reps[0].replace(/\s+/g, ' ')}` : plural(n, 'set')
  if (kg.length === 1) out += ` at ${kg[0]} kg`
  else if (rpe.length === 1) out += ` at RPE ${rpe[0]}`
  return out
}

// Training load: kilos moved on each day this week (Monday to Sunday) from finished
// sessions, and last week's total and session count to compare with.
export function weekLoad(workoutLogs, today = toLocalDateStr()) {
  const monday = mondayOf(today)
  const lastMonday = addDays(monday, -7)
  const done = (workoutLogs ?? []).filter((l) => l.completed !== false && l.logged_at)
  const dayOf = (l) => toLocalDateStr(new Date(l.logged_at))
  const kgOf = (l) => parseFloat(l.total_volume_kg) || 0
  const days = weekDays(monday).map((d) => ({ date: d, kg: Math.round(done.filter((l) => dayOf(l) === d).reduce((t, l) => t + kgOf(l), 0)) }))
  const last = done.filter((l) => dayOf(l) >= lastMonday && dayOf(l) < monday)
  return { days, total: days.reduce((t, d) => t + d.kg, 0), lastTotal: Math.round(last.reduce((t, l) => t + kgOf(l), 0)), lastSessions: last.length }
}

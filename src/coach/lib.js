// Shared coach-side helpers. Any number shown on more than one coach screen (status,
// sessions, check-ins this week) is worked out here, so screens agree.

import { logsForDate, foodTotals, checkinStatus, fmtLitres } from '../client/metrics'
import { assignmentWeeks, assignmentEndDate } from '../lib/schedule'
import { effortLine } from '../lib/effort'
import { daysBetween } from '../client/dates'
import { supabase } from '../supabase'

// Day logic is always local time (Adelaide), never toISOString().
export function toLocalDateStr(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// The local calendar day of a stored value. Plain dates ("2026-10-30") are already a day.
export function dayOf(value) {
  if (!value) return null
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return toLocalDateStr(new Date(value))
}

function dayToDate(day) {
  return new Date(day + 'T00:00:00')
}

// Whole calendar days between a stored value and today. 0 = today.
export function daysSince(value) {
  const d = dayOf(value)
  if (!d) return null
  return Math.round((dayToDate(toLocalDateStr()) - dayToDate(d)) / 86400000)
}

export function relativeDay(value) {
  const n = daysSince(value)
  if (n === null) return 'Never'
  if (n <= 0) return 'Today'
  if (n === 1) return 'Yesterday'
  if (n < 14) return `${n} days ago`
  if (n < 60) return `${Math.floor(n / 7)} weeks ago`
  return `${Math.floor(n / 30)} months ago`
}

export function formatDate(value, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return ''
  const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayToDate(value) : new Date(value)
  return d.toLocaleDateString('en-AU', opts)
}

export function startOfWeekStr(date = new Date()) {
  const d = new Date(date)
  const dow = d.getDay()
  d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1))
  return toLocalDateStr(d)
}

export function addDays(dayStr, n) {
  const d = dayToDate(dayStr)
  d.setDate(d.getDate() + n)
  return toLocalDateStr(d)
}

/* ---------- Client status: one rule for the dashboard and the profile ---------- */
// Showing up counts, not just the weekly check-in: the latest check-in, finished session,
// message they sent, daily check-in, weigh-in or food log is their last activity.
// lastAppDay: the latest daily check-in, weigh-in or food log (last_app_activity).
//   New       nothing yet
//   Inactive  nothing for 90+ days (most likely finished with you: out of Needs you and the
//             slipping counts, never archived on its own; the coach decides)
//   At Risk   nothing for 14+ days
//   Drifting  nothing for 7+ days, or the last 2 planned sessions were both missed
//   Engaged   otherwise
// Sessions put on a day that had already passed (a backdated start) are never "missed".
// since: the day a break ended (breakEnd). Time on a break never counts against anyone:
// that day counts as activity, and sessions planned during the break aren't "missed".
export const INACTIVE_DAYS = 90

// A free-text answer worth showing: not empty and not a "none", "n/a" or "-" that says
// nothing (clients often type one to get past a question).
const NOTHING = new Set(['none', 'n/a', 'na', 'nil', 'no', 'nope', 'nothing', 'nothing really', 'not really', 'all good', '-', '.', 'x'])
export function saysSomething(text) {
  const t = String(text ?? '').trim().toLowerCase().replace(/[.!]+$/, '')
  return t.length > 0 && !NOTHING.has(t)
}

// Each client's latest daily check-in, weigh-in or food log, by client id: { last, before }
// (before: the latest on or before `before`, for Insights' last-week view). Missing data
// just means those days don't count, so a failed load never blocks a screen.
export async function fetchLastAppDays(clientIds, before = addDays(toLocalDateStr(), -7)) {
  if (!clientIds?.length) return {}
  const { data, error } = await supabase.rpc('last_app_activity', { p_client_ids: clientIds, p_before: before })
  if (error) { console.error('Last app activity load error:', error); return {} }
  return Object.fromEntries((data ?? []).map((r) => [r.client_id, { last: r.last_day, before: r.last_day_before, beforeDate: before }]))
}
export function lastActivity({ lastCheckIn, workoutLogs, since = null, lastMessageAt = null, lastAppDay = null }) {
  const days = [dayOf(lastCheckIn), since, dayOf(lastMessageAt), lastAppDay && lastAppDay <= toLocalDateStr() ? lastAppDay : null, ...(workoutLogs ?? []).filter((w) => w.completed).map((w) => dayOf(w.logged_at))].filter(Boolean)
  return days.length ? days.sort().at(-1) : null
}

export function missedInARow({ scheduledWorkouts, workoutLogs, today = toLocalDateStr(), since = null }) {
  const done = new Set((workoutLogs ?? []).filter((w) => w.completed && w.scheduled_workout_id).map((w) => w.scheduled_workout_id))
  const past = (scheduledWorkouts ?? [])
    .filter((sw) => sw.scheduled_date < today && sw.scheduled_date >= addDays(today, -14) && (!since || sw.scheduled_date >= since))
    .filter((sw) => done.has(sw.id) || !sw.created_at || dayOf(sw.created_at) <= sw.scheduled_date)
    .sort((a, b) => (a.scheduled_date < b.scheduled_date ? 1 : -1))
  let n = 0
  for (const sw of past) { if (done.has(sw.id)) break; n++ }
  return n
}

// today: the day to judge from (Insights asks for last week's status too).
export function clientStatus({ lastCheckIn, workoutLogs, scheduledWorkouts, since = null, lastMessageAt = null, lastAppDay = null, today = toLocalDateStr() } = {}) {
  const last = lastActivity({ lastCheckIn, workoutLogs, since, lastMessageAt, lastAppDay: lastAppDay && lastAppDay <= today ? lastAppDay : null })
  if (!last) return 'New'
  const days = daysBetween(last, today)
  if (days >= INACTIVE_DAYS) return 'Inactive'
  if (days >= 14) return 'At Risk'
  if (days >= 7) return 'Drifting'
  if (missedInARow({ scheduledWorkouts, workoutLogs, since, today }) >= 2) return 'Drifting'
  return 'Engaged'
}

// The day the client's last break ended (or null): passed as `since` above.
export function breakEnd(client, today = toLocalDateStr()) {
  return client?.pause_until && client.pause_until <= today ? client.pause_until : null
}

// Finished sessions in the last 7 days: the same function the client app uses.
export { sessionsLast7 } from '../client/metrics'

export const STATUS = {
  Engaged: { tone: 'accent', label: 'Engaged' },
  Drifting: { tone: 'warn', label: 'Drifting' },
  'At Risk': { tone: 'bad', label: 'At risk' },
  New: { tone: 'neutral', label: 'New' },
  Paused: { tone: 'neutral', label: 'Paused' },
  Inactive: { tone: 'neutral', label: 'Inactive' },
}

/* ---------- Nudges: helping a slipping client back ---------- */
// Why a client is slipping, in one line, and which ready-made messages fit. The
// dashboard and the profile both use this, so the reason reads the same everywhere.
//   missed  planned sessions not logged, but they were around this week
//   quiet   nothing for 7 to 13 days
//   away    nothing for 14+ days
//   general everyone else (a group message, a shout-out)
export function nudgeKind({ status, lastActive, missed }) {
  if (status === 'At Risk') return 'away'
  if (status === 'Drifting') return missed >= 2 && daysSince(lastActive) < 7 ? 'missed' : 'quiet'
  return 'general'
}

// onApp false: a client you train in person (you log their sessions), so missed sessions
// read as sessions you haven't logged.
export function missedLine(missed, onApp) {
  return onApp ? `Missed the last ${missed} planned sessions` : `Last ${missed} planned sessions not logged yet`
}

export function nudgeReason({ status, lastActive, missed }) {
  const kind = nudgeKind({ status, lastActive, missed })
  if (kind === 'missed') return `Last ${missed} planned sessions not logged`
  if (kind === 'quiet' || kind === 'away') return lastActive ? `Last active ${relativeDay(lastActive).toLowerCase()}` : 'Not active yet'
  return null
}

// {first name} is swapped for each client's first name when it is sent.
export const NAME_TOKEN = '{first name}'
export const NUDGES = {
  missed: [
    { label: 'Move the days', body: "Hey {first name}, noticed the last couple of sessions didn't happen. No stress, life gets busy. Want me to move this week's sessions to days that suit you better?" },
    { label: 'Check the plan fits', body: 'Hey {first name}, quick one: are your session days still working for you? Happy to shuffle things around so it fits your week.' },
    { label: 'Lock in one', body: 'Hey {first name}, even one session this week keeps the momentum going. Which day can you lock in?' },
  ],
  quiet: [
    { label: 'Simple check-in', body: "Hey {first name}, haven't heard from you this week. How are you going?" },
    { label: 'Offer something short', body: "Hey {first name}, how's the week treating you? Even a short session counts. Want me to set up something quick for you?" },
    { label: 'Ask what is in the way', body: 'Hey {first name}, checking in. Is anything getting in the way that I can help with?' },
  ],
  away: [
    { label: 'Easy restart', body: "Hey {first name}, it's been a little while and I just wanted to check in. No pressure at all. Want to start back with something short and easy this week?" },
    { label: 'Lighter week', body: "Hey {first name}, I've been thinking about your goal. I can set up a lighter week to ease you back into it. Keen?" },
    { label: 'Door is open', body: "Hey {first name}, life happens. Whenever you're ready, I'm here and your program is ready to go." },
  ],
  // Weekly check-in a few days late (they're still training, just not checking in).
  checkin: [
    { label: 'Friendly reminder', body: 'Hey {first name}, your weekly check-in is waiting. Two minutes and I can plan your next week around it.' },
    { label: 'Keep it short', body: "Hey {first name}, no need for an essay this week. Even a quick check-in helps me keep your plan on track." },
    { label: 'Ask how it went', body: "Hey {first name}, how did the week go? Send your check-in when you get a sec and I'll take a look." },
  ],
  // A second message when the first one got no reply.
  followup: [
    { label: 'Gentle nudge', body: "Hey {first name}, just bumping this up in case it got buried. No pressure, how are things going?" },
    { label: 'Make it easy', body: "Hey {first name}, totally get it if things are hectic. Want me to make this week lighter so it's easier to get back into?" },
    { label: 'Door is open', body: "Hey {first name}, no need to reply straight away. I'm here whenever you're ready to get going again." },
  ],
  // Their program finishes soon (or just has).
  program: [
    { label: 'Next program', body: "Hey {first name}, you're nearly through this program and I'm proud of the work. I'm putting your next program together. Anything you want more or less of?" },
    { label: 'Finish strong', body: "Hey {first name}, last stretch of this program! Finish strong and I'll have the next one ready to go." },
  ],
  // A paused client's break has ended.
  welcome: [
    { label: 'Welcome back', body: 'Hey {first name}, welcome back! Your program is ready when you are. Want to ease in with a lighter week?' },
    { label: 'Plan the restart', body: "Hey {first name}, hope the break was good. Let's pick your training days for this week and get you rolling again." },
    { label: 'Check in first', body: "Hey {first name}, good to have you back. How are you feeling? Tell me and I'll set this week up to suit." },
  ],
  // A new personal best: celebrate it (logged as a general reach-out).
  // Check-in tasks running late (client_tasks).
  task_photos: [
    { label: 'Gentle nudge', body: "Hey {first name}, your progress photos are due. Front, side and back whenever you get a minute, same spot as last time." },
    { label: 'Why they matter', body: "Hey {first name}, can you grab your progress photos this week? The scale doesn't show everything, and the photos are where the changes show up." },
    { label: 'Keep it easy', body: "Hey {first name}, no pressure, but if you can take your photos tomorrow morning that'd be perfect." },
  ],
  task_weigh_in: [
    { label: 'Quick reminder', body: "Hey {first name}, can you jump on the scales tomorrow morning? First thing, before breakfast." },
    { label: 'Just a number', body: "Hey {first name}, quick weigh-in when you can. It's just one number to track the trend, nothing more." },
    { label: 'Keep it easy', body: "Hey {first name}, your weigh-in is due. Pop it in the app whenever you get a sec." },
  ],
  task_measurements: [
    { label: 'Quick reminder', body: "Hey {first name}, your measurements are due. Two minutes with a tape: waist, hips, chest, arm and thigh." },
    { label: 'Why they matter', body: "Hey {first name}, can you do your measurements this week? They often move when the scale doesn't." },
    { label: 'Keep it easy', body: "Hey {first name}, whenever you get a minute, pop your measurements in the app." },
  ],
  pb: [
    { label: 'Celebrate it', body: "Hey {first name}, just saw your new personal best. Huge! That's what showing up week after week does." },
    { label: 'Proud coach', body: "Hey {first name}, new PB! Proud of you. How did it feel?" },
    { label: 'Point to the next one', body: "Hey {first name}, great lift today, that's a new best. Keep showing up and the next one is coming." },
  ],
  general: [
    { label: 'Check-in reminder', body: 'Hey {first name}, quick reminder to send your weekly check-in. I read every one.' },
    { label: 'Shout-out', body: "Hey {first name}, proud of the work you've been putting in. Keep it rolling this week." },
    { label: 'How are you going', body: 'Hey {first name}, how are you feeling about training at the moment? Anything you want to change?' },
  ],
}

export function personalise(body, fullName) {
  return body.split(NAME_TOKEN).join(firstName(fullName) || 'there')
}

// When the coach last reached out with no reply since: the coach's latest message is
// newer than anything the client did. Returns that message's time, or null.
export function nudgedAt(latestMessage, coachId, lastActive) {
  if (!latestMessage || latestMessage.sender_id !== coachId) return null
  if (lastActive && dayOf(latestMessage.created_at) < lastActive) return null
  return latestMessage.created_at
}

/* ---------- Follow-ups, check-ins, programs and pauses ---------- */
// Everything that decides a Needs you row lives here, so the dashboard and the profile agree.

// "Remind me if no reply" choices on Reach out. 0 = no reminder.
export const REMIND_CHOICES = [
  { days: 0, label: 'No reminder' },
  { days: 2, label: '2 days' },
  { days: 3, label: '3 days' },
  { days: 7, label: '1 week' },
]

// A reach-out whose reminder day has come with no word from the client since.
export function followUpDue(reachOut, today = toLocalDateStr()) {
  return !!reachOut?.remind_on && reachOut.remind_on <= today && !reachOut.came_back_at && !reachOut.closed_at
}

// Paused: on a break now (shared with the client app, which shows the break on Home).
export { isPaused } from '../client/metrics'

// The break has ended and the coach has not welcomed them back yet.
export function pauseEnded(client, today = toLocalDateStr()) {
  return !!client?.paused_at && !!client.pause_until && client.pause_until <= today
}

// Weekly check-in days late, from the client app's own rule (due 7 days after the last
// one). Only counts once it is 3 or more days late; null when not late or never sent one.
// since: the day a break ended, which restarts the count.
export function checkinDaysLate(checkins, today = toLocalDateStr(), since = null) {
  const s = checkinStatus(checkins, today)
  if (!s.latest) return null
  const late = (since && since > dayOf(s.latest.submitted_at) ? daysSince(since) : s.daysSince) - 7
  return late >= 3 ? late : null
}

// The active program's last planned day and how many days are left: shown from 7 days
// before it ends until 14 days after (when the next block hasn't been set up).
// days: that program's workouts (for weeks built). null outside that window.
export function programEnding({ assignment, days, today = toLocalDateStr() }) {
  if (!assignment?.start_date) return null
  const program = assignment.programs ?? null
  const end = assignmentEndDate(assignment, days)
  const left = daysBetween(today, end)
  if (left > 7 || left < -14) return null
  return { end, left, name: program?.name ?? 'Their program' }
}

// Where a client is in their active program: "Week 3 of 6", "Starts Mon 7 Dec" or
// "Finished 2 Dec". Weeks and end from the block (assignmentWeeks), as for programEnding.
export function programWeekLine({ assignment, days, today = toLocalDateStr() }) {
  if (!assignment?.start_date) return null
  const weeks = assignmentWeeks(assignment, days)
  const start = assignment.start_date
  if (start > today) return `Starts ${formatDate(start, { weekday: 'short', day: 'numeric', month: 'short' })}`
  const end = assignmentEndDate(assignment, days)
  if (end < today) return `Finished ${formatDate(end, { day: 'numeric', month: 'short' })}`
  // Same count as the client's programProgress (whole days, so daylight saving can't shift it).
  const week = Math.floor(daysBetween(start, today) / 7) + 1
  return `Week ${Math.min(week, weeks)} of ${weeks}`
}

export function programEndingLine({ left, end, name }) {
  if (left > 1) return `${name} finishes ${formatDate(end, { weekday: 'long' })}`
  if (left === 1) return `${name} finishes tomorrow`
  if (left === 0) return `${name} finishes today`
  return `${name} finished ${relativeDay(end).toLowerCase()}, nothing planned after it`
}

/* ---------- Retention: how well the coach keeps clients ---------- */
// The dashboard's Keeping clients card. Paused clients count as kept.
//   kept      clients who started this month with you and haven't ended it since
//   stayMonths average time with you, current clients and ones who have left
//   cameBack  reach-outs to slipping or quiet clients in the last 90 days followed by the
//             client doing something, of those at least 3 days old (newer ones haven't had
//             a fair chance yet)
export function retention({ clients, reachOuts, today = toLocalDateStr() }) {
  const monthStart = `${today.slice(0, 8)}01`
  const startedMonth = (clients ?? []).filter((c) => dayOf(c.created_at) < monthStart && (!c.archived_at || dayOf(c.archived_at) >= monthStart))
  const left = startedMonth.filter((c) => c.archived_at)
  const spans = (clients ?? []).filter((c) => c.created_at).map((c) => {
    const from = new Date(dayOf(c.created_at) + 'T00:00:00')
    const to = new Date((c.archived_at ? dayOf(c.archived_at) : today) + 'T00:00:00')
    return Math.max(0, (to - from) / 86400000)
  })
  const stayMonths = spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length / 30.44 : 0
  const since = addDays(today, -90)
  // Only reach-outs to someone slipping or quiet count (not shout-outs or group messages
  // to clients who were training anyway).
  const SLIPPING_KINDS = ['missed', 'quiet', 'away', 'followup', 'checkin', 'welcome']
  const fair = (reachOuts ?? []).filter((r) => SLIPPING_KINDS.includes(r.kind) && dayOf(r.sent_at) >= since && daysSince(r.sent_at) >= 3)
  return {
    kept: startedMonth.length - left.length,
    keptOf: startedMonth.length,
    stayMonths,
    cameBack: fair.filter((r) => r.came_back_at).length,
    reached: fair.length,
  }
}

/* ---------- Counts ---------- */
// Same functions the client app uses, so coach and client see the same numbers.
export { sessionsThisMonth, sessionsThisWeek, completedKeys } from '../client/metrics'

// The check-in owed a reply: the client's latest one, if it has no reply yet. A newer
// check-in replaces older ones. Dashboard, profile badge and Overview all use this.
export function awaitingReply(checkins) {
  const latest = (checkins ?? []).reduce((a, c) => (!a || c.submitted_at > a.submitted_at ? c : a), null)
  return latest && !latest.coach_reply ? latest : null
}

export function checkinsThisWeek(checkins) {
  const start = startOfWeekStr()
  return (checkins ?? []).filter((c) => dayOf(c.submitted_at) >= start).length
}

// Weekly check-ins sent in the last 7 days, today included (Overview's Your week card).
export function checkinsLast7(checkins) {
  const start = addDays(toLocalDateStr(), -6)
  return (checkins ?? []).filter((c) => dayOf(c.submitted_at) >= start).length
}

// The client's words from a check-in (shared with the chat, so both agree).
export { checkinNote } from '../lib/messages'

// True when the client started this program themselves from the on-demand library,
// rather than the coach assigning it. Used by the profile header and the Training tab.
export function startedByClient(assignment, client) {
  return !!assignment?.assigned_by && !!client?.user_id && assignment.assigned_by === client.user_id
}

export function firstName(name = '') {
  return name.trim().split(/\s+/)[0] || name
}

// Written the way the client sees it ("0.75 L", "2.25 L"), from the same fmtLitres.
export function formatMl(ml) {
  return `${fmtLitres(ml)} L`
}

// Food and water totals for one local day. Used by the profile Overview and Nutrition tabs.
// The food part is the client app's own logsForDate and foodTotals, so both sides agree.
export function dayNutrition(foodLogs, waterLogs, day = toLocalDateStr()) {
  const food = logsForDate(foodLogs, day)
  const t = foodTotals(food)
  const water = (waterLogs ?? []).filter((w) => w.logged_date === day)
  return {
    food,
    water,
    calories: t.kcal,
    protein: t.protein,
    carbs: t.carbs,
    fats: t.fats,
    waterMl: water.reduce((s, w) => s + (w.amount_ml || 0), 0),
  }
}

/* ---------- Messages ---------- */
// Total unread messages from fetchUnreadCounts. The nav badge and the dashboard both use it.
export function totalUnread(counts) {
  return Object.values(counts ?? {}).reduce((s, n) => s + n, 0)
}

// Short time for a message list: "9:41 am" today, "Yesterday", "Mon" this week, else "12 Oct".
export function messageTime(value) {
  if (!value) return ''
  const n = daysSince(value)
  if (n <= 0) return new Date(value).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
  if (n === 1) return 'Yesterday'
  if (n < 7) return formatDate(value, { weekday: 'short' })
  return formatDate(value, { day: 'numeric', month: 'short' })
}

// Clock time of one message, "9:41 am".
export function clockTime(value) {
  return value ? new Date(value).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : ''
}

// Day separator label inside a thread.
export function messageDayLabel(value) {
  const n = daysSince(value)
  if (n <= 0) return 'Today'
  if (n === 1) return 'Yesterday'
  return formatDate(value, n < 300 ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' })
}

/* ---------- Daily check-ins (energy, sleep, soreness, 1 to 5) ---------- */
export const DAILY_SCORES = [
  { key: 'energy', label: 'Energy' },
  { key: 'sleep', label: 'Sleep' },
  // Assumed: 5 = very sore, so a high soreness score is graded like a low energy score.
  { key: 'soreness', label: 'Soreness', invert: true },
]

// Token classes for a 1 to 5 score. Higher is better unless invert.
const SCORE_TONE = {
  1: 'bg-bad-soft text-bad',
  2: 'bg-warn-soft text-warn',
  3: 'bg-surface-2 text-ink',
  4: 'bg-accent-soft text-accent',
  5: 'bg-accent text-on-accent',
}
export function scoreTone(value, invert = false) {
  if (value == null) return ''
  const v = Math.max(1, Math.min(5, Math.round(value)))
  return SCORE_TONE[invert ? 6 - v : v]
}

// The last n local days, oldest first, as "YYYY-MM-DD".
export function lastDays(n, today = toLocalDateStr()) {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)))
}

// A gentle flag when energy or sleep is 2 or lower on 3 of the last 4 days.
// Returns e.g. "Sleep has been low this week", or null.
export function feelingFlag(daily, today = toLocalDateStr()) {
  const days = new Set(lastDays(4, today))
  const recent = (daily ?? []).filter((d) => days.has(d.checkin_date))
  const low = ['energy', 'sleep'].filter((k) => recent.filter((d) => d[k] != null && d[k] <= 2).length >= 3)
  if (low.length === 2) return 'Energy and sleep have been low this week'
  if (low[0] === 'energy') return 'Energy has been low this week'
  if (low[0] === 'sleep') return 'Sleep has been low this week'
  return null
}

/* ---------- How hard a session felt (1 to 10, lib/effort.js) ---------- */
// Takes the session log (session_rpe, or an older session_rating 1 to 5).
export function sessionFelt(log) {
  return effortLine(log)
}

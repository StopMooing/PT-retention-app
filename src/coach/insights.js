// The Insights page's numbers: how many clients are in each group this week and last, who
// moved and why, and who is still on track but showing early signs of slipping. Statuses
// come from the same rule as everywhere else (clientStatus in lib.js), judged as of today
// and as of 7 days ago with only what had happened by then.
import { clientStatus, dayOf, addDays, toLocalDateStr, daysSince, INACTIVE_DAYS } from './lib'
import { daysBetween } from '../client/dates'

export const GROUPS = ['Engaged', 'Drifting', 'At Risk', 'New', 'Inactive']
const RANK = { Engaged: 0, New: 1, Drifting: 2, 'At Risk': 3, Inactive: 4 }

function appDayOn(days, asOf) {
  if (!days) return null
  if (days.last && days.last <= asOf) return days.last
  return days.beforeDate === asOf ? days.before : null
}

// A client (from useCoachClients) as their status stood on `asOf`.
export function statusOn(c, asOf) {
  const upTo = (v) => { const d = dayOf(v); return d && d <= asOf }
  const lastCheckIn = (c.ownCheckins ?? []).map((ci) => ci.submitted_at).filter(upTo).sort().at(-1) ?? null
  return clientStatus({
    lastCheckIn,
    workoutLogs: (c.logs ?? []).filter((w) => upTo(w.logged_at)),
    scheduledWorkouts: c.scheduledWorkouts ?? [],
    since: c.breakSince && c.breakSince <= asOf ? c.breakSince : null,
    lastMessageAt: upTo(c.lastMessageAt) ? c.lastMessageAt : null,
    // Their latest app day by then: the latest overall if it was by then, or the one loaded
    // for that date (last week); otherwise unknown, so not counted.
    lastAppDay: appDayOn(c.appDays, asOf),
    today: asOf,
  })
}

// Why someone is where they are now, in plain words.
// from: the group they were in a week ago, if known.
export function reasonFor(c, status, from) {
  const quiet = c.lastActive ? daysSince(c.lastActive) : null
  if (status === 'New') return 'Not started yet'
  if (status === 'Engaged') {
    const fresh = (c.logs ?? []).some((w) => w.completed && daysSince(w.logged_at) <= 7)
    if (from === 'New') return fresh ? 'Started training' : 'Settled in'
    return fresh ? 'Training again' : 'Back in touch'
  }
  if (status === 'Inactive') return `Nothing for ${quiet} days`
  if (c.missed >= 2 && (quiet == null || quiet < 7)) return `Missed ${c.missed} planned sessions in a row`
  return quiet != null ? `Nothing for ${quiet} days` : 'Gone quiet'
}

// counts: { now: {group: n}, before: {group: n} }; moved: [{ c, from, to, reason, better }].
// Paused and archived clients are left out: a break is not slipping.
export function weekOnWeek(clients, today = toLocalDateStr()) {
  const lastWeek = addDays(today, -7)
  const now = Object.fromEntries(GROUPS.map((g) => [g, 0]))
  const before = Object.fromEntries(GROUPS.map((g) => [g, 0]))
  const moved = []
  for (const c of clients) {
    if (c.archived_at || c.paused) continue
    const a = c.status
    if (!(a in now)) continue
    now[a]++
    // Not a client yet a week ago: no "before".
    if (dayOf(c.created_at) > lastWeek) continue
    const b = statusOn(c, lastWeek)
    if (b in before) before[b]++
    if (a !== b) moved.push({ c, from: b, to: a, reason: reasonFor(c, a, b), better: RANK[a] < RANK[b] })
  }
  moved.sort((x, y) => Number(x.better) - Number(y.better) || x.c.full_name.localeCompare(y.c.full_name))
  return { now, before, moved }
}

// Engaged or new clients with an early sign of slipping, before they show as Drifting.
// extra: { food: { [clientId]: Set of days }, daily: { [clientId]: [{ checkin_date, energy, sleep }] } }
// for the last 14 days. Each sign has a plain reason; a client shows once with all of theirs.
export function earlySigns(clients, extra, today = toLocalDateStr()) {
  const out = []
  const thisWeek = (d) => d && d > addDays(today, -7) && d <= today
  const weekBefore = (d) => d && d > addDays(today, -14) && d <= addDays(today, -7)
  for (const c of clients) {
    if (c.archived_at || c.paused || !['Engaged', 'New'].includes(c.status) || !c.user_id) continue
    const signs = []
    // Planned in the last 7 days up to yesterday, and not done.
    const done = new Set((c.logs ?? []).filter((w) => w.completed && w.scheduled_workout_id).map((w) => w.scheduled_workout_id))
    const missedNow = (c.scheduledWorkouts ?? []).filter((sw) => thisWeek(sw.scheduled_date) && sw.scheduled_date < today && !done.has(sw.id)).length
    if (missedNow >= 1 && c.missed < 2) signs.push(`Missed ${missedNow} planned ${missedNow === 1 ? 'session' : 'sessions'} in the last 7 days`)
    // Food logging that stopped: most days the week before, a day or less this week.
    const food = [...(extra.food?.[c.id] ?? [])]
    const fBefore = food.filter(weekBefore).length
    const fNow = food.filter(thisWeek).length
    if (fBefore >= 4 && fNow <= 1) signs.push(`Food logged ${fNow} of 7 days (was ${fBefore})`)
    // Daily check-ins the same way, and low energy or sleep lately.
    const daily = extra.daily?.[c.id] ?? []
    const dBefore = daily.filter((d) => weekBefore(d.checkin_date)).length
    const dNow = daily.filter((d) => thisWeek(d.checkin_date))
    if (dBefore >= 4 && dNow.length <= 1) signs.push(`Daily check-in ${dNow.length} of 7 days (was ${dBefore})`)
    const recent = [...daily].sort((a, b) => (a.checkin_date < b.checkin_date ? 1 : -1)).slice(0, 3)
    if (recent.length >= 2) {
      const avgOf = (k) => recent.reduce((s, d) => s + (Number(d[k]) || 0), 0) / recent.length
      if (avgOf('energy') <= 2) signs.push('Low energy lately')
      else if (avgOf('sleep') <= 2) signs.push('Short on sleep lately')
    }
    if (c.checkinLate > 0) signs.push(`Weekly check-in ${c.checkinLate} ${c.checkinLate === 1 ? 'day' : 'days'} late`)
    if (signs.length) out.push({ c, signs })
  }
  return out.sort((a, b) => b.signs.length - a.signs.length || a.c.full_name.localeCompare(b.c.full_name))
}

// How long since someone went quiet, for "Inactive" (90+ days): kept for the page's note.
export const quietDays = (c) => (c.lastActive ? daysBetween(c.lastActive, toLocalDateStr()) : null)
export { INACTIVE_DAYS }

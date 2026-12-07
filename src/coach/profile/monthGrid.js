// Month calendars on the coach side (the Calendar tab and a session's Schedule sheet).
// Dates are 'YYYY-MM-DD' local days, built only with the helpers in client/dates.js.
import { addDays, mondayOf, parseDay } from '../../client/dates.js'

// First day of the month that dateStr falls in.
export function monthOf(dateStr) {
  return `${dateStr.slice(0, 7)}-01`
}

// The first day of the month n months after monthStart (n can be negative).
export function shiftMonth(monthStart, n) {
  const d = parseDay(monthStart)
  const m = new Date(d.getFullYear(), d.getMonth() + n, 1)
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`
}

// Whole weeks (Monday first) covering the month: [[7 dates], ...], 4 to 6 rows.
export function monthWeeks(monthStart) {
  const next = shiftMonth(monthStart, 1)
  const weeks = []
  for (let day = mondayOf(monthStart); day < next; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)))
  }
  return weeks
}

export function monthTitle(monthStart) {
  return parseDay(monthStart).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
}

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

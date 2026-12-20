// PT sessions: weekly slots ("Tuesdays 6:00 pm") plus stored sessions (one week of a slot
// marked attended, cancelled or no-show, or a one-off) become one dated list. Coach and
// client screens both use these, so they always show the same sessions.
// Dates are 'YYYY-MM-DD' strings (Adelaide days from toLocalDateStr); worked out in UTC so
// no time zone can shift them.

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
const fmt = (dt) => `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
export const plusDays = (s, n) => { const dt = parse(s); dt.setUTCDate(dt.getUTCDate() + n); return fmt(dt) }
// 1 = Monday ... 7 = Sunday
export const isoWeekday = (s) => parse(s).getUTCDay() || 7

// '18:00:00' -> '6:00 pm'
export function formatTime(t) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

// 'Tuesdays 6:00 pm, 60 min'
export const slotLabel = (s) => `${WEEKDAYS[s.weekday - 1]}s ${formatTime(s.start_time)}, ${s.duration_min} min`

const activeOn = (slot, day) => slot.starts_on <= day && (!slot.ends_on || slot.ends_on >= day) && slot.weekday === isoWeekday(day)

// Every session between from and to (inclusive), sorted by date and time. Each item:
// { key, date, start_time, duration_min, location, slot_id, session (stored row or null), status }
export function sessionsBetween(slots = [], sessions = [], from, to) {
  const out = []
  const stored = new Map(sessions.filter((s) => s.slot_id).map((s) => [`${s.slot_id}|${s.session_date}`, s]))
  for (let day = from; day <= to; day = plusDays(day, 1)) {
    for (const slot of slots) {
      if (!activeOn(slot, day)) continue
      const session = stored.get(`${slot.id}|${day}`) ?? null
      out.push({ key: `${slot.id}|${day}`, date: day, start_time: slot.start_time, duration_min: slot.duration_min, location: slot.location, slot_id: slot.id, session, status: session?.status ?? 'booked' })
    }
  }
  for (const s of sessions) {
    if (s.slot_id || s.session_date < from || s.session_date > to) continue
    out.push({ key: s.id, date: s.session_date, start_time: s.start_time, duration_min: s.duration_min, location: s.location, slot_id: null, session: s, status: s.status })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time))
}

// The next booked session from today on (within 8 weeks), or null.
export function nextSession(slots, sessions, today) {
  return sessionsBetween(slots, sessions, today, plusDays(today, 56)).find((s) => s.status === 'booked') ?? null
}

// Over a past range: how many were attended, missed, cancelled, or still to mark.
export function attendance(slots, sessions, from, to) {
  const list = sessionsBetween(slots, sessions, from, to)
  const count = (st) => list.filter((s) => s.status === st).length
  return { attended: count('attended'), no_show: count('no_show'), cancelled: count('cancelled'), unmarked: count('booked'), total: list.length }
}

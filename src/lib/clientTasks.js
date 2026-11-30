// Check-in tasks (table client_tasks): progress photos, a weigh-in or measurements every few
// weeks. Due on start_date and every every_days after. Done is read from the client's own
// entries, so nothing is ticked by hand: a photo, weigh-in or measurement dated from 2 days
// before the due day counts. Shared by the client's Home, the coach's Overview, the client
// profile and the Clients quick look. Plain functions (tested in clientTasks.test.mjs).
import { addDays, daysBetween, toLocalDateStr } from '../client/dates.js'

export const TASK_KINDS = {
  photos: { label: 'Progress photos', short: 'photos', how: 'Front, side and back, same spot and light as last time.' },
  weigh_in: { label: 'Weigh-in', short: 'weigh-in', how: 'First thing in the morning, before you eat or drink.' },
  measurements: { label: 'Measurements', short: 'measurements', how: 'Waist, hips, chest, arm and thigh.' },
}
export const TASK_EVERY = [[7, 'Every week'], [14, 'Every 2 weeks'], [28, 'Every 4 weeks']]
export const everyLabel = (days) => TASK_EVERY.find(([d]) => d === days)?.[1] ?? `Every ${days} days`

const GRACE_BEFORE = 2 // an entry this many days before the due day counts
const DUE_FOR = 2 // days after the due day it shows as due before it counts as late

// state: 'upcoming' (first due day still ahead), 'done' (this round is done), 'due' (due
// today or in the last 2 days), 'late' (more than 2 days past). due: this round's day.
// next: the next round's day. late: days past due. doneOn: the entry that counted.
export function taskStatus(task, entryDates, today = toLocalDateStr()) {
  const every = Number(task.every_days) || 7
  if (today < task.start_date) return { state: 'upcoming', due: task.start_date, next: task.start_date, late: 0 }
  const rounds = Math.floor(daysBetween(task.start_date, today) / every)
  const due = addDays(task.start_date, rounds * every)
  const next = addDays(due, every)
  const from = addDays(due, -GRACE_BEFORE)
  const hit = (entryDates ?? []).filter((d) => d && d >= from && d <= today).sort().pop()
  if (hit) return { state: 'done', due, next, late: 0, doneOn: hit }
  const late = daysBetween(due, today)
  return { state: late > DUE_FOR ? 'late' : 'due', due, next, late }
}


// The line shown for a task: "Done Tue 1 Dec", "Due today", "Due Thu", "4 days late".
export function taskLine(st, fmt) {
  if (st.state === 'done') return `Done ${fmt(st.doneOn)}, next ${fmt(st.next)}`
  if (st.state === 'upcoming') return `First one ${fmt(st.due)}`
  if (st.late === 0) return 'Due today'
  if (st.state === 'due') return `Due ${fmt(st.due)}`
  return `${st.late} days late`
}

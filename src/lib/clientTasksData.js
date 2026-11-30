// Reading check-in tasks and the entries that complete them (rules in clientTasks.js).
import { supabase } from '../supabase'
import { addDays, toLocalDateStr } from '../client/dates.js'
import { fetchAllPages } from './exerciseLibrary'
import { taskStatus } from './clientTasks'

export async function fetchTasks(clientIds) {
  if (!clientIds?.length) return []
  const { data, error } = await supabase.from('client_tasks').select('id, client_id, kind, every_days, start_date, active, created_at').in('client_id', clientIds).eq('active', true)
  if (error) { console.error('Tasks load error:', error); return [] }
  return data ?? []
}

// { [clientId]: { photos: [...dates], weigh_in: [...], measurements: [...] } } for the kinds
// the tasks use, over the last 100 days (enough for the longest gap between rounds).
export async function fetchTaskEntries(tasks) {
  const out = {}
  if (!tasks?.length) return out
  const since = addDays(toLocalDateStr(), -100)
  const idsFor = (kind) => [...new Set(tasks.filter((t) => t.kind === kind).map((t) => t.client_id))]
  const read = async (kind, table, col) => {
    const ids = idsFor(kind)
    if (!ids.length) return
    const { data, error } = await fetchAllPages((a, b) => supabase.from(table).select(`client_id, ${col}`).in('client_id', ids).gte(col, since).order(col).range(a, b))
    if (error) console.error(`Task entries (${table}) error:`, error)
    for (const r of data ?? []) ((out[r.client_id] ||= {})[kind] ||= []).push(r[col])
  }
  await Promise.all([
    read('photos', 'progress_photos', 'taken_date'),
    read('weigh_in', 'body_weight_logs', 'logged_date'),
    read('measurements', 'body_measurements', 'measured_on'),
  ])
  return out
}

// Each task with its status: [{ ...task, st }].
export function withStatus(tasks, entries, today = toLocalDateStr()) {
  return (tasks ?? []).map((t) => ({ ...t, st: taskStatus(t, entries?.[t.client_id]?.[t.kind], today) }))
}

export async function addTask({ clientId, kind, everyDays, startDate, coachId }) {
  const { data, error } = await supabase.from('client_tasks')
    .insert({ client_id: clientId, kind, every_days: everyDays, start_date: startDate, created_by: coachId })
    .select('id, client_id, kind, every_days, start_date, active, created_at').single()
  if (error) console.error('Add task error:', error)
  return { data, error }
}

export async function stopTask(id) {
  const { error } = await supabase.from('client_tasks').update({ active: false }).eq('id', id)
  if (error) console.error('Stop task error:', error)
  return { error }
}

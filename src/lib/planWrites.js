// Puts a calendar plan (from programPlan in schedule.js) on a client's calendar. Shared by
// the client app and the coach side. Same scheduled_workouts columns as everywhere else.
import { supabase } from '../supabase'
import { toLocalDateStr } from '../client/dates.js'

// One read to find sessions already there (same workout on the same day, which are
// skipped), then one insert for the rest. select: columns to return for the new rows.
// Returns { data, error, count }.
export async function insertPlannedSessions({ clientId, createdBy, plan, select }) {
  if (!plan?.length) return { data: [], error: null, count: 0 }
  const dates = plan.map((p) => p.scheduled_date).sort()
  const ids = [...new Set(plan.map((p) => p.program_workout_id))]
  const { data: existing, error: readError } = await supabase
    .from('scheduled_workouts')
    .select('program_workout_id, scheduled_date')
    .eq('client_id', clientId)
    .in('program_workout_id', ids)
    .gte('scheduled_date', dates[0])
    .lte('scheduled_date', dates[dates.length - 1])
  if (readError) {
    console.error('Read schedule error:', readError)
    return { data: [], error: readError, count: 0 }
  }
  const taken = new Set((existing ?? []).map((r) => `${r.program_workout_id}_${r.scheduled_date}`))
  const rows = plan
    .filter((p) => !taken.has(`${p.program_workout_id}_${p.scheduled_date}`))
    .map((p) => ({ client_id: clientId, program_workout_id: p.program_workout_id, custom_workout_id: null, scheduled_date: p.scheduled_date, created_by: createdBy }))
  if (rows.length === 0) return { data: [], error: null, count: 0 }
  const query = supabase.from('scheduled_workouts').insert(rows)
  const { data, error } = select ? await query.select(select) : await query
  if (error) {
    console.error('Schedule program error:', error)
    return { data: [], error, count: 0 }
  }
  return { data: data ?? [], error: null, count: rows.length }
}

// Takes a program's upcoming sessions off one client's calendar when the program is stopped,
// swapped or removed (client app and coach side alike). Removes that client's sessions of
// the program's workouts dated fromDate or later that haven't been done (a completed log
// for the session). Done and earlier sessions stay. keep: plan rows
// ({ program_workout_id, scheduled_date }) to leave alone, for when the same program goes
// straight back on. Returns { error, ids } (ids: the sessions removed).
export async function clearUpcoming({ clientId, programId, fromDate = toLocalDateStr(), keep = [] }) {
  const none = { error: null, ids: [] }
  if (!clientId || !programId) return none
  const fail = (what, error) => { console.error(`Clear upcoming sessions (${what}) error:`, error); return { error, ids: [] } }

  const { data: days, error: dayError } = await supabase.from('program_workouts').select('id').eq('program_id', programId)
  if (dayError) return fail('program days', dayError)
  const pwIds = (days ?? []).map((d) => d.id)
  if (pwIds.length === 0) return none

  const { data: sessions, error: swError } = await supabase
    .from('scheduled_workouts')
    .select('id, program_workout_id, scheduled_date')
    .eq('client_id', clientId)
    .in('program_workout_id', pwIds)
    .gte('scheduled_date', fromDate)
  if (swError) return fail('sessions', swError)
  if (!sessions?.length) return none

  const { data: logs, error: logError } = await supabase
    .from('workout_logs')
    .select('scheduled_workout_id')
    .eq('client_id', clientId)
    .eq('completed', true)
    .in('scheduled_workout_id', sessions.map((s) => s.id))
  if (logError) return fail('logs', logError)
  const done = new Set((logs ?? []).map((l) => l.scheduled_workout_id))
  const kept = new Set(keep.map((p) => `${p.program_workout_id}_${p.scheduled_date}`))
  const ids = sessions
    .filter((s) => !done.has(s.id) && !kept.has(`${s.program_workout_id}_${s.scheduled_date}`))
    .map((s) => s.id)
  if (ids.length === 0) return none

  const { error } = await supabase.from('scheduled_workouts').delete().eq('client_id', clientId).in('id', ids)
  if (error) return fail('delete', error)
  return { error: null, ids }
}

// Gives a client a block in one database step (assign_block): copies the source (or starts
// blank), starts it now or lines it up when startDate is after today, takes the current
// block's sessions off from the switch, and puts plan on the calendar. plan: rows from
// programPlan over the SOURCE's days (days), matched to the copy by week and day.
// Returns { data: { program_id, assignment_id, queued }, error }.
export async function assignBlock({ clientId, sourceId = null, name = null, startDate, endDate, plan = [], days = [], copy = false }) {
  const byId = new Map(days.map((d) => [d.id, d]))
  const sessions = plan
    .map((p) => {
      const d = byId.get(p.program_workout_id)
      return d ? { week: d.week_number || 1, day: d.day_number, date: p.scheduled_date } : null
    })
    .filter(Boolean)
  const { data, error } = await supabase.rpc('assign_block', {
    p_client: clientId, p_source: sourceId, p_name: name, p_start: startDate, p_end: endDate,
    p_today: toLocalDateStr(), p_sessions: sessions, p_copy: copy,
  })
  if (error) console.error('assign_block', error)
  return { data: data ?? null, error }
}

// Copied from another client with "Keep their weights" off: every weight target in the
// program goes empty (sets, reps, rest and RPE stay), so one client's kilos are not handed to
// another. Returns { error }.
export async function clearProgramWeights(programId) {
  const { data: days } = await supabase.from('program_workouts').select('id').eq('program_id', programId)
  const dayIds = (days ?? []).map((d) => d.id)
  if (!dayIds.length) return { error: null }
  const { data: exs } = await supabase.from('workout_exercises').select('id').in('program_workout_id', dayIds)
  const exIds = (exs ?? []).map((e) => e.id)
  if (!exIds.length) return { error: null }
  const [a, b] = await Promise.all([
    supabase.from('workout_exercise_sets').update({ weight_kg: null }).in('workout_exercise_id', exIds),
    supabase.from('workout_exercise_week_sets').update({ weight_kg: null }).in('workout_exercise_id', exIds),
  ])
  const error = a.error || b.error
  if (error) console.error('Clear weights error:', error)
  return { error }
}

// Chosen sessions from another program (a partner's, say) added to the end of a week of the
// program being built (copy_days). Returns { data: how many were added, error }.
export async function copyDaysInto(targetProgramId, week, dayIds, keepWeights) {
  const { data, error } = await supabase.rpc('copy_days', { p_target: targetProgramId, p_week: week, p_days: dayIds, p_keep_weights: !!keepWeights })
  if (error) console.error('copy_days error:', error)
  return { data, error }
}

// The programs a client has had, newest first, for copying from them: [{ id, name, label, start, end }].
export async function clientPrograms(clientId) {
  const { data, error } = await supabase.from('program_assignments')
    .select('program_id, start_date, end_date, is_active, queued, programs(id, name)')
    .eq('client_id', clientId).order('start_date', { ascending: false })
  if (error) { console.error('Client programs error:', error); return [] }
  const seen = new Set()
  return (data ?? []).filter((a) => a.programs && !seen.has(a.program_id) && seen.add(a.program_id)).map((a) => ({
    id: a.program_id,
    name: a.programs.name,
    label: a.is_active ? 'current' : a.queued ? 'up next' : 'earlier',
    start: a.start_date,
    end: a.end_date,
  }))
}

// The coach's other clients who have at least one program, to copy from: [{ id, full_name }].
export async function clientsWithPrograms(coachId, exceptClientId = null) {
  const [{ data: people }, { data: rows }] = await Promise.all([
    supabase.from('clients').select('id, full_name').eq('pt_id', coachId).is('archived_at', null).order('full_name'),
    supabase.from('program_assignments').select('client_id'),
  ])
  const have = new Set((rows ?? []).map((r) => r.client_id))
  return (people ?? []).filter((c) => c.id !== exceptClientId && have.has(c.id))
}

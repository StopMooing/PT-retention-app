// Reads for the client app. Each returns plain data; ClientApp keeps it in state.
// Same tables, columns and filters as before the redesign.
import { supabase } from '../supabase'
import { FOOD_LOG_SELECT } from '../lib/meals'
import { toLocalDateStr, addDays } from './dates'
import { liftBests } from '../lib/exerciseLoad.js'

const SW_SELECT = 'id, scheduled_date, program_workout_id, custom_workout_id, created_by, created_at, program_workouts(id, name, day_number, week_number), saved_workouts(id, name, content)'
// Each program exercise with its set rows (one per planned set) and superset group.
const EX_SELECT = 'id, sets, reps, rest_seconds, notes, order_index, superset_group, exercises(id, name, muscle_group, equipment, category), workout_exercise_sets(set_number, set_type, reps, weight_kg, rpe, rest_seconds), workout_exercise_week_sets(week_number, set_number, set_type, reps, weight_kg, rpe, rest_seconds)'

// Program days in order: week 1 day 1, week 1 day 2, ... then week 2.
const byWeekDay = (a, b) => (a.week_number ?? 1) - (b.week_number ?? 1) || (a.day_number ?? 0) - (b.day_number ?? 0)

// Scheduled sessions from a year back to 13 weeks ahead (an 8-week program started next
// Monday fits). The Training week arrows stop at the same window (SCHEDULE_WINDOW).
export const SCHEDULE_WINDOW = { back: 364, ahead: 91 }
export async function fetchScheduled(clientId) {
  const today = toLocalDateStr()
  const { data } = await supabase
    .from('scheduled_workouts')
    .select(SW_SELECT)
    .eq('client_id', clientId)
    .gte('scheduled_date', addDays(today, -SCHEDULE_WINDOW.back))
    .lte('scheduled_date', addDays(today, SCHEDULE_WINDOW.ahead))
    .order('scheduled_date', { ascending: true })
  return (data ?? []).map((sw) => ({
    ...sw,
    program_workouts: sw.program_workouts ?? (sw.saved_workouts ? { name: sw.saved_workouts.name, day_number: 0 } : null),
    _isCustom: !!sw.custom_workout_id,
    _customWorkout: sw.saved_workouts ?? null,
  }))
}

// Exercises for each program workout id: { [id]: rows }
// One request for all of them.
// The program queries are the heaviest the app makes. After a quiet spell the database
// can take several seconds over the first one, so give up on a slow try after a few
// seconds and ask once more (the second try is usually quick).
const timed = (query, ms) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? query.abortSignal(AbortSignal.timeout(ms)) : query)
async function retryOnce(run) {
  const first = await run(6000)
  if (!first.error) return first
  console.warn('Slow or failed load, trying again:', first.error.message)
  return run(10000)
}

export async function fetchExercisesFor(programWorkoutIds) {
  const exMap = Object.fromEntries(programWorkoutIds.map((id) => [id, []]))
  if (programWorkoutIds.length === 0) return exMap
  const { data, error } = await retryOnce((ms) => timed(supabase
    .from('workout_exercises')
    .select(`program_workout_id, ${EX_SELECT}`)
    .in('program_workout_id', programWorkoutIds)
    .order('order_index', { ascending: true }), ms))
  if (error) console.error('Exercises load error:', error)
  for (const row of data ?? []) (exMap[row.program_workout_id] ||= []).push(row)
  return exMap
}

export async function fetchWorkoutLogs(clientId) {
  const { data } = await supabase
    .from('workout_logs')
    .select('id, completed, program_workout_id, scheduled_workout_id, logged_at, completed_at, total_volume_kg')
    .eq('client_id', clientId)
    .eq('completed', true)
  return data ?? []
}

// Food logs for a range of days (default: the last 90, which every screen but an old day
// in the Nutrition tab needs). Never "everything": a busy logger passes the 1,000 row cap.
export const FOOD_DAYS = 90
export async function fetchFoodLogs(clientId, { from, to } = {}) {
  const today = toLocalDateStr()
  let q = supabase.from('food_logs').select(FOOD_LOG_SELECT).eq('client_id', clientId).gte('logged_at', from ?? addDays(today, -(FOOD_DAYS - 1)))
  if (to) q = q.lte('logged_at', to)
  const { data, error } = await q.order('logged_at', { ascending: false })
  if (error) console.error('Food logs load error:', error)
  return data ?? []
}

export async function fetchWeightLogs(clientId) {
  const { data } = await supabase.from('body_weight_logs').select('id, weight_kg, logged_date, logged_by, created_at').eq('client_id', clientId).order('logged_date', { ascending: false })
  return data ?? []
}

// Personal bests (estimated 1RM etc.) and the heaviest sets, for the Strength section.
export async function fetchStrength(clientId) {
  const [{ data: pbs }, { data: sets }] = await Promise.all([
    supabase.from('personal_bests').select('id, exercise_id, pb_type, value, achieved_at, exercises(name, equipment)').eq('client_id', clientId),
    supabase.from('workout_set_logs').select('exercise_id, weight_kg, exercises!workout_set_logs_exercise_id_fkey(name)').eq('client_id', clientId).gt('weight_kg', 0).order('weight_kg', { ascending: false }).limit(1000),
  ])
  return { personalBests: liftBests(pbs), heavySets: sets ?? [] }
}

export async function fetchResources(ptId) {
  // pt_id is nullable (solo clients have no coach), so the created_by filter is only added
  // when a pt_id exists. A null pt_id would make the invalid filter "created_by.eq.undefined".
  const filter = ptId ? `is_global.eq.true,created_by.eq.${ptId}` : 'is_global.eq.true'
  const { data, error } = await supabase.from('resources').select('*').or(filter).order('created_at', { ascending: false })
  if (error) console.error('Failed to load resources:', error.message, '| filter:', filter)
  return data ?? []
}

// The client's active program (if any), its days and each day's exercises, in one request
// (the program, its days and their exercises come back nested) instead of three in a row.
// assigned_by tells a coach's program apart from one the client started themselves.
export async function fetchAssignment(clientId) {
  const { data, error } = await retryOnce((ms) => timed(supabase
    .from('program_assignments')
    .select(`id, start_date, end_date, assigned_by, programs(id, name, description, program_workouts(id, name, day_number, week_number, workout_exercises(program_workout_id, ${EX_SELECT})))`)
    .eq('client_id', clientId)
    .eq('is_active', true)
    .maybeSingle(), ms))
  if (error) console.error('Program load error:', error)
  // A block lined up next: its start day, so its sessions read their own week numbers.
  const { data: next } = await supabase.from('program_assignments').select('start_date')
    .eq('client_id', clientId).eq('queued', true).order('start_date').limit(1)
  const nextStart = next?.[0]?.start_date ?? null
  if (!data?.programs) return { assignment: data ?? null, programWorkouts: [], exercises: {}, nextStart }
  const { program_workouts: days = [], ...program } = data.programs
  const sorted = [...(days ?? [])].sort(byWeekDay)
  const exercises = {}
  for (const d of sorted) {
    exercises[d.id] = [...(d.workout_exercises ?? [])].sort((a, b) => (a.order_index ?? Infinity) - (b.order_index ?? Infinity))
  }
  return {
    assignment: { ...data, programs: program },
    programWorkouts: sorted.map(({ id, name, day_number, week_number }) => ({ id, name, day_number, week_number })),
    exercises,
    nextStart,
  }
}

// What a client can pick from beyond their own plan. Without a coach: the on-demand library
// (single workouts and multi-day programs any member can use). With a coach: the coach's
// Workouts (single sessions to add as an extra day) only, unless the coach lets this client
// browse the on-demand programs too (clients.can_browse_programs). Any error means
// "nothing extra": the sections stay hidden. Coach workouts come first and say so (fromCoach).
export async function fetchOnDemand({ coachId = null, browse = true } = {}) {
  const empty = { workouts: [], programs: [], exercises: {} }
  try {
    const cols = `id, name, description, kind, created_by, is_on_demand, program_workouts(id, name, day_number, week_number, workout_exercises(${EX_SELECT}))`
    const [lib, coach] = await Promise.all([
      browse
        ? retryOnce((ms) => timed(supabase.from('programs').select(cols).eq('is_on_demand', true).order('name', { ascending: true }), ms))
        : Promise.resolve({ data: [] }),
      coachId
        ? retryOnce((ms) => timed(supabase.from('programs').select(cols).eq('created_by', coachId).eq('kind', 'workout').eq('is_on_demand', false).is('client_id', null).order('name', { ascending: true }), ms))
        : Promise.resolve({ data: [] }),
    ])
    if (lib.error) console.warn('On-demand library not available:', lib.error.message)
    if (coach.error) console.warn('Coach workouts not available:', coach.error.message)
    const exercises = {}
    const rows = [...(coach.data ?? []), ...(lib.data ?? [])].map((p) => {
      const days = [...(p.program_workouts ?? [])].sort(byWeekDay)
      for (const d of days) exercises[d.id] = [...(d.workout_exercises ?? [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
      return { id: p.id, name: p.name, description: p.description, kind: p.kind, fromCoach: !!coachId && p.created_by === coachId && !p.is_on_demand, days: days.map(({ id, name, day_number, week_number }) => ({ id, name, day_number, week_number })) }
    })
    return {
      workouts: rows.filter((p) => p.kind === 'workout' && p.days.length > 0),
      programs: rows.filter((p) => p.kind === 'program' && p.days.length > 0),
      exercises,
    }
  } catch (e) {
    console.warn('On-demand library not available:', e)
    return empty
  }
}

// Programs the client made themselves (from scratch or as their own copy of another),
// newest first, in the same shape as the on-demand ones.
export async function fetchMyPrograms(userId) {
  const empty = { programs: [], exercises: {} }
  if (!userId) return empty
  const { data, error } = await supabase
    .from('programs')
    .select(`id, name, description, created_at, program_workouts(id, name, day_number, week_number, workout_exercises(${EX_SELECT}))`)
    .eq('created_by', userId)
    .eq('is_on_demand', false)
    .order('created_at', { ascending: false })
  if (error) { console.error('My programs load error:', error); return empty }
  const exercises = {}
  const programs = (data ?? []).map((p) => {
    const days = [...(p.program_workouts ?? [])].sort(byWeekDay)
    for (const d of days) exercises[d.id] = [...(d.workout_exercises ?? [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
    return { id: p.id, name: p.name, description: p.description, mine: true, days: days.map(({ id, name, day_number, week_number }) => ({ id, name, day_number, week_number })) }
  })
  return { programs, exercises }
}

// The coach's photo (profiles.photo_url), or null.
export async function fetchCoachPhoto(ptId) {
  if (!ptId) return null
  const { data, error } = await supabase.from('profiles').select('photo_url').eq('id', ptId).maybeSingle()
  if (error) { console.warn('Coach photo not available:', error.message); return null }
  return data?.photo_url || null
}

// The coach's first name for Home. Clients can read it once the on_demand_library
// migration is applied; until then no row comes back and Home says "your coach".
export async function fetchCoachName(ptId) {
  if (!ptId) return null
  try {
    const { data, error } = await supabase.from('profiles').select('full_name').eq('id', ptId).maybeSingle()
    if (error) { console.warn('Coach name not available:', error.message); return null }
    return data?.full_name?.trim().split(/\s+/)[0] || null
  } catch (e) {
    console.warn('Coach name not available:', e)
    return null
  }
}

// Daily check-ins ("How are you today?") for the last five weeks, newest first.
export async function fetchDailyCheckins(clientId) {
  const { data, error } = await supabase
    .from('daily_checkins')
    .select('id, checkin_date, energy, sleep, soreness, sore_spots, note, created_at')
    .eq('client_id', clientId)
    .gte('checkin_date', addDays(toLocalDateStr(), -35))
    .order('checkin_date', { ascending: false })
  if (error) console.error('Daily check-ins load error:', error)
  return data ?? []
}

// Water for one day. null when it could not be read, so a blip never shows as zero.
export async function fetchWaterLogs(clientId, date) {
  const { data, error } = await supabase.from('water_logs').select('id, amount_ml, logged_by, created_at').eq('client_id', clientId).eq('logged_date', date)
  if (error) { console.error('Water load error:', error); return null }
  return data ?? []
}

// The meal plan the coach set (NutritionPlanner), with its meals and foods. Null when there
// is none. While it is active it is the client's plan and its calories are the target.
export async function fetchCoachMealPlan(clientId, ptId) {
  if (!ptId) return null
  const { data, error } = await supabase
    .from('meal_plans')
    .select('id, name, description, daily_calories, protein_target_g, carbs_target_g, fats_target_g, meals(id, name, meal_time, order_index, meal_foods(id, food_name, brand, serving_size_g, calories, protein_g, carbs_g, fats_g))')
    .eq('client_id', clientId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) { console.error('Meal plan load error:', error); return null }
  return data?.[0] ?? null
}

export async function fetchByClient(table, clientId, orderCol) {
  const { data } = await supabase.from(table).select('*').eq('client_id', clientId).order(orderCol, { ascending: false })
  return data ?? []
}

// The client's own record. The app shell starts this while it checks the role, so by the
// time the client screens load it is usually already here. Used once, then forgotten, so
// a later visit always reads fresh.
const pendingRow = new Map()
// A Supabase query only runs once awaited, and runs again each time: .then() here starts
// it now and makes one result that can be awaited later.
function queryClientRow(userId) {
  return supabase.from('clients').select('*').eq('user_id', userId).maybeSingle().then((r) => r)
}
export function prefetchClientRow(userId) {
  if (!pendingRow.has(userId)) pendingRow.set(userId, queryClientRow(userId))
}
export function fetchClientRow(userId) {
  const p = pendingRow.get(userId)
  pendingRow.delete(userId)
  return p ?? queryClientRow(userId)
}

// The client id and coach id from the last visit, so everything else can start loading at
// the same moment as the client record instead of after it. Checked against the record
// before anything is used.
const hintKey = (userId) => `unfnshd-client-${userId}`
export function readClientHint(userId) {
  try {
    const h = JSON.parse(localStorage.getItem(hintKey(userId)) || 'null')
    return h?.id ? h : null
  } catch { return null }
}
export function writeClientHint(userId, row) {
  try { localStorage.setItem(hintKey(userId), JSON.stringify({ id: row.id, pt_id: row.pt_id ?? null })) } catch { /* storage unavailable */ }
}

// One glass (or bottle) of water for a day, logged by the client. Returns the new row, or
// null when it didn't save. Home and the Nutrition water card both add through this.
export async function addWater(client, date, ml) {
  const { data, error } = await supabase.from('water_logs')
    .insert({ client_id: client.id, logged_by: client.user_id, amount_ml: ml, logged_date: date })
    .select('id, amount_ml, logged_by, created_at').single()
  if (error) { console.error('Water add error:', error); return null }
  return data
}

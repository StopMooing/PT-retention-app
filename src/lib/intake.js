// The starting questions a client answers once they have claimed their account (table
// client_intake, one row per client). The client fills them in from Home; the coach reads
// the answers on the client's Overview. Labels live here so both sides word them the same.
import { supabase } from '../supabase'

export const INTAKE_GOALS = [
  ['strength', 'Get stronger'], ['muscle', 'Build muscle'], ['fat_loss', 'Lose body fat'],
  ['fitness', 'Get fitter'], ['move', 'Move better, less pain'], ['sport', 'Train for a sport or event'],
  ['confidence', 'Feel more confident'],
]
export const INTAKE_EQUIPMENT = [
  ['full_gym', 'A full gym'], ['home_gym', 'A home gym'], ['dumbbells', 'Some dumbbells'], ['bodyweight', 'No equipment'],
]
export const INTAKE_EXPERIENCE = [
  ['new', 'New to training'], ['some', 'Some experience'], ['experienced', 'I train regularly'],
]
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const label = (list, v) => list.find(([k]) => k === v)?.[1] ?? null

const COLS = 'client_id, goals, goal_note, injuries, days_per_week, training_days, equipment, experience, created_at, updated_at'

export async function fetchIntake(clientId) {
  const { data, error } = await supabase.from('client_intake').select(COLS).eq('client_id', clientId).maybeSingle()
  if (error) { console.error('Starting answers load error:', error); return { data: null, error } }
  return { data, error: null }
}

export async function saveIntake(clientId, answers) {
  const row = {
    client_id: clientId,
    goals: answers.goals ?? [],
    goal_note: answers.goal_note?.trim().slice(0, 1000) || null,
    injuries: answers.injuries?.trim().slice(0, 1000) || null,
    // The weekdays they can train (1 Monday .. 7 Sunday); days a week is how many.
    training_days: answers.training_days?.length ? [...answers.training_days].sort((a, b) => a - b) : null,
    days_per_week: answers.training_days?.length || answers.days_per_week || null,
    equipment: answers.equipment || null,
    experience: answers.experience || null,
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await supabase.from('client_intake').upsert(row, { onConflict: 'client_id' }).select(COLS).single()
  if (error) console.error('Starting answers save error:', error)
  return { data, error }
}

// Just the weekdays they can train (1 Monday .. 7 Sunday), changed later from Profile. Their
// other starting answers stay as they are. Returns { data, error }.
export async function saveTrainingDays(clientId, days) {
  const training_days = [...days].sort((a, b) => a - b)
  const fields = { training_days, days_per_week: training_days.length, updated_at: new Date().toISOString() }
  const { data: had } = await supabase.from('client_intake').select('client_id').eq('client_id', clientId).maybeSingle()
  const res = had
    ? await supabase.from('client_intake').update(fields).eq('client_id', clientId).select(COLS).single()
    : await supabase.from('client_intake').insert({ client_id: clientId, ...fields }).select(COLS).single()
  if (res.error) console.error('Training days save error:', res.error)
  return res
}

// The answers as label and text pairs, only the ones given: [{ label, text }].
export function intakeLines(row) {
  if (!row) return []
  return [
    row.goals?.length && { label: 'Goals', text: row.goals.map((g) => label(INTAKE_GOALS, g)).filter(Boolean).join(', ') },
    row.goal_note && { label: 'In their words', text: row.goal_note },
    row.injuries && { label: 'Injuries or pain', text: row.injuries },
    row.training_days?.length ? { label: 'Can train', text: row.training_days.map((d) => WEEKDAYS[d - 1]).join(', ') } : row.days_per_week && { label: 'Days a week', text: String(row.days_per_week) },
    row.equipment && { label: 'Trains with', text: label(INTAKE_EQUIPMENT, row.equipment) },
    row.experience && { label: 'Experience', text: label(INTAKE_EXPERIENCE, row.experience) },
  ].filter(Boolean)
}

// "Later" hides the Home card on this phone for 3 days.
const laterKey = (clientId) => `unfnshd-intake-later-${clientId}`
export function intakeLater(clientId) {
  try { return Date.now() - Number(localStorage.getItem(laterKey(clientId)) || 0) < 3 * 864e5 } catch { return false }
}
export function setIntakeLater(clientId) {
  try { localStorage.setItem(laterKey(clientId), String(Date.now())) } catch { /* storage blocked */ }
}

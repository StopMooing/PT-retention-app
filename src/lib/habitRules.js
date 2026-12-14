// Rules every way of giving a habit follows (Habits page, a client's calendar).
import { supabase } from '../supabase'

// Water has its own daily target and log on the Nutrition tab, so it is never a habit too:
// two water goals would disagree.
export const WATER_NOTE = 'Water has its own daily target on the Nutrition tab, so it isn\'t a habit. Set it there.'
export function isWaterHabit(name) {
  return /\bwater\b/i.test(String(name ?? ''))
}

// The clients (of clientIds) who already have an active habit by this name, any case.
export async function clientsWithHabit(clientIds, name) {
  if (!clientIds.length) return new Set()
  const { data, error } = await supabase.from('habits').select('client_id, name').in('client_id', clientIds).eq('is_active', true)
  if (error) { console.error('Habit check error:', error); return new Set() }
  const want = String(name).trim().toLowerCase()
  return new Set((data ?? []).filter((h) => String(h.name).trim().toLowerCase() === want).map((h) => h.client_id))
}

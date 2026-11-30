// The coach's reach-out log (table reach_outs): every Reach out, follow-up and welcome back,
// in the app or by text, with an optional "remind me if no reply" day. The database marks
// came_back_at itself the moment the client does anything, so a follow-up never shows for
// someone who already replied or trained. Only the coach can read or write these.
import { supabase } from '../supabase'
import { addDays, toLocalDateStr } from './lib'

const SELECT = 'id, client_id, kind, channel, body, sent_at, remind_on, came_back_at, closed_at'

// The last 90 days for these clients, newest first.
export async function fetchReachOuts(clientIds) {
  if (!clientIds?.length) return []
  const since = new Date()
  since.setDate(since.getDate() - 90)
  const { data, error } = await supabase
    .from('reach_outs')
    .select(SELECT)
    .in('client_id', clientIds)
    .gte('sent_at', since.toISOString())
    .order('sent_at', { ascending: false })
  if (error) { console.error('Reach-outs load error:', error); return [] }
  return data ?? []
}

// The newest reach-out per client: { [clientId]: row }.
export function latestByClient(reachOuts) {
  const out = {}
  for (const r of reachOuts ?? []) if (!out[r.client_id]) out[r.client_id] = r
  return out
}

// Log reach-outs after they are sent. Earlier open ones to the same clients are closed
// first, so only the newest can ask for a follow-up. A failed log never stops a message
// that already went: it is only reported in the console. Returns the new rows.
export async function logReachOuts({ clientIds, kind, channel, bodies, remindDays }) {
  if (!clientIds?.length) return []
  await supabase
    .from('reach_outs')
    .update({ closed_at: new Date().toISOString() })
    .in('client_id', clientIds)
    .is('closed_at', null)
    .is('came_back_at', null)
  const remind_on = remindDays > 0 ? addDays(toLocalDateStr(), remindDays) : null
  const { data, error } = await supabase
    .from('reach_outs')
    .insert(clientIds.map((client_id, i) => ({ client_id, kind, channel, body: bodies?.[i] ?? null, remind_on })))
    .select(SELECT)
  if (error) { console.error('Reach-out log error:', error); return [] }
  return data ?? []
}

// "Not now" on a follow-up: the reminder goes away, the log stays.
export async function closeReachOut(id) {
  const { error } = await supabase.from('reach_outs').update({ closed_at: new Date().toISOString() }).eq('id', id)
  if (error) console.error('Reach-out close error:', error)
  return !error
}

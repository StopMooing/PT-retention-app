// The AI summary of one weekly check-in, for the coach (api/chat.js, mode checkin_brief).
// Everything is read with the coach's own token, so row level security decides what can be
// seen; the summary is kept in checkin_briefs so it is made once per check-in.
// Files starting with _ in api/ are not routes of their own.

const DAY = 86400000
const iso = (ms) => new Date(ms).toISOString()
// A day as the client lives it (Adelaide), not UTC: an 8 pm dinner is that day's dinner.
const ADL = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Adelaide', year: 'numeric', month: '2-digit', day: '2-digit' })
const localDay = (t) => ADL.format(new Date(t))
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null)
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10)
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'The client'

// The week before the check-in, as plain facts. No full names, emails or phone numbers.
export async function gatherWeek(db, checkin, client) {
  const end = new Date(checkin.submitted_at || checkin.created_at).getTime()
  const from = end - 7 * DAY
  const day = (ms) => localDay(ms)
  const [prev, planned, logs, daily, weights, foods, bests] = await Promise.all([
    db.from('checkins').select('training_score, energy_score, mood_score, notes, blocker, submitted_at').eq('client_id', client.id).lt('submitted_at', iso(end)).neq('id', checkin.id).order('submitted_at', { ascending: false }).limit(1),
    db.from('scheduled_workouts').select('id, scheduled_date').eq('client_id', client.id).gte('scheduled_date', day(from)).lte('scheduled_date', day(end)),
    db.from('workout_logs').select('logged_at, completed, total_volume_kg, session_rpe, notes').eq('client_id', client.id).eq('completed', true).gte('logged_at', iso(from)).lte('logged_at', iso(end)),
    db.from('daily_checkins').select('checkin_date, energy, sleep, soreness, note, sore_spots').eq('client_id', client.id).gte('checkin_date', day(from)).lte('checkin_date', day(end)),
    db.from('body_weight_logs').select('logged_date, weight_kg').eq('client_id', client.id).gte('logged_date', day(end - 28 * DAY)).lte('logged_date', day(end)).order('logged_date'),
    db.from('food_logs').select('logged_at, calories, protein_g').eq('client_id', client.id).gte('logged_at', iso(from)).lte('logged_at', iso(end)),
    db.from('personal_bests').select('pb_type, value, achieved_at, exercises(name)').eq('client_id', client.id).eq('pb_type', '1rm').gte('achieved_at', iso(from)).lte('achieved_at', iso(end)),
  ])
  const foodDays = {}
  for (const f of foods.data ?? []) {
    const d = localDay(f.logged_at)
    ;(foodDays[d] ||= { kcal: 0, p: 0 }).kcal += Number(f.calories) || 0
    foodDays[d].p += Number(f.protein_g) || 0
  }
  const fd = Object.values(foodDays)
  const w = (weights.data ?? []).map((x) => Number(x.weight_kg)).filter((x) => x > 0)
  const dc = daily.data ?? []
  const lg = logs.data ?? []
  const p = prev.data?.[0]
  return {
    name: firstName(client.full_name),
    goal: client.goal || null,
    this_checkin: {
      training_score: checkin.training_score, energy_score: checkin.energy_score, mood_score: checkin.mood_score,
      note: [checkin.notes, checkin.blocker].filter(Boolean).join(' / ').slice(0, 800) || null,
      answers: Array.isArray(checkin.answers) ? checkin.answers.filter((x) => x && x.q && x.a != null && x.a !== '').slice(0, 12).map((x) => ({ q: String(x.q).slice(0, 120), a: String(x.a).slice(0, 300) })) : null,
    },
    last_checkin: p ? { training_score: p.training_score, energy_score: p.energy_score, mood_score: p.mood_score, note: [p.notes, p.blocker].filter(Boolean).join(' / ').slice(0, 300) || null } : null,
    sessions: { planned: (planned.data ?? []).length, done: lg.length, kg_lifted: Math.round(lg.reduce((s, x) => s + (Number(x.total_volume_kg) || 0), 0)), avg_effort_out_of_10: r1(avg(lg.map((x) => Number(x.session_rpe)).filter((x) => x > 0))), notes: lg.map((x) => x.notes).filter(Boolean).slice(0, 5).map((n) => String(n).slice(0, 200)) },
    daily_checkins: { days: dc.length, avg_energy_out_of_5: r1(avg(dc.map((x) => x.energy).filter(Boolean))), avg_sleep_out_of_5: r1(avg(dc.map((x) => x.sleep).filter(Boolean))), avg_soreness_out_of_5: r1(avg(dc.map((x) => x.soreness).filter(Boolean))), sore_spots: [...new Set(dc.flatMap((x) => x.sore_spots || []))].slice(0, 8), notes: dc.map((x) => x.note).filter(Boolean).slice(0, 5).map((n) => String(n).slice(0, 200)) },
    food: { days_logged: fd.length, avg_kcal: fd.length ? Math.round(avg(fd.map((x) => x.kcal))) : null, avg_protein_g: fd.length ? Math.round(avg(fd.map((x) => x.p))) : null, target_kcal: client.calorie_target || null, target_protein_g: client.protein_target_g || null },
    weight: w.length ? { first_in_last_4_weeks: w[0], latest: w[w.length - 1], weigh_ins: w.length } : null,
    new_bests: (bests.data ?? []).map((b) => b.exercises?.name).filter(Boolean).slice(0, 6),
  }
}

export const BRIEF_PROMPT = `You help a personal trainer in Australia read a client's weekly check-in in ten seconds. You get the check-in and the client's week as JSON facts. Write for the coach, about the client, using their first name.

Respond with ONLY a valid JSON object, no markdown, in exactly this shape:
{"changed":["...","..."],"praise":"...","ask":"...","reply_start":"..."}

Rules:
- "changed": 2 or 3 short points about what moved this week compared with what they planned or with last check-in (sessions done of planned, energy, sleep, soreness, food logging, weight, new bests). Each under 15 words.
- "praise": one sentence on something real to celebrate, however small (showing up counts).
- "ask": one question worth asking them, from their note, a low score or a gap in the data.
- "reply_start": one or two friendly sentences the coach could start their reply with, in a coach's voice to the client. Celebrate showing up and point to the next step.
- Only use the facts given. Never invent numbers, foods, injuries or events. If something isn't in the data, leave it out.
- Never tell the client they failed or are behind. No medical advice; if they mention pain or illness, the ask can be how it's going and whether they've seen someone about it.
- Australian spelling. No em dashes. Plain words.`

// The model's reply as { changed: [], praise, ask, reply_start }, or null when unusable.
export function parseBrief(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/)
  if (!m) return null
  let b
  try { b = JSON.parse(m[0]) } catch { return null }
  const clean = (s, n) => String(s ?? '').replace(/\s*[\u2014\u2013]\s*/g, ', ').trim().slice(0, n)
  const changed = (Array.isArray(b?.changed) ? b.changed : []).map((s) => clean(s, 160)).filter(Boolean).slice(0, 3)
  const out = { changed, praise: clean(b?.praise, 240), ask: clean(b?.ask, 240), reply_start: clean(b?.reply_start, 400) }
  return out.changed.length || out.praise || out.ask ? out : null
}

// One client's whole story in one list, newest first: sessions (with swaps), weekly and
// daily check-ins, messages, weigh-ins, measurements, programs, reach-outs and when they
// came back, breaks, progress photos and the coach's notes. buildTimeline is plain data in,
// plain data out; TimelineTab draws it. formatDay turns a YYYY-MM-DD into words.
import { dailyLine, checkinNote } from '../lib/messages.js'

const KG = (w) => `${Number(w).toFixed(1).replace(/\.0$/, '')} kg`
const CUT = (t, n = 140) => (t && t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t || '')
const PART_LABEL = { waist_cm: 'waist', hips_cm: 'hips', chest_cm: 'chest', arm_cm: 'arm', thigh_cm: 'thigh' }
const KIND_LINE = {
  missed: 'about missed sessions', quiet: 'after a quiet week', away: 'after time away', checkin: 'about their check-in',
  program: 'about their next block', followup: 'to follow up', welcome: 'to welcome them back', general: '',
}
const RATING = { 1: 'Easy', 2: 'Steady', 3: 'Solid', 4: 'Hard', 5: 'All out' }

// Each event: { at (ISO time or YYYY-MM-DD), group, type, title, body }.
// group is what the filter chips use: training, checkins, messages, body, coach.
export function buildTimeline({
  firstName = 'They', workoutLogs = [], workoutNames = {}, swaps = [], checkins = [], dailyCheckins = [],
  messages = [], coachId, weightLogs = [], measurements = [], assignments = [], reachOuts = [],
  client = null, photos = [], notes = [], formatDay = (d) => d,
}) {
  const out = []
  const swapsByLog = {}
  for (const s of swaps) (swapsByLog[s.workout_log_id] ??= []).push(s)

  for (const l of workoutLogs) {
    if (!l.completed) continue
    const name = workoutNames[l.program_workout_id] || l.workout_name || 'a session'
    const sw = [...new Map((swapsByLog[l.id] ?? []).map((s) => [`${s.from}>${s.to}`, s])).values()]
    out.push({
      at: l.completed_at || l.logged_at, group: 'training', type: 'session',
      title: `Finished ${name}`,
      body: [l.session_rating ? `Felt ${RATING[l.session_rating] ?? ''}` : '', ...sw.map((s) => `Swapped ${s.from} for ${s.to}`)].filter(Boolean).join('. '),
    })
  }

  for (const c of checkins) {
    const scores = [['training_score', 'Training'], ['energy_score', 'Energy']].filter(([k]) => c[k] != null).map(([k, label]) => `${label} ${c[k]}/5`).join(', ')
    out.push({ at: c.submitted_at, group: 'checkins', type: 'checkin', title: 'Sent their weekly check-in', body: [scores, CUT(checkinNote(c))].filter(Boolean).join('. ') })
    if (c.coach_reply && c.replied_at) out.push({ at: c.replied_at, group: 'checkins', type: 'reply', title: 'You replied to their check-in', body: CUT(c.coach_reply) })
  }

  for (const d of dailyCheckins) {
    out.push({ at: d.created_at || d.checkin_date, group: 'checkins', type: 'daily', title: 'Daily check-in', body: [dailyLine(d), CUT(d.note)].filter(Boolean).join('. ') })
  }

  // Messages: one line per day per side, with the last thing said, so a chatty day
  // doesn't bury everything else.
  const byDay = {}
  for (const m of messages) {
    const mine = m.sender_id === coachId
    const key = `${(m.created_at || '').slice(0, 10)}|${mine ? 'coach' : 'client'}`
    const cur = byDay[key]
    if (!cur) byDay[key] = { at: m.created_at, n: 1, last: m.body, mine }
    else { cur.n += 1; if (m.created_at > cur.at) { cur.at = m.created_at; cur.last = m.body } }
  }
  for (const v of Object.values(byDay)) {
    const who = v.mine ? 'You' : firstName
    out.push({ at: v.at, group: 'messages', type: v.mine ? 'message-out' : 'message-in', title: v.n === 1 ? `${who} sent a message` : `${who} sent ${v.n} messages`, body: `"${CUT(v.last)}"` })
  }

  for (const w of weightLogs) out.push({ at: w.created_at || w.logged_date, group: 'body', type: 'weight', title: `Weighed in at ${KG(w.weight_kg)}`, body: '' })

  for (const m of measurements) {
    const parts = Object.keys(PART_LABEL).filter((k) => m[k] != null).map((k) => `${PART_LABEL[k]} ${Number(m[k])} cm`)
    if (parts.length) out.push({ at: m.created_at || m.measured_on, group: 'body', type: 'measure', title: 'Measurements', body: parts.join(', ').replace(/^./, (ch) => ch.toUpperCase()) })
  }

  for (const p of photos) out.push({ at: p.created_at || p.taken_date, group: 'body', type: 'photo', title: 'Added a progress photo', body: CUT(p.note) })

  for (const a of assignments) {
    const name = a.programs?.name || 'a program'
    out.push({ at: a.created_at || a.start_date, group: 'training', type: 'program', title: a.assigned_by && client?.user_id && a.assigned_by === client.user_id ? `Started ${name} themselves` : `Started ${name}`, body: a.start_date ? `From ${formatDay(a.start_date)}` : '' })
  }

  for (const r of reachOuts) {
    const how = r.channel === 'text' ? 'by text' : 'in the app'
    out.push({ at: r.sent_at, group: 'coach', type: 'reach', title: `You reached out ${KIND_LINE[r.kind] ?? ''}`.trim(), body: [how.replace(/^./, (ch) => ch.toUpperCase()), CUT(r.body)].filter(Boolean).join(': ') })
    if (r.came_back_at) out.push({ at: r.came_back_at, group: 'coach', type: 'back', title: `${firstName} came back after your message`, body: '' })
  }

  if (client?.paused_at) {
    out.push({ at: client.paused_at, group: 'coach', type: 'pause', title: client.pause_until ? `Went on a break until ${formatDay(client.pause_until)}` : 'Went on a break', body: '' })
  }

  for (const n of notes) out.push({ at: n.created_at, group: 'coach', type: 'note', title: 'You noted', body: CUT(n.text, 200) })

  // Newest first. Plain dates sort as the start of their day.
  const key = (e) => (String(e.at).length === 10 ? `${e.at}T00:00:00` : String(e.at))
  return out.filter((e) => e.at).sort((a, b) => (key(a) < key(b) ? 1 : -1))
}

export const TIMELINE_FILTERS = [
  { value: 'all', label: 'Everything' },
  { value: 'training', label: 'Training' },
  { value: 'checkins', label: 'Check-ins' },
  { value: 'messages', label: 'Messages' },
  { value: 'body', label: 'Body' },
  { value: 'coach', label: 'You' },
]

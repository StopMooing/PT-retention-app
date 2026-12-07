// How hard a session felt, 1 to 10 (session RPE). New sessions save session_rpe from the
// slider; older ones saved session_rating 1 to 5, which counts double here. Every screen
// shows effort through these, so they agree.
const WORDS = ['Easy', 'Easy', 'Steady', 'Steady', 'Solid', 'Solid', 'Hard', 'Hard', 'All out', 'All out']

export function sessionEffort(log) {
  if (log?.session_rpe) return Number(log.session_rpe)
  if (log?.session_rating) return Math.min(10, Number(log.session_rating) * 2)
  return null
}

export function effortWord(n) {
  return n ? WORDS[Math.min(10, Math.max(1, n)) - 1] : ''
}

// "Felt: Hard 8/10"
export function effortLine(log) {
  const n = sessionEffort(log)
  return n ? `Felt: ${effortWord(n)} ${n}/10` : ''
}

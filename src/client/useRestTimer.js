// The rest timer during a session. It counts from when the rest ends (not one tick at a
// time), so it is right the moment the app is opened again after the phone was locked or
// another app was used, and it survives leaving the session screen.
//
// For the alert when the app is closed, the client keeps a row in rest_timers with when the
// rest ends; a database job sends a "Rest is up" notification for it (see migration
// 20261220095507_rest_timers). If the app is open and on screen just before the end, the row
// is removed and the app shows the end itself, so the phone never buzzes twice.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'

const KEY = 'unfnshd-rest'
const BODY = 'Time for your next set.'

function readSaved() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    return v && v.end > Date.now() ? v : null
  } catch { return null }
}
function save(v) {
  try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY) } catch { /* storage unavailable */ }
}

// pushUserId: whose phone gets the alert when the app is closed (the signed-in client), or
// null for no alert (a coach logging for a client).
export function useRestTimer(pushUserId) {
  const [rest, setRest] = useState(readSaved) // { end, total } in ms / seconds, or null
  const [now, setNow] = useState(() => Date.now())
  const [justEnded, setJustEnded] = useState(false)
  const rowRef = useRef(!!readSaved()) // a rest_timers row may be waiting on the server

  const dropRow = useCallback(() => {
    if (!rowRef.current || !pushUserId) return
    rowRef.current = false
    supabase.from('rest_timers').delete().eq('user_id', pushUserId).then(({ error }) => { if (error) console.error('Rest timer clear error:', error) })
  }, [pushUserId])

  const putRow = useCallback((end) => {
    if (!pushUserId) return
    rowRef.current = true
    supabase.from('rest_timers').upsert({ user_id: pushUserId, ends_at: new Date(end).toISOString(), body: BODY }, { onConflict: 'user_id' })
      .then(({ error }) => { if (error) console.error('Rest timer save error:', error) })
  }, [pushUserId])

  const start = useCallback((seconds) => {
    if (!(seconds > 0)) return
    const end = Date.now() + seconds * 1000
    const v = { end, total: seconds }
    save(v)
    setRest(v)
    setNow(Date.now())
    setJustEnded(false)
    putRow(end)
  }, [putRow])

  const skip = useCallback(() => {
    save(null)
    setRest(null)
    setJustEnded(false)
    dropRow()
  }, [dropRow])

  // Plus or minus some seconds; never below 5 seconds left.
  const adjust = useCallback((delta) => {
    setRest((r) => {
      if (!r) return r
      const end = Math.max(Date.now() + 5000, r.end + delta * 1000)
      const v = { end, total: Math.max(5, r.total + delta) }
      save(v)
      putRow(end)
      return v
    })
  }, [putRow])

  // Tick while resting, and catch up straight away when the app comes back on screen.
  useEffect(() => {
    if (!rest) return
    const tick = () => {
      const t = Date.now()
      const visible = document.visibilityState === 'visible'
      setNow(t)
      // On screen near the end: the app tells them, so the notification is called off.
      if (visible && rest.end - t <= 3000) dropRow()
      if (t < rest.end) return
      save(null)
      setRest(null)
      // Only mark an end that happened while they were looking, not one from earlier.
      if (visible && t - rest.end < 2000) {
        setJustEnded(true)
        try { navigator.vibrate?.([200, 100, 200]) } catch { /* not supported */ }
      }
    }
    const id = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [rest, dropRow])

  const left = rest ? Math.max(0, Math.ceil((rest.end - now) / 1000)) : null

  useEffect(() => {
    if (!justEnded) return
    const id = setTimeout(() => setJustEnded(false), 4000)
    return () => clearTimeout(id)
  }, [justEnded])

  return { left, total: rest?.total ?? null, justEnded, start, skip, adjust }
}

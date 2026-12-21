// First launch: "Where do you train?" The gym they train at most becomes their home gym
// (leaderboard_members.gym_id). Joining the leaderboards stays a separate choice with the
// 18-or-over tick. "Not now" hides it on this device; it can be set later in Leaderboard.
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { Sheet, Button } from '../ui'
import { GymPicker } from './GymPicker'
import { useGyms } from '../lib/gyms'

const skipKey = (uid) => `unfnshd-home-gym-skip-${uid}`

export default function HomeGymStep({ client }) {
  const [state, setState] = useState(null) // { member } once loaded
  const [gyms, addGym] = useGyms()
  const [gymId, setGymId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hidden, setHidden] = useState(() => {
    try { return !!localStorage.getItem(skipKey(client.user_id)) } catch { return false }
  })

  useEffect(() => {
    if (!client.user_id || hidden) return
    let live = true
    supabase.from('leaderboard_members').select('*').eq('user_id', client.user_id).maybeSingle()
      .then(({ data, error: e }) => { if (live && !e) setState({ member: data ?? null }) })
    return () => { live = false }
  }, [client.user_id, hidden])

  if (hidden || !state || state.member?.gym_id) return null

  function later() {
    try { localStorage.setItem(skipKey(client.user_id), '1') } catch { /* private mode */ }
    setHidden(true)
  }
  async function save() {
    setBusy(true); setError('')
    const q = state.member
      ? supabase.from('leaderboard_members').update({ gym_id: gymId }).eq('user_id', client.user_id)
      : supabase.from('leaderboard_members').insert({ user_id: client.user_id, client_id: client.id, gym_id: gymId })
    const { error: e } = await q
    setBusy(false)
    if (e) { setError("That didn't save. Try again."); return }
    setHidden(true)
  }

  return (
    <Sheet open onClose={later} title="Where do you train?" footer={
      <div className="space-y-2">
        <Button block disabled={!gymId || busy} onClick={save}>{busy ? 'Saving...' : 'Save my home gym'}</Button>
        <Button block variant="ghost" onClick={later}>I train at home, or not now</Button>
      </div>
    }>
      <div className="space-y-4">
        <p className="text-[15px] text-muted">Pick the gym you train at most. If you train somewhere else one day, you can choose that gym for the session.</p>
        <GymPicker gyms={gyms} value={gymId} onChange={setGymId} onAdded={addGym} userId={client.user_id} />
        {error && <p className="text-[13px] text-bad">{error}</p>}
      </div>
    </Sheet>
  )
}

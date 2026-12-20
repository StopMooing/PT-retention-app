// Team: coaches at the same gym share summary numbers with each other (public.team_summary).
// Only totals per coach: no client names or data cross between coaches.
import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Button, SectionLabel } from '../ui'

const selectClass = 'w-full h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent'
const gymLabel = (g) => (g ? `${g.name} ${g.suburb}` : '')

export default function TeamCard({ user }) {
  const [team, setTeam] = useState(undefined)
  const [gyms, setGyms] = useState([])
  const [rows, setRows] = useState([])
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    Promise.all([
      supabase.from('coach_team').select('*').eq('coach_id', user.id).maybeSingle(),
      supabase.from('gyms').select('id, name, suburb'),
    ]).then(([t, g]) => {
      if (!live) return
      setTeam(t.data ?? null)
      setGyms((g.data ?? []).sort((a, b) => gymLabel(a).localeCompare(gymLabel(b))))
    })
    return () => { live = false }
  }, [user.id])

  const sharing = !!team?.share_stats
  useEffect(() => {
    if (!sharing) return
    let live = true
    supabase.rpc('team_summary').then(({ data }) => { if (live) setRows(data ?? []) })
    return () => { live = false }
  }, [sharing, team?.gym_id])

  async function join() {
    if (!pick) return
    setBusy(true)
    const q = team
      ? supabase.from('coach_team').update({ gym_id: pick, share_stats: true }).eq('coach_id', user.id)
      : supabase.from('coach_team').insert({ coach_id: user.id, gym_id: pick })
    const { data } = await q.select().single()
    setBusy(false)
    if (data) setTeam(data)
  }
  async function stop() {
    const { data } = await supabase.from('coach_team').update({ share_stats: false }).eq('coach_id', user.id).select().single()
    if (data) setTeam(data)
  }

  if (team === undefined) return null
  const gym = gyms.find((g) => g.id === team?.gym_id)

  if (!sharing) {
    return (
      <section>
        <SectionLabel>Your team</SectionLabel>
        <Card className="space-y-3">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Users size={17} /> Compare with coaches at your gym</p>
          <p className="text-[14px] text-muted">Coaches at the same gym who join see each other's totals: clients, who trained this week, sessions and check-in replies. Never client names or details.</p>
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Your gym" className={selectClass}>
            <option value="">Pick your gym</option>
            {gyms.map((g) => <option key={g.id} value={g.id}>{gymLabel(g)}</option>)}
          </select>
          <Button block disabled={!pick || busy} onClick={join}>{busy ? 'Joining...' : 'Join your gym team'}</Button>
        </Card>
      </section>
    )
  }

  return (
    <section>
      <SectionLabel action={<button type="button" onClick={stop} className="text-[13px] font-semibold text-muted hover:text-ink">Stop sharing</button>}>
        Your team{gym ? `, ${gymLabel(gym)}` : ''}
      </SectionLabel>
      <Card padded={false} className="overflow-hidden">
        {rows.length <= 1 && <p className="px-4 pt-3.5 text-[13px] text-muted">Only you so far. Other coaches at {gym ? gymLabel(gym) : 'your gym'} show here once they join from their Insights page.</p>}
        <div className="divide-y divide-line">
          {rows.map((r) => (
            <div key={r.coach_id} className="px-4 py-3">
              <p className="font-semibold text-ink">{r.name}{r.is_me ? ' (you)' : ''}</p>
              <div className="grid grid-cols-3 gap-2 mt-2 text-[13px]">
                <p><span className="block font-display text-[22px] leading-none text-ink tabular-nums">{r.trained_7d}<span className="text-[13px] text-muted"> of {r.active_clients}</span></span><span className="text-muted">trained this week</span></p>
                <p><span className="block font-display text-[22px] leading-none text-ink tabular-nums">{r.sessions_7d}</span><span className="text-muted">sessions</span></p>
                <p><span className="block font-display text-[22px] leading-none text-ink tabular-nums">{r.replied_2d}<span className="text-[13px] text-muted"> of {r.checkins_7d}</span></span><span className="text-muted">check-ins replied in 2 days</span></p>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </section>
  )
}

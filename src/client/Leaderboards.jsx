// Compete: opt-in leaderboards for the client's gym and their friends. Joining needs a tick
// that they are 18 or over. Boards show first name and last initial and a total only; the
// database works out the totals (public.leaderboard) so nobody can read anyone's sessions.
import { useCallback, useEffect, useState } from 'react'
import { Trophy, Copy, UserPlus, Check, X, Settings2 } from 'lucide-react'
import { GymPicker } from './GymPicker'
import { gymLabel } from '../lib/gyms'
import { supabase } from '../supabase'
import { Card, Button, Segmented, Sheet, SectionLabel } from '../ui'

const cx = (...c) => c.filter(Boolean).join(' ')
const selectClass = 'w-full h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent'
const SCOPES = [{ value: 'gym', label: 'My gym' }, { value: 'friends', label: 'Friends' }]
const PERIODS = [{ value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }, { value: 'all', label: 'All time' }]
const KINDS = [{ value: 'total_kg', label: 'Total kg' }, { value: 'sessions', label: 'Sessions' }, { value: 'lift', label: 'By lift' }]
const WHEN = { week: 'this week', month: 'this month', all: 'yet' }

function formatValue(kind, v) {
  if (kind === 'sessions') return `${v} ${v === 1 ? 'session' : 'sessions'}`
  return `${Number(v).toLocaleString('en-AU')} kg`
}

function Switch({ on, onChange, label, hint }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="w-full flex items-center gap-3 text-left py-1">
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        {hint && <span className="block text-[13px] text-muted mt-0.5">{hint}</span>}
      </span>
      <span className={cx('relative w-12 h-7 rounded-full shrink-0 transition-colors', on ? 'bg-accent' : 'bg-line-strong')}>
        <span className={cx('absolute top-1 w-5 h-5 rounded-full bg-surface shadow transition-all', on ? 'left-6' : 'left-1')} />
      </span>
    </button>
  )
}

function JoinCard({ client, gyms, setGyms, member, onJoined }) {
  const [gymId, setGymId] = useState(member?.gym_id ?? null)
  const [showGym, setShowGym] = useState(member?.adult_confirmed_at ? member.show_on_gym : true)
  const [adult, setAdult] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function join() {
    setBusy(true); setError('')
    const fields = { gym_id: gymId, show_on_gym: !!gymId && showGym, adult_confirmed_at: new Date().toISOString() }
    const q = member
      ? supabase.from('leaderboard_members').update(fields).eq('user_id', client.user_id)
      : supabase.from('leaderboard_members').insert({ user_id: client.user_id, client_id: client.id, ...fields })
    const { data, error: e } = await q.select().single()
    setBusy(false)
    if (e) { setError('Could not join right now. Try again.'); return }
    onJoined(data)
  }

  return (
    <Card className="space-y-5">
      <div>
        <p className="flex items-center gap-2 font-display text-[24px] leading-tight text-ink"><Trophy size={22} /> Compete</p>
        <p className="text-[15px] text-muted mt-1.5">See how your training stacks up against people at your gym and your friends, this week, this month or all time.</p>
        <p className="text-[13px] text-muted mt-2">Others see your first name, last initial and your totals. Never your sessions, weights or anything else.</p>
      </div>
      <div>
        <SectionLabel className="!px-0">Your home gym</SectionLabel>
        <GymPicker gyms={gyms} value={gymId} onChange={setGymId} onAdded={(g) => setGyms((p) => [...p, g].sort((a, b) => gymLabel(a).localeCompare(gymLabel(b))))} userId={client.user_id} />
      </div>
      {gymId && <Switch on={showGym} onChange={setShowGym} label="Show me on my gym's board" hint="Turn off to compete with friends only." />}
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-1 w-5 h-5 accent-[var(--accent)]" />
        <span className="text-[15px] text-ink">I'm 18 or over</span>
      </label>
      {error && <p className="text-[13px] text-bad">{error}</p>}
      <Button block onClick={join} disabled={!adult || busy}>{busy ? 'Joining...' : 'Join the leaderboards'}</Button>
    </Card>
  )
}

function SettingsSheet({ open, onClose, member, gyms, setGyms, client, onSaved }) {
  const [gymId, setGymId] = useState(member.gym_id)
  const [showGym, setShowGym] = useState(member.show_on_gym)
  const [busy, setBusy] = useState(false)
  async function save(fields) {
    setBusy(true)
    const { data, error } = await supabase.from('leaderboard_members').update(fields).eq('user_id', client.user_id).select().single()
    setBusy(false)
    if (!error) { onSaved(data); onClose() }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Leaderboard settings" footer={
      <Button block disabled={busy} onClick={() => save({ gym_id: gymId, show_on_gym: !!gymId && showGym })}>Save</Button>
    }>
      <div className="space-y-5">
        <div>
          <SectionLabel className="!px-0">Your home gym</SectionLabel>
          <GymPicker gyms={gyms} value={gymId} onChange={setGymId} onAdded={(g) => setGyms((p) => [...p, g])} userId={client.user_id} />
        </div>
        {gymId && <Switch on={showGym} onChange={setShowGym} label="Show me on my gym's board" hint="Turn off to compete with friends only." />}
        <div className="pt-4 border-t border-line">
          <button type="button" disabled={busy} onClick={() => save({ show_on_gym: false, adult_confirmed_at: null })} className="text-[14px] font-semibold text-bad">Leave the leaderboards</button>
          <p className="text-[13px] text-muted mt-1">You'll disappear from every board. You can join again any time.</p>
        </div>
      </div>
    </Sheet>
  )
}

const ADD_REPLY = {
  sent: 'Request sent. They show up once they accept.',
  accepted: 'You are now friends.',
  already: 'You are already friends.',
  pending: 'Request already sent.',
  not_found: 'No one has that code. Check it and try again.',
  self: "That's your own code.",
  too_many: 'You have a lot of requests waiting. Try again once some are answered.',
  not_joined: 'Join the leaderboards first.',
}

function FriendsCard({ code, friends, reload, showToast }) {
  const [input, setInput] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const incoming = friends.filter((f) => f.status === 'pending' && f.incoming)
  const outgoing = friends.filter((f) => f.status === 'pending' && !f.incoming)
  const mates = friends.filter((f) => f.status === 'accepted')

  async function add(e) {
    e.preventDefault()
    if (!input.trim()) return
    setBusy(true)
    const { data, error } = await supabase.rpc('send_friend_request', { p_code: input.trim() })
    setBusy(false)
    setNote(error ? 'Could not send that. Try again.' : ADD_REPLY[data] ?? '')
    if (!error && ['sent', 'accepted'].includes(data)) { setInput(''); reload() }
  }
  async function answer(id, accept) {
    await supabase.rpc('answer_friend_request', { p_id: id, p_accept: accept })
    reload()
  }
  async function share() {
    const text = `Add me on UNFNSHD so we can compete. My friend code is ${code}.`
    try {
      if (navigator.share) await navigator.share({ text })
      else { await navigator.clipboard.writeText(code); showToast?.('Code copied') }
    } catch { /* closed the share sheet */ }
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-muted">Your friend code</p>
          <p className="font-display text-[28px] leading-none tracking-[0.12em] text-ink mt-1 tabular-nums">{code}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={share}><Copy size={15} /> Share</Button>
      </div>
      <form onSubmit={add} className="flex gap-2">
        <input value={input} onChange={(e) => { setInput(e.target.value.toUpperCase().slice(0, 6)); setNote('') }} placeholder="Friend's code" aria-label="Friend's code" autoCapitalize="characters" className={cx(selectClass, 'flex-1 tracking-[0.12em] uppercase')} />
        <Button type="submit" disabled={busy || input.trim().length < 6}><UserPlus size={16} /> Add</Button>
      </form>
      {note && <p className="text-[13px] text-muted -mt-2">{note}</p>}

      {incoming.length > 0 && (
        <div>
          <p className="text-[13px] font-semibold text-muted mb-1.5">Wants to be friends</p>
          {incoming.map((f) => (
            <div key={f.id} className="flex items-center gap-2 py-1.5">
              <span className="flex-1 font-semibold text-ink truncate">{f.name}</span>
              <Button size="sm" onClick={() => answer(f.id, true)}><Check size={15} /> Accept</Button>
              <Button size="sm" variant="ghost" aria-label={`Decline ${f.name}`} onClick={() => answer(f.id, false)}><X size={15} /></Button>
            </div>
          ))}
        </div>
      )}
      {mates.length > 0 && (
        <div>
          <p className="text-[13px] font-semibold text-muted mb-1.5">Friends</p>
          {mates.map((f) => (
            <div key={f.id} className="flex items-center gap-2 py-1.5">
              <span className="flex-1 text-ink truncate">{f.name}</span>
              <button type="button" onClick={() => answer(f.id, false)} className="text-[13px] font-semibold text-muted hover:text-ink">Remove</button>
            </div>
          ))}
        </div>
      )}
      {outgoing.length > 0 && (
        <div>
          <p className="text-[13px] font-semibold text-muted mb-1.5">Waiting for them</p>
          {outgoing.map((f) => (
            <div key={f.id} className="flex items-center gap-2 py-1.5">
              <span className="flex-1 text-muted truncate">{f.name}</span>
              <button type="button" onClick={() => answer(f.id, false)} className="text-[13px] font-semibold text-muted hover:text-ink">Cancel</button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function Board({ rows, kind }) {
  return (
    <Card padded={false} className="overflow-hidden">
      <ol className="divide-y divide-line">
        {rows.map((r, i) => {
          const gap = i > 0 && r.place > rows[i - 1].place + 1
          return (
            <li key={`${r.place}-${r.name}-${i}`} className={cx('flex items-center gap-3 px-4 min-h-[56px]', r.is_me && 'bg-tan', gap && 'border-t-2 border-dashed border-line-strong')}>
              <span className={cx('w-8 h-8 rounded-full grid place-items-center text-[14px] font-bold tabular-nums shrink-0', r.place === 1 ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink')}>{r.place}</span>
              <span className={cx('flex-1 min-w-0 text-[15px] font-semibold truncate', r.is_me ? 'text-on-tan' : 'text-ink')}>{r.is_me ? `You (${r.name})` : r.name}</span>
              <span className={cx('text-[15px] font-bold tabular-nums shrink-0', r.is_me ? 'text-on-tan' : 'text-ink')}>{formatValue(kind, r.value)}</span>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

export default function Leaderboards({ client, showToast }) {
  const [member, setMember] = useState(undefined)
  const [gyms, setGyms] = useState([])
  const [scopePicked, setScope] = useState(null)
  const [period, setPeriod] = useState('week')
  const [kind, setKind] = useState('total_kg')
  const [lift, setLift] = useState(null)
  const [boardGym, setBoardGym] = useState(null) // null: home gym
  const [myGyms, setMyGyms] = useState([])
  const [lifts, setLifts] = useState([])
  const [rows, setRows] = useState(null)
  const [friends, setFriends] = useState([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const joined = !!member?.adult_confirmed_at
  const gym = gyms.find((g) => g.id === member?.gym_id)

  useEffect(() => {
    let live = true
    Promise.all([
      supabase.from('leaderboard_members').select('*').eq('user_id', client.user_id).maybeSingle(),
      supabase.from('gyms').select('id, name, suburb'),
    ]).then(([m, g]) => {
      if (!live) return
      setMember(m.data ?? null)
      setGyms((g.data ?? []).sort((a, b) => gymLabel(a).localeCompare(gymLabel(b))))
    })
    return () => { live = false }
  }, [client.user_id])

  const loadFriends = useCallback(() => {
    supabase.rpc('my_friends').then(({ data }) => setFriends(data ?? []))
  }, [])
  useEffect(() => { if (joined) loadFriends() }, [joined, loadFriends])
  // Gyms they can see a board for: home first, then anywhere they've trained.
  useEffect(() => {
    if (!joined) return
    let live = true
    supabase.rpc('my_gyms').then(({ data }) => { if (live) setMyGyms(data ?? []) })
    return () => { live = false }
  }, [joined, member?.gym_id])

  // Gym board needs a gym and the client showing on it; otherwise start on Friends.
  const gymReady = !!member?.gym_id && !!member?.show_on_gym
  const scope = scopePicked ?? (gymReady ? 'gym' : 'friends')

  useEffect(() => {
    if (!joined || kind !== 'lift' || (scope === 'gym' && !gymReady)) return
    let live = true
    supabase.rpc('board_lifts', { p_scope: scope, p_period: period, p_gym: scope === 'gym' ? boardGym : null }).then(({ data }) => {
      if (!live) return
      const list = data ?? []
      setLifts(list)
      setLift((cur) => (list.some((l) => l.exercise_id === cur) ? cur : list[0]?.exercise_id ?? null))
    })
    return () => { live = false }
  }, [joined, kind, scope, period, gymReady, boardGym])

  const boardKey = `${scope}|${period}|${kind}|${kind === 'lift' ? lift : ''}|${scope === 'gym' ? boardGym : ''}`
  const [rowsKey, setRowsKey] = useState('')
  useEffect(() => {
    if (!joined || (scope === 'gym' && !gymReady) || (kind === 'lift' && !lift)) return
    let live = true
    supabase.rpc('board_rank', { p_scope: scope, p_period: period, p_kind: kind, p_exercise: kind === 'lift' ? lift : null, p_gym: scope === 'gym' ? boardGym : null })
      .then(({ data }) => { if (live) { setRows(data ?? []); setRowsKey(boardKey) } })
    return () => { live = false }
  }, [joined, scope, period, kind, lift, gymReady, boardGym, boardKey, friends.length])

  if (member === undefined) return <Card><p className="text-[15px] text-muted">Loading the leaderboards...</p></Card>
  if (!joined) return <JoinCard client={client} gyms={gyms} setGyms={setGyms} member={member} onJoined={setMember} />

  const noLifts = kind === 'lift' && lifts.length === 0
  const current = rowsKey === boardKey ? rows : null
  const mates = friends.filter((f) => f.status === 'accepted').length
  const shownGym = boardGym ? gyms.find((g) => g.id === boardGym) ?? myGyms.find((g) => g.id === boardGym) : null

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <p className="text-[15px] text-muted truncate">{scope === 'gym' && gymReady && myGyms.length > 1 ? 'Gyms you train at' : scope === 'gym' && (shownGym ?? gym) ? `${gymLabel(shownGym ?? gym)}${!boardGym || boardGym === member.gym_id ? ', your home gym' : ''}` : scope === 'friends' ? `You and ${mates} ${mates === 1 ? 'friend' : 'friends'}` : 'Leaderboards'}</p>
        <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Leaderboard settings" className="w-10 h-10 grid place-items-center rounded-full hover:bg-surface-2 text-ink"><Settings2 size={18} /></button>
      </div>
      <Segmented value={scope} onChange={setScope} options={SCOPES} />
      {scope === 'gym' && gymReady && myGyms.length > 1 && (
        <select value={boardGym ?? member.gym_id} onChange={(e) => setBoardGym(e.target.value === member.gym_id ? null : e.target.value)} aria-label="Which gym's board" className={selectClass}>
          {myGyms.map((g) => <option key={g.id} value={g.id}>{gymLabel(g)}{g.home ? ' (home)' : ''}</option>)}
        </select>
      )}
      <Segmented value={period} onChange={setPeriod} options={PERIODS} />
      <div className="flex gap-2" role="tablist" aria-label="What to rank">
        {KINDS.map((k) => (
          <button key={k.value} type="button" role="tab" aria-selected={kind === k.value} onClick={() => setKind(k.value)} className={cx('h-9 px-3.5 rounded-full text-[14px] font-bold border transition-colors', kind === k.value ? 'bg-accent text-on-accent border-transparent' : 'bg-surface text-ink border-line-strong')}>{k.label}</button>
        ))}
      </div>
      {kind === 'lift' && lifts.length > 0 && (
        <select value={lift ?? ''} onChange={(e) => setLift(e.target.value)} aria-label="Lift" className={selectClass}>
          {lifts.map((l) => <option key={l.exercise_id} value={l.exercise_id}>{l.name}</option>)}
        </select>
      )}

      {scope === 'gym' && !gymReady ? (
        <Card>
          <p className="text-[15px] text-ink font-semibold">{member.gym_id ? "You're hidden from your gym's board" : 'Pick your gym'}</p>
          <p className="text-[14px] text-muted mt-1">{member.gym_id ? 'Your gym board shows people who share their totals. Turn on "Show me on my gym\'s board" to see it.' : 'Choose where you train to see its board.'}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setSettingsOpen(true)}>Open settings</Button>
        </Card>
      ) : noLifts || (current && current.length === 0) ? (
        <Card>
          <p className="text-[15px] text-ink font-semibold">No one on this board {WHEN[period]}</p>
          <p className="text-[14px] text-muted mt-1">{scope === 'friends' && mates === 0 ? 'Add a friend with their code below, then finish a session to get on the board.' : 'Finish a session and you could be first.'}</p>
        </Card>
      ) : current ? (
        <>
          <Board rows={current} kind={kind} />
          {!current.some((r) => r.is_me) && <p className="text-[13px] text-muted px-1">Finish a session {period === 'all' ? '' : WHEN[period] + ' '}to get on this board.</p>}
        </>
      ) : (
        <Card><p className="text-[15px] text-muted">Loading...</p></Card>
      )}

      {scope === 'friends' && <FriendsCard code={member.friend_code} friends={friends} reload={loadFriends} showToast={showToast} />}

      {settingsOpen && <SettingsSheet open onClose={() => setSettingsOpen(false)} member={member} gyms={gyms} setGyms={setGyms} client={client} onSaved={setMember} />}
    </div>
  )
}

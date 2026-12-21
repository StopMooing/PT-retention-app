// Gyms: search the shared list or add a missing one. Used for the home gym (first launch
// and leaderboard settings) and for the gym a session is done at.
import { useMemo, useState } from 'react'
import { Check, MapPin, Search } from 'lucide-react'
import { supabase } from '../supabase'
import { Button, Field } from '../ui'
import { gymLabel } from '../lib/gyms'

const cx = (...c) => c.filter(Boolean).join(' ')
const selectClass = 'w-full h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent'
// Search the gym list, or add one that is missing.
export function GymPicker({ gyms, value, onChange, onAdded, userId }) {
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [suburb, setSuburb] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const chosen = gyms.find((g) => g.id === value)
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return gyms.filter((g) => words.every((w) => gymLabel(g).toLowerCase().includes(w))).slice(0, 8)
  }, [gyms, q])

  async function add() {
    setError('')
    const n = name.trim(), s = suburb.trim()
    if (n.length < 2 || s.length < 2) { setError('Add the gym name and its suburb.'); return }
    const same = gyms.find((g) => g.name.toLowerCase() === n.toLowerCase() && g.suburb.toLowerCase() === s.toLowerCase())
    if (same) { onChange(same.id); setAdding(false); return }
    setBusy(true)
    const { data, error: e } = await supabase.from('gyms').insert({ name: n, suburb: s, created_by: userId }).select('id, name, suburb').single()
    setBusy(false)
    if (e) { setError('That gym could not be added. Try again.'); return }
    onAdded(data)
    onChange(data.id)
    setAdding(false)
    setName(''); setSuburb('')
  }

  if (adding) {
    return (
      <div className="space-y-3">
        <Field label="Gym name" placeholder="e.g. Revo Fitness" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <Field label="Suburb" placeholder="e.g. Woodcroft" value={suburb} onChange={(e) => setSuburb(e.target.value)} maxLength={40} />
        {error && <p className="text-[13px] text-bad">{error}</p>}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setAdding(false)}>Back</Button>
          <Button onClick={add} disabled={busy} className="flex-1">{busy ? 'Adding...' : 'Add my gym'}</Button>
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {chosen && (
        <p className="flex items-center gap-2 text-[15px] font-semibold text-ink"><MapPin size={16} className="text-muted" /> {gymLabel(chosen)}</p>
      )}
      <label className="relative block">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={chosen ? 'Change gym' : 'Search for your gym'} aria-label="Search for your gym" className={cx(selectClass, 'pl-9')} />
      </label>
      {(!chosen || q.trim()) && <div className="rounded-[14px] border border-line divide-y divide-line overflow-hidden">
        {shown.map((g) => (
          <button key={g.id} type="button" onClick={() => { onChange(g.id); setQ('') }} className={cx('w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-[15px] hover:bg-surface-2', g.id === value ? 'font-bold text-ink' : 'text-ink')}>
            <span className="truncate">{gymLabel(g)}</span>
            {g.id === value && <Check size={16} className="text-accent shrink-0" />}
          </button>
        ))}
        {shown.length === 0 && <p className="px-3 py-2.5 text-[14px] text-muted">No gym matches that.</p>}
      </div>}
      <button type="button" onClick={() => { setAdding(true); setName(q.trim()) }} className="text-[14px] font-semibold text-ink underline underline-offset-2">Can't see your gym? Add it</button>
    </div>
  )
}


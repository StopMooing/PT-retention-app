// Program builder: "Copy from a client". Pick a client (a training partner, say), one of
// their programs, and the sessions you want; they are added to the end of the week you are
// on, whole (exercises, sets, week-by-week targets). Their weights stay behind unless Keep
// their weights is on, since one client's kilos rarely suit another.
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { Button, Sheet } from '../ui'
import { Toggle } from '../tools/kit'
import { supabase } from '../supabase'
import { clientPrograms, copyDaysInto, clientsWithPrograms } from '../lib/planWrites'

const selectClass = 'w-full h-11 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent'

export default function CopyDaysSheet({ open, onClose, coachId, targetProgramId, week = 1, excludeClientId = null, onCopied }) {
  const [clients, setClients] = useState([])
  const [clientId, setClientId] = useState('')
  const [programs, setPrograms] = useState([])
  const [programId, setProgramId] = useState('')
  const [days, setDays] = useState(null) // null while loading a program's days
  const [picked, setPicked] = useState([]) // day ids, in the order ticked
  const [keepWeights, setKeepWeights] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open) return
    let live = true
    clientsWithPrograms(coachId, excludeClientId).then((list) => { if (live) setClients(list) })
    return () => { live = false }
  }, [open, coachId, excludeClientId])

  function close() {
    setClientId(''); setPrograms([]); setProgramId(''); setDays(null); setPicked([]); setKeepWeights(false); setError(null)
    onClose()
  }

  function pickClient(id) {
    setClientId(id); setPrograms([]); setProgramId(''); setDays(null); setPicked([])
    if (!id) return
    clientPrograms(id).then((list) => {
      setPrograms(list)
      const first = list.find((p) => p.label === 'current') ?? list[0]
      if (first) pickProgram(first.id)
    })
  }

  function pickProgram(id) {
    setProgramId(id); setDays(null); setPicked([])
    if (!id) return
    supabase.from('program_workouts').select('id, name, day_number, week_number, workout_exercises(count)').eq('program_id', id)
      .order('week_number').order('day_number')
      .then(({ data }) => setDays(data ?? []))
  }

  const multiWeek = new Set((days ?? []).map((d) => d.week_number ?? 1)).size > 1
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const first = clients.find((c) => c.id === clientId)?.full_name?.split(' ')[0] ?? ''

  async function copy() {
    if (!picked.length || saving) return
    setSaving(true)
    setError(null)
    const { data, error: err } = await copyDaysInto(targetProgramId, week, picked, keepWeights)
    setSaving(false)
    if (err) { setError("Couldn't copy those sessions. Try again."); return }
    onCopied?.(data ?? picked.length)
    close()
  }

  return (
    <Sheet
      open={open} onClose={close} title="Copy from a client"
      footer={<Button block size="lg" onClick={copy} disabled={!picked.length || saving}>{saving ? 'Copying' : picked.length ? `Add ${picked.length} ${picked.length === 1 ? 'session' : 'sessions'}` : 'Pick sessions to add'}</Button>}
    >
      <div className="flex flex-col gap-4">
        <p className="text-[14px] text-muted -mt-1">Sessions you built for someone else, like a training partner. They're copied, so changing either one later never touches the other.</p>
        <select value={clientId} onChange={(e) => pickClient(e.target.value)} aria-label="Client to copy from" className={selectClass}>
          <option value="">Choose a client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
        </select>
        {clientId && (programs.length > 0 ? (
          <select value={programId} onChange={(e) => pickProgram(e.target.value)} aria-label="Their program" className={selectClass}>
            {programs.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.label})</option>)}
          </select>
        ) : <p className="text-[13px] text-muted">{first} has no programs yet.</p>)}

        {days && (days.length === 0 ? (
          <p className="text-[13px] text-muted">This program has no sessions yet.</p>
        ) : (
          <div role="group" aria-label="Sessions to add" className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">Sessions</span>
            {days.map((d) => {
              const on = picked.includes(d.id)
              const count = d.workout_exercises?.[0]?.count ?? 0
              return (
                <button
                  key={d.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(d.id)}
                  className={`flex items-center gap-3 rounded-[14px] border px-3 min-h-[56px] py-2 text-left transition-colors ${on ? 'bg-accent-soft border-accent' : 'border-line'}`}
                >
                  <span className={`w-5 h-5 rounded-[6px] border-2 flex items-center justify-center shrink-0 ${on ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}`}>{on && <Check size={12} strokeWidth={3} />}</span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold text-ink">{d.name || `Day ${d.day_number}`}</span>
                    <span className="block text-[13px] text-muted">{multiWeek ? `Week ${d.week_number ?? 1}, day ${d.day_number}` : `Day ${d.day_number}`} · {count} {count === 1 ? 'exercise' : 'exercises'}</span>
                  </span>
                </button>
              )
            })}
          </div>
        ))}

        {days?.length > 0 && (
          <div className="flex items-center gap-3 rounded-[14px] bg-surface-2 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-ink">Keep their weights</span>
              <span className="block text-[13px] text-muted">{keepWeights ? `${first}'s weights come across too.` : 'Sets, reps, rest and RPE come across. The weights start empty.'}</span>
            </span>
            <Toggle checked={keepWeights} onChange={setKeepWeights} label="Keep their weights" />
          </div>
        )}
        {error && <p role="alert" className="text-[13px] font-semibold text-bad">{error}</p>}
      </div>
    </Sheet>
  )
}

// Edit a client's name, email and phone. Before they join, the email is the one their
// invite link signs up with, so a typo here is fixed here. Also whether they can browse the
// on-demand programs (coached clients normally see only your plan and your Workouts), and
// where a client goes on a break (pause) or leaves (archive).
import { useState } from 'react'
import { Archive, Pause } from 'lucide-react'
import { Sheet, Field, Button } from '../../ui'
import { Toggle } from '../../tools/kit'
import { addDays, toLocalDateStr, isPaused } from '../lib'

// How long a break lasts. null weeks = until the coach ends it.
const BREAKS = [{ weeks: 2, label: '2 weeks' }, { weeks: 4, label: '4 weeks' }, { weeks: 8, label: '8 weeks' }, { weeks: null, label: 'Until I end it' }]

export default function EditDetailsSheet({ open, onClose, client, onSave, onArchive, onPause, startPausing = false }) {
  const [breakWeeks, setBreakWeeks] = useState(4)
  const [pausingState, setPausing] = useState(false)
  // More, Pause coaching opens the sheet with the break options already showing.
  const pausing = pausingState || startPausing
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  // Fresh copy of the client each time the sheet opens.
  const f = form ?? { full_name: client.full_name ?? '', email: client.email ?? '', phone: client.phone ?? '', can_browse_programs: !!client.can_browse_programs }
  const set = (k) => (e) => setForm({ ...f, [k]: e.target.value })

  function close() { setForm(null); setError(null); setPausing(false); onClose() }

  // A break instead of leaving: reminders stop, they drop out of Needs you and the counts,
  // and a welcome-back message is ready on the day it ends.
  async function pause() {
    setSaving(true)
    const err = await onPause(breakWeeks ? addDays(toLocalDateStr(), breakWeeks * 7) : null)
    setSaving(false)
    if (err) { setError(err); return }
    close()
  }

  // Leaving clients: off your lists and their app locks, but nothing is deleted.
  async function archive() {
    const first = client.full_name?.split(' ')[0] || 'this client'
    if (!window.confirm(`Archive ${client.full_name}? ${first} drops off your lists and their app shows that coaching has ended. Everything they logged is kept, and you can restore them any time from Clients, Archived.\n\nOnly taking a break? Use Pause coaching instead.`)) return
    setSaving(true)
    const err = await onArchive(true)
    setSaving(false)
    if (err) { setError(err); return }
    close()
  }

  async function save(e) {
    e.preventDefault()
    if (!f.full_name.trim()) { setError('Add their name.'); return }
    setSaving(true)
    setError(null)
    const err = await onSave({ full_name: f.full_name.trim(), email: f.email.trim() || null, phone: f.phone.trim() || null, can_browse_programs: f.can_browse_programs })
    setSaving(false)
    if (err) { setError(err); return }
    close()
  }

  return (
    <Sheet open={open} onClose={close} title="Edit details">
      <form onSubmit={save} className="flex flex-col gap-4 pt-1">
        <Field label="Full name" required value={f.full_name} onChange={set('full_name')} autoComplete="off" />
        <Field
          label="Email" type="email" value={f.email} onChange={set('email')} autoComplete="off"
          hint={client.user_id ? 'For your records. Their sign-in email stays the same.' : 'Their invite link signs up with this email.'}
        />
        <Field label="Phone" type="tel" value={f.phone} onChange={set('phone')} autoComplete="off" />
        <div className="flex items-center gap-3 rounded-[16px] bg-surface-2 px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-ink">Can browse on-demand programs</span>
            <span className="block text-[13px] text-muted">Off: they see only the plan you set, plus your Workouts for an extra day.</span>
          </span>
          <Toggle checked={f.can_browse_programs} onChange={(v) => setForm({ ...f, can_browse_programs: v })} label="Can browse on-demand programs" />
        </div>
        {error && <p role="alert" className="text-sm text-bad bg-bad-soft rounded-[14px] px-4 py-3">{error}</p>}
        <Button type="submit" size="lg" block disabled={saving}>{saving ? 'Saving' : 'Save'}</Button>
        {onPause && !client.archived_at && !isPaused(client) && (
          pausing ? (
            <div className="rounded-[18px] bg-surface-2 p-4">
              <p className="text-[15px] font-bold text-ink">Pause {client.full_name?.split(' ')[0] || 'this client'}'s coaching</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">For a holiday, an injury or a busy patch. Their reminders stop and they drop out of Needs you. When the break ends, a welcome-back message is ready for you.</p>
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="How long">
                {BREAKS.map((b) => (
                  <button
                    key={b.label}
                    type="button"
                    role="radio"
                    aria-checked={breakWeeks === b.weeks}
                    onClick={() => setBreakWeeks(b.weeks)}
                    className={`h-9 px-3.5 rounded-full text-[13px] font-bold transition-colors ${breakWeeks === b.weeks ? 'bg-accent text-on-accent' : 'bg-surface text-muted hover:text-ink'}`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              <Button type="button" block className="mt-3" disabled={saving} onClick={pause}><Pause size={18} /> Pause coaching</Button>
            </div>
          ) : (
            <Button type="button" variant="secondary" block disabled={saving} onClick={() => setPausing(true)}>
              <Pause size={18} /> Pause coaching
            </Button>
          )
        )}
        {onArchive && !client.archived_at && (
          <Button type="button" variant="danger" block disabled={saving} onClick={archive}>
            <Archive size={18} /> Archive client
          </Button>
        )}
      </form>
    </Sheet>
  )
}

// PT sessions on the client's Overview: the weekly slots the coach books in, the next two
// weeks (cancel or restore one), the last four weeks to mark attended or missed, and a
// one-off session. Dates and times come from src/lib/ptSessions.js, as on the client's Home.
import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, Plus, X } from 'lucide-react'
import { supabase } from '../../supabase'
import { Button } from '../../ui'
import { Panel } from './parts'
import { toLocalDateStr } from '../lib'
import { WEEKDAYS, formatTime, slotLabel, sessionsBetween, attendance, plusDays } from '../../lib/ptSessions'

const cx = (...c) => c.filter(Boolean).join(' ')
const input = 'h-10 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent min-w-0'
const DURATIONS = [30, 45, 60, 75, 90]
const dayLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })

function SlotForm({ oneOff, today, onSave, onCancel }) {
  const [weekday, setWeekday] = useState(1)
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('18:00')
  const [duration, setDuration] = useState(60)
  const [location, setLocation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save() {
    if (!time) { setError('Pick a time.'); return }
    if (oneOff && (!date || date < today)) { setError('Pick today or a later day.'); return }
    setBusy(true); setError('')
    const err = await onSave({ weekday: Number(weekday), date, start_time: time, duration_min: Number(duration), location: location.trim() || null })
    setBusy(false)
    if (err) setError(err)
  }
  return (
    <div className="rounded-[16px] bg-surface-2 p-3 space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        {oneOff
          ? <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} aria-label="Day" className={input} />
          : <select value={weekday} onChange={(e) => setWeekday(e.target.value)} aria-label="Day of the week" className={input}>{WEEKDAYS.map((d, i) => <option key={d} value={i + 1}>{d}s</option>)}</select>}
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Start time" className={input} />
        <select value={duration} onChange={(e) => setDuration(e.target.value)} aria-label="Length" className={input}>{DURATIONS.map((m) => <option key={m} value={m}>{m} min</option>)}</select>
        <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} placeholder="Where (optional)" aria-label="Where" className={input} />
      </div>
      {error && <p className="text-[13px] text-bad">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="sm" className="flex-1" disabled={busy} onClick={save}>{busy ? 'Saving...' : oneOff ? 'Book this session' : 'Book every week'}</Button>
      </div>
    </div>
  )
}

function Row({ occ, children }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="flex-1 min-w-0">
        <span className={cx('block text-[15px] font-semibold truncate', occ.status === 'cancelled' ? 'text-muted line-through' : 'text-ink')}>{dayLabel(occ.date)}</span>
        <span className="block text-[13px] text-muted truncate">{formatTime(occ.start_time)}, {occ.duration_min} min{occ.slot_id ? '' : ', one-off'}{occ.location ? `, ${occ.location}` : ''}</span>
      </span>
      {children}
    </li>
  )
}

export default function PtSessionsPanel({ client }) {
  const today = toLocalDateStr()
  const [slots, setSlots] = useState(null)
  const [sessions, setSessions] = useState([])
  const [form, setForm] = useState(null) // 'weekly' | 'oneoff'

  const load = useCallback(() => {
    const from = plusDays(toLocalDateStr(), -28), to = plusDays(toLocalDateStr(), 21)
    Promise.all([
      supabase.from('pt_slots').select('*').eq('client_id', client.id).order('weekday').order('start_time'),
      supabase.from('pt_sessions').select('*').eq('client_id', client.id).gte('session_date', from).lte('session_date', to),
    ]).then(([a, b]) => { setSlots(a.data ?? []); setSessions(b.data ?? []) })
  }, [client.id])
  useEffect(() => { load() }, [load])

  if (!slots) return null
  const live = slots.filter((s) => !s.ends_on || s.ends_on >= today)
  const upcoming = sessionsBetween(slots, sessions, today, plusDays(today, 13))
  const past = sessionsBetween(slots, sessions, plusDays(today, -28), plusDays(today, -1)).reverse()
  const toMark = past.filter((s) => s.status === 'booked')
  const done = attendance(slots, sessions, plusDays(today, -28), plusDays(today, -1))

  async function addSlot(f) {
    const row = form === 'weekly'
      ? { coach_id: client.pt_id, client_id: client.id, weekday: f.weekday, start_time: f.start_time, duration_min: f.duration_min, location: f.location }
      : { coach_id: client.pt_id, client_id: client.id, slot_id: null, session_date: f.date, start_time: f.start_time, duration_min: f.duration_min, location: f.location, status: 'booked' }
    const { error } = await supabase.from(form === 'weekly' ? 'pt_slots' : 'pt_sessions').insert(row)
    if (error) return 'That could not be saved. Try again.'
    setForm(null); load(); return null
  }
  async function stopSlot(slot) {
    // Ends after yesterday; a slot that never started is removed.
    const q = slot.starts_on >= today
      ? supabase.from('pt_slots').delete().eq('id', slot.id)
      : supabase.from('pt_slots').update({ ends_on: plusDays(today, -1) }).eq('id', slot.id)
    await q; load()
  }
  async function setStatus(occ, status) {
    const q = occ.session
      ? supabase.from('pt_sessions').update({ status, updated_at: new Date().toISOString() }).eq('id', occ.session.id)
      : supabase.from('pt_sessions').insert({ coach_id: client.pt_id, client_id: client.id, slot_id: occ.slot_id, session_date: occ.date, start_time: occ.start_time, duration_min: occ.duration_min, location: occ.location, status })
    await q; load()
  }

  return (
    <Panel title="PT sessions" icon={CalendarClock}>
      <div className="space-y-4">
        {done.total - done.cancelled > 0 && (
          <p className="text-[14px] text-ink"><span className="font-bold tabular-nums">{done.attended} of {done.total - done.cancelled}</span> attended in the last 4 weeks</p>
        )}
        {live.length > 0 ? (
          <ul className="space-y-1.5">
            {live.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <span className="flex-1 min-w-0 text-[15px] text-ink truncate"><span className="font-semibold">{slotLabel(s)}</span>{s.location ? <span className="text-muted">, {s.location}</span> : null}</span>
                <button type="button" onClick={() => stopSlot(s)} className="text-[13px] font-semibold text-muted hover:text-ink shrink-0">Stop</button>
              </li>
            ))}
          </ul>
        ) : !form && <p className="text-[14px] text-muted">No regular session booked. Book their weekly slot and they get a reminder the evening before.</p>}

        {form ? <SlotForm oneOff={form === 'oneoff'} today={today} onSave={addSlot} onCancel={() => setForm(null)} /> : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setForm('weekly')}><Plus size={15} /> Weekly session</Button>
            <Button size="sm" variant="ghost" onClick={() => setForm('oneoff')}><Plus size={15} /> One-off</Button>
          </div>
        )}

        {upcoming.length > 0 && (
          <div>
            <p className="text-[13px] font-semibold text-muted">Next two weeks</p>
            <ul className="divide-y divide-line">
              {upcoming.map((o) => (
                <Row key={o.key} occ={o}>
                  {o.status === 'cancelled'
                    ? <button type="button" onClick={() => setStatus(o, 'booked')} className="text-[13px] font-semibold text-ink underline underline-offset-2">Restore</button>
                    : <button type="button" onClick={() => setStatus(o, 'cancelled')} aria-label={`Cancel ${dayLabel(o.date)}`} className="w-9 h-9 grid place-items-center rounded-full text-muted hover:bg-surface-2"><X size={16} /></button>}
                </Row>
              ))}
            </ul>
          </div>
        )}

        {toMark.length > 0 && (
          <div>
            <p className="text-[13px] font-semibold text-muted">Did they come?</p>
            <ul className="divide-y divide-line">
              {toMark.slice(0, 6).map((o) => (
                <Row key={o.key} occ={o}>
                  <Button size="sm" onClick={() => setStatus(o, 'attended')}>Came</Button>
                  <Button size="sm" variant="ghost" onClick={() => setStatus(o, 'no_show')}>Missed</Button>
                </Row>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  )
}

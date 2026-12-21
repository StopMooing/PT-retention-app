// Insights: a client's week at a glance in a pop-up, so the coach can go through a list
// without leaving the page. Arrows step to the previous or next client in the same list.
// Numbers come from the shared functions the profile and client app use.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, MessageSquare, ArrowUpRight, Trophy } from 'lucide-react'
import { supabase } from '../supabase'
import { Sheet, Avatar, Button, Chip } from '../ui'
import { toLocalDateStr } from './lib'
import { daysBetween } from '../client/dates'
import { weightChange, currentWeight } from '../client/metrics'
import { nextSession, formatTime, plusDays } from '../lib/ptSessions'
import { reasonFor } from './insights'

const LABEL = { Engaged: 'Engaged', Drifting: 'Drifting', 'At Risk': 'At risk', New: 'New', Inactive: 'Inactive', Paused: 'On a break' }
const DOT = { Engaged: 'bg-good', Drifting: 'bg-warn', 'At Risk': 'bg-bad', New: 'bg-faint', Inactive: 'bg-line-strong', Paused: 'bg-line-strong' }
const dayName = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })

function ago(day, today) {
  if (!day) return 'Never'
  const n = daysBetween(day, today)
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`
}

function Stat({ value, label }) {
  return (
    <div className="rounded-[16px] bg-surface-2 px-3.5 py-3 min-w-0">
      <p className="font-display text-[24px] leading-none text-ink tabular-nums truncate">{value}</p>
      <p className="text-[13px] text-muted mt-1">{label}</p>
    </div>
  )
}

function Row({ label, children }) {
  return (
    <div className="flex gap-3 py-3">
      <p className="w-28 shrink-0 text-[13px] font-semibold text-muted pt-0.5">{label}</p>
      <div className="flex-1 min-w-0 text-[15px] text-ink">{children}</div>
    </div>
  )
}

export default function ClientSummarySheet({ list, index, onIndex, onClose, logging, signsFor }) {
  const navigate = useNavigate()
  const c = index == null ? null : list[index]
  const [extra, setExtra] = useState({ id: null })
  const today = toLocalDateStr()

  useEffect(() => {
    if (!c) return
    let live = true
    Promise.all([
      supabase.from('body_weight_logs').select('weight_kg, logged_date').eq('client_id', c.id).gte('logged_date', plusDays(today, -45)).order('logged_date'),
      supabase.from('pt_slots').select('*').eq('client_id', c.id),
      supabase.from('pt_sessions').select('*').eq('client_id', c.id).gte('session_date', today).lte('session_date', plusDays(today, 56)),
    ]).then(([w, s, x]) => {
      if (live) setExtra({ id: c.id, weights: w.data ?? [], next: nextSession(s.data ?? [], x.data ?? [], today) })
    })
    return () => { live = false }
  }, [c, today])

  if (!c) return null
  const ready = extra.id === c.id
  const foodDays = [...(logging?.food?.[c.id] ?? [])].filter((d) => d > plusDays(today, -7)).length
  const daily = (logging?.daily?.[c.id] ?? []).filter((r) => r.checkin_date > plusDays(today, -7))
  const ck = c.ownCheckins?.[0]
  const change = ready ? weightChange(extra.weights, 30, today) : null
  const weight = ready ? currentWeight(extra.weights) : null
  const signs = signsFor?.(c) ?? []
  const status = c.paused ? 'Paused' : c.status
  // Last finished session (the list keeps each client's latest, however old).
  const lastSession = (c.logs ?? []).filter((w) => w.completed !== false).map((w) => toLocalDateStr(new Date(w.logged_at))).sort().at(-1) ?? null
  const joined = c.created_at ? new Date(c.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : null

  return (
    <Sheet open onClose={onClose} wide title={c.full_name} actions={list.length > 1 && (
      <div className="flex items-center gap-1">
        <span className="text-[13px] text-muted tabular-nums mr-1">{index + 1} of {list.length}</span>
        <button type="button" aria-label="Previous client" disabled={index === 0} onClick={() => onIndex(index - 1)} className="w-9 h-9 grid place-items-center rounded-full text-ink hover:bg-surface-2 disabled:opacity-30"><ChevronLeft size={18} /></button>
        <button type="button" aria-label="Next client" disabled={index === list.length - 1} onClick={() => onIndex(index + 1)} className="w-9 h-9 grid place-items-center rounded-full text-ink hover:bg-surface-2 disabled:opacity-30"><ChevronRight size={18} /></button>
      </div>
    )} footer={
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => navigate(`/messages/${c.id}`)}><MessageSquare size={17} /> Message</Button>
        <Button className="flex-1" onClick={() => navigate(`/clients/${c.id}`)}>Open profile <ArrowUpRight size={17} /></Button>
      </div>
    }>
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Avatar name={c.full_name} src={c.profile_photo_url} size={52} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-ink"><span className={`w-2.5 h-2.5 rounded-full ${DOT[status] ?? 'bg-faint'}`} />{LABEL[status] ?? status}</p>
            <p className="text-[14px] text-muted truncate">{c.paused ? 'On a break' : reasonFor(c, c.status)}{c.assignment?.programs?.name ? `. ${c.assignment.programs.name}` : ''}</p>
            {joined && <p className="text-[13px] text-faint">Client since {joined}</p>}
          </div>
        </div>

        {signs.length > 0 && <div className="flex flex-wrap gap-1.5">{signs.map((s) => <Chip key={s} className="!text-[12px]">{s}</Chip>)}</div>}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat value={c.sessions ?? 0} label="sessions, last 7 days" />
          <Stat value={lastSession ? ago(lastSession, today) : 'Not yet'} label="last session" />
          <Stat value={`${foodDays} of 7`} label="days food logged" />
          <Stat value={`${daily.length} of 7`} label="daily check-ins" />
        </div>

        <div className="divide-y divide-line">
          <Row label="Check-in">
            {ck ? (
              <>
                <p>{ck.submitted_at ? dayName(toLocalDateStr(new Date(ck.submitted_at))) : 'Sent'}{ck.coach_reply ? ', replied' : ', waiting for your reply'}</p>
                {(ck.training_score || ck.energy_score) && <p className="text-[14px] text-muted">Training {ck.training_score ?? '-'}/10, energy {ck.energy_score ?? '-'}/10</p>}
                {ck.blocker && <p className="text-[14px] text-muted mt-0.5">"{ck.blocker}"</p>}
              </>
            ) : <p className="text-muted">No check-in yet</p>}
          </Row>
          {c.missed > 0 && <Row label="Missed">{c.missed} planned {c.missed === 1 ? 'session' : 'sessions'} in a row</Row>}
          <Row label="Weight">
            {!ready ? <span className="text-muted">...</span> : weight == null ? <span className="text-muted">No weigh-ins lately</span> : (
              <p>{weight} kg{change && change.change !== 0 ? <span className="text-muted">, {change.change > 0 ? '+' : ''}{change.change} kg in 30 days</span> : change ? <span className="text-muted">, steady over 30 days</span> : null}</p>
            )}
          </Row>
          {ready && extra.next && (
            <Row label="Next PT">{extra.next.date === today ? 'Today' : dayName(extra.next.date)}, {formatTime(extra.next.start_time)}</Row>
          )}
          {c.newPb && <Row label="New best"><span className="inline-flex items-center gap-1.5"><Trophy size={15} /> {c.newPb.exercises?.name ?? 'A lift'}</span></Row>}
          {c.unreadMessages > 0 && <Row label="Messages">{c.unreadMessages} unread from them</Row>}
        </div>
      </div>
    </Sheet>
  )
}

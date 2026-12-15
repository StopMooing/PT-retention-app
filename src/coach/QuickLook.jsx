// Clients list: tap a client for a quick look without leaving the list. Their status,
// training (last 4 weeks, program and what's next), last check-in, body and food numbers,
// check-in tasks, starting answers and your latest notes. Open profile goes the full way.
// Numbers come from the same helpers as the list views (ClientsPage buildViews).
import { useEffect, useState } from 'react'
import { MessageSquare, ChevronRight, MessageCircle, Mail } from 'lucide-react'
import { supabase } from '../supabase'
import { Sheet, Button, Chip, Avatar } from '../ui'
import { STATUS, relativeDay, formatDate, checkinNote, missedLine } from './lib'
import { WeekBars } from './clientParts'
import { fetchIntake, intakeLines, INTAKE_GOALS } from '../lib/intake'
import { TASK_KINDS, taskLine } from '../lib/clientTasks'
import { fmtKg } from '../client/metrics'

// A link that looks like the secondary button (Text, Email).
const LINK_BTN = 'flex-1 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full font-bold text-[15px] bg-surface text-ink border border-line-strong hover:bg-surface-2'
const fmt = (d) => formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' })

function Section({ title, children }) {
  return (
    <section className="py-3 border-t border-line">
      <p className="text-[13px] font-semibold text-muted mb-1.5">{title}</p>
      {children}
    </section>
  )
}

export default function QuickLook({ client: c, helpers, weeks, onClose, onOpen, onMessage }) {
  const [more, setMore] = useState({ id: null, intake: null, notes: [] })
  useEffect(() => {
    let live = true
    Promise.all([
      fetchIntake(c.id),
      supabase.from('pt_notes').select('id, text, created_at').eq('client_id', c.id).order('created_at', { ascending: false }).limit(2),
    ]).then(([i, n]) => { if (live) setMore({ id: c.id, intake: i.data, notes: n.data ?? [] }) })
    return () => { live = false }
  }, [c.id])
  const ready = more.id === c.id

  const program = helpers.program(c)
  const food = helpers.food(c)
  const body = helpers.body(c)
  const best = helpers.best(c)
  const ci = c.ownCheckins?.[0] ?? null
  const answers = ready ? intakeLines(more.intake) : []
  // No goal written on their record: their first goal from the starting answers.
  const firstGoal = ready ? INTAKE_GOALS.find(([k]) => k === more.intake?.goals?.[0])?.[1] : null
  const weekTotal = (weeks ?? []).reduce((a, b) => a + (Number(b) || 0), 0)

  return (
    <Sheet
      open onClose={onClose} title={c.full_name}
      footer={
        <div className="flex gap-2">
          {/* App messages only reach clients on the app; for the rest, a text or an email. */}
          {c.user_id ? (
            <Button variant="secondary" className="flex-1" onClick={onMessage}><MessageSquare size={17} /> Message</Button>
          ) : c.phone ? (
            <a className={LINK_BTN} href={`sms:${c.phone.replace(/\s+/g, '')}`}><MessageCircle size={17} /> Text</a>
          ) : c.email ? (
            <a className={LINK_BTN} href={`mailto:${c.email}`}><Mail size={17} /> Email</a>
          ) : null}
          <Button className="flex-1" onClick={onOpen}>Open profile <ChevronRight size={17} /></Button>
        </div>
      }
    >
      <div className="flex items-center gap-3 pb-3">
        <Avatar name={c.full_name} src={c.profile_photo_url} size={48} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {c.archived_at ? <Chip>Archived</Chip> : <Chip tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Chip>}
            <span className="text-[13px] text-muted">{c.lastActive ? `Active ${relativeDay(c.lastActive).toLowerCase()}` : 'Not active yet'}</span>
          </div>
          <p className="text-[14px] text-ink mt-1 truncate">{c.goal || firstGoal || 'No goal set'}</p>
        </div>
      </div>

      <Section title="Training">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] text-ink">{weekTotal === 1 ? '1 session' : `${weekTotal} sessions`} in the last 4 weeks</span>
          <WeekBars weeks={weeks} />
        </div>
        {program && <p className="text-[14px] text-ink mt-1.5"><span className="font-bold">{program.name}</span>{program.line && <span className="text-muted"> · {program.line}</span>}</p>}
        {c.queued && <p className="text-[13px] text-muted">Up next: {c.queued.programs?.name || 'next program'} from {fmt(c.queued.start_date)}</p>}
        {c.missed >= 2 && <p className="text-[13px] font-semibold text-warn mt-1">{missedLine(c.missed, !!c.user_id)}</p>}
        {best && <p className="text-[13px] text-muted mt-1">Latest best: {best.exercises?.name || 'a lift'}, {fmtKg(best.value)} kg est. 1RM, {relativeDay(best.achieved_at).toLowerCase()}</p>}
      </Section>

      {ci && (
        <Section title={`Last weekly check-in, ${relativeDay(ci.submitted_at).toLowerCase()}`}>
          <p className="text-[14px] text-ink tabular-nums">Training {ci.training_score ?? '-'}/5 · Energy {ci.energy_score ?? '-'}/5{c.awaitingCheckin && <span className="font-bold text-warn"> · To reply</span>}</p>
          {checkinNote(ci) && <p className="text-[14px] text-muted mt-0.5">"{checkinNote(ci)}"</p>}
        </Section>
      )}

      {(body.last || food.days > 0) && (
        <Section title="Body and food">
          {body.last && (
            <p className="text-[14px] text-ink">
              {fmtKg(parseFloat(body.last.weight_kg))} kg <span className="text-muted">{relativeDay(body.last.logged_date).toLowerCase()}</span>
              {body.change && body.change.change !== 0 && <span className="text-muted"> · {body.change.change > 0 ? 'up' : 'down'} {fmtKg(Math.abs(body.change.change))} kg in 30 days</span>}
            </p>
          )}
          {food.days > 0 && (
            <p className="text-[14px] text-ink">
              Food logged {food.days} of 7 days{food.kcal != null && <span className="text-muted">, about {food.kcal.toLocaleString('en-AU')} kcal{food.targets.kcal > 0 ? ` of ${food.targets.kcal.toLocaleString('en-AU')}` : ''}</span>}
            </p>
          )}
        </Section>
      )}

      {c.tasks?.length > 0 && (
        <Section title="Check-in tasks">
          {c.tasks.map((t) => (
            <p key={t.id} className="text-[14px] text-ink">
              {TASK_KINDS[t.kind].label} <span className={t.st.state === 'late' ? 'font-bold text-warn' : 'text-muted'}>· {taskLine(t.st, fmt)}</span>
            </p>
          ))}
        </Section>
      )}

      {answers.length > 0 && (
        <Section title="Starting answers">
          <dl className="space-y-1">
            {answers.map((l) => (
              <div key={l.label} className="text-[14px]"><dt className="inline font-semibold text-ink">{l.label}: </dt><dd className="inline text-muted">{l.text}</dd></div>
            ))}
          </dl>
        </Section>
      )}

      {ready && more.notes.length > 0 && (
        <Section title="Your notes">
          {more.notes.map((n) => (
            <p key={n.id} className="text-[14px] text-ink whitespace-pre-wrap line-clamp-3 mb-1.5"><span className="text-muted">{formatDate(n.created_at, { day: 'numeric', month: 'short' })}: </span>{n.text}</p>
          ))}
        </Section>
      )}
    </Sheet>
  )
}

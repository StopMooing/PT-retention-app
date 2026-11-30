// Coach Overview: who needs me today, what's been happening, and how the business is doing.
// The full client list is its own page (ClientsPage.jsx); both read useCoachClients.
import { useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { Plus, MessageSquare, MessageCircle, MessageCircleHeart, Flame, X, ClipboardList, Sun, Upload, Trophy, ChevronRight } from 'lucide-react'
import { Card, Button, Chip, Avatar, Mark, Hero } from '../ui'
import { STATUS, relativeDay, checkinsThisWeek, checkinNote, firstName, messageTime, addDays, nudgeReason, nudgedAt, followUpDue, programEndingLine, retention, dayOf } from './lib'
import { TASK_KINDS } from '../lib/clientTasks'
import { useCoachClients } from './useCoachClients'
import { InviteButton, AddClientSheet } from './clientParts'
import ImportClientsSheet from './ImportClientsSheet'
import RecentActivity from './RecentActivity'
import { fmtKg } from '../client/metrics'
import NudgeSheet from './NudgeSheet'
import ReplySheet from './ReplySheet'
import NotificationBell from '../lib/Notifications'
import CheckinQuestionsSheet from './CheckinQuestionsSheet'

// Personal bests the coach has celebrated or waved off ("Not now"), kept on this device.
// A best is keyed by its row and time, so the next new best on that lift shows again.
const PB_SEEN = 'unfnshd-pb-seen'
const pbKey = (pb) => `${pb.id}:${pb.achieved_at}`
function readPbSeen() {
  try { return new Set(JSON.parse(localStorage.getItem(PB_SEEN) || '[]')) } catch { return new Set() }
}

// A coach with no clients yet (just signed up): three steps to their first client training,
// instead of an empty dashboard full of zeros.
function StartHere({ onAdd, onPrograms, onQuestions }) {
  const steps = [
    { title: 'Add your first client', body: "Their name and email. You'll get an invite link to send them, and they're in within a minute.", action: <Button onClick={onAdd}><Plus size={18} /> Add client</Button> },
    { title: 'Give them a program', body: 'Build your own set by set, or assign a ready-made one from the library and change it to suit.', action: <Button variant="secondary" onClick={onPrograms}>Open programs</Button> },
    { title: 'Set your check-in questions', body: 'Ask what you want to know each week, up to five questions. Their answers come with every check-in.', action: <Button variant="secondary" onClick={onQuestions}>Check-in questions</Button> },
  ]
  return (
    <div className="mt-6 space-y-4">
      <Hero className="!px-5 md:!px-7 !py-6">
        <p className="font-display text-[clamp(26px,5vw,34px)] leading-none">Welcome to UNFNSHD.</p>
        <p className="text-[15px] text-hero-muted mt-2 max-w-[560px]">Three steps and your first client is training with you. Once they are, this page shows who needs you each day.</p>
      </Hero>
      <div className="grid gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <Card key={s.title} className="flex flex-col">
            <p className="font-display text-[30px] leading-none text-faint tabular-nums">{i + 1}</p>
            <p className="mt-3 text-[17px] font-bold text-ink">{s.title}</p>
            <p className="mt-1.5 text-[14px] leading-relaxed text-muted flex-1">{s.body}</p>
            <div className="mt-4">{s.action}</div>
          </Card>
        ))}
      </div>
    </div>
  )
}

// Where everyone sits, as one bar: tap a part to open the Clients list filtered to it.
const HEALTH = [
  { value: 'Engaged', label: 'Engaged', bar: 'bg-good' },
  { value: 'Drifting', label: 'Drifting', bar: 'bg-warn' },
  { value: 'At Risk', label: 'At risk', bar: 'bg-bad' },
  { value: 'New', label: 'New', bar: 'bg-faint' },
]

function ClientHealth({ clients, onPick }) {
  const total = clients.length
  if (total === 0) return null
  // Every status is always listed (0 included), so the card reads the same for every coach.
  const counts = HEALTH.map((h) => ({ ...h, n: clients.filter((c) => c.status === h.value).length }))
  const parts = counts.filter((h) => h.n > 0)
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-bold text-ink">Client health</p>
        <p className="text-[13px] text-muted">Last 7 days</p>
      </div>
      <div className="flex h-3 rounded-full overflow-hidden gap-1 mt-3" role="img" aria-label={counts.map((h) => `${h.n} ${h.label.toLowerCase()}`).join(', ')}>
        {parts.map((h) => <div key={h.value} className={`${h.bar} rounded-full`} style={{ flexGrow: h.n }} />)}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-x-4 gap-y-2 mt-3">
        {counts.map((h) => (
          <button key={h.value} onClick={() => onPick(h.value)} disabled={h.n === 0} className="inline-flex items-center gap-2 text-[14px] text-ink hover:underline underline-offset-2 disabled:no-underline disabled:text-muted">
            <span className={`w-2.5 h-2.5 rounded-full ${h.bar}`} />
            <span className="font-bold tabular-nums">{h.n}</span> {h.label.toLowerCase()}
          </button>
        ))}
      </div>
    </Card>
  )
}

// This week's sessions across every client, and who has trained the most: people worth a
// well done. Fills the right column so the page reads as one piece next to Needs you.
function ShowingUp({ clients, onOpen }) {
  const rows = clients.map((c) => ({ c, n: c.sessions })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n)
  const total = rows.reduce((s, r) => s + r.n, 0)
  if (clients.length === 0) return null
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-bold text-ink">Showing up</p>
        <p className="text-[13px] text-muted">Last 7 days</p>
      </div>
      <p className="mt-2"><span className="font-display text-[36px] leading-none text-ink tabular-nums">{total}</span> <span className="text-[14px] text-muted">{total === 1 ? 'session' : 'sessions'} by {rows.length} of {clients.length} clients</span></p>
      {rows.length > 0 ? (
        <ul className="mt-3 border-t border-line">
          {rows.slice(0, 3).map(({ c, n }) => (
            <li key={c.id}>
              <button onClick={() => onOpen(c)} className="w-full flex items-center gap-2.5 py-2 text-left hover:opacity-80">
                <Avatar name={c.full_name} src={c.profile_photo_url} size={28} />
                <span className="flex-1 min-w-0 text-[14px] font-semibold text-ink truncate">{c.full_name}</span>
                <span className="inline-flex items-center gap-1 text-[13px] font-bold text-ink tabular-nums"><Flame size={14} className="text-accent" />{n}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted mt-2">Sessions show here as clients finish them, with the most consistent first.</p>
      )}
    </Card>
  )
}

// How well the coach keeps clients: the numbers a retention business lives by. Worked out
// by retention() in lib.js. Each line shows once there is something real to count.
function KeepingClients({ clients, reachOuts }) {
  const r = retention({ clients, reachOuts })
  const rows = [
    r.keptOf > 0 && { label: 'Kept this month', value: `${r.kept} of ${r.keptOf}` },
    r.stayMonths >= 0.5 && { label: 'Average stay', value: `${r.stayMonths < 10 ? r.stayMonths.toFixed(1) : Math.round(r.stayMonths)} months` },
    r.reached > 0 && { label: 'Came back after you reached out', value: `${r.cameBack} of ${r.reached}` },
  ].filter(Boolean)
  if (rows.length === 0) return null
  return (
    <Card>
      <p className="text-[15px] font-bold text-ink">Keeping clients</p>
      <dl className="mt-2">
        {rows.map((row, i) => (
          <div key={row.label} className={`flex items-baseline justify-between gap-3 py-2 ${i > 0 ? 'border-t border-line' : ''}`}>
            <dt className="text-[14px] text-muted">{row.label}</dt>
            <dd className="font-display text-[22px] leading-none text-ink tabular-nums whitespace-nowrap">{row.value}</dd>
          </div>
        ))}
      </dl>
      {r.reached === 0 && <p className="text-[13px] text-muted mt-1">Reach outs you send are counted here, and who came back after them.</p>}
    </Card>
  )
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'
}

function Scores({ ci }) {
  return (
    <span className="text-[13px] text-hero-muted tabular-nums whitespace-nowrap">
      Training {ci.training_score ?? '-'}/5 · Energy {ci.energy_score ?? '-'}/5
    </span>
  )
}

// One row of Needs you: who, why, and the one thing to do about it.
// chip: a status to show next to the name. line: why they're here. sub: a second note.
// action: { label, icon, onClick, quiet }. extra: anything after the button (Not now).
function NeedRow({ client: c, chip, line, sub, action, extra, onOpen }) {
  const Icon = action.icon
  return (
    <div className="flex items-center gap-3 py-3 animate-[need-in_420ms_cubic-bezier(.2,.8,.2,1)_both]">
      <Avatar name={c.full_name} src={c.profile_photo_url} size={40} />
      <button className="min-w-0 flex-1 text-left" onClick={onOpen}>
        <span className="flex items-center gap-2">
          <span className="font-bold truncate">{c.full_name}</span>
          {chip && STATUS[chip] && <Chip tone={STATUS[chip].tone}>{STATUS[chip].label}</Chip>}
        </span>
        {line && <span className="block text-[14px] text-hero-muted">{line}</span>}
        {sub && <span className="block text-[13px] text-hero-muted">{sub}</span>}
      </button>
      <button
        onClick={action.onClick}
        aria-label={`${action.label}, ${c.full_name}`}
        className={`h-[38px] max-sm:w-[38px] sm:px-4 rounded-full text-[13px] font-bold flex items-center justify-center gap-1.5 shrink-0 hover:opacity-90 active:scale-95 transition-transform ${action.quiet ? 'border border-hero-track text-on-hero' : 'bg-on-hero text-hero'}`}
      >
        <Icon size={15} /> <span className="max-sm:hidden">{action.label}</span>
      </button>
      {extra}
    </div>
  )
}

export default function Dashboard({ user }) {
  const navigate = useNavigate()
  const { openSettings } = useOutletContext() ?? {}
  const { loading, clients, enriched, active, checkins, personalBests, latestMsg, setLatestMsg, reachOuts, setReachOuts, addClient, addImported, endPause } = useCoachClients(user)
  const [pbSeen, setPbSeen] = useState(readPbSeen)
  const [importOpen, setImportOpen] = useState(false)
  const [nudgeKindFor, setNudgeKindFor] = useState(null) // { kind, reason } for a single-client nudge
  const [showAdd, setShowAdd] = useState(false)
  const [questionsOpen, setQuestionsOpen] = useState(false)
  const [nudge, setNudge] = useState(null) // clients to reach out to
  const [replyTo, setReplyTo] = useState(null) // { client, checkinId } while replying from Overview
  const [needGroup, setNeedGroup] = useState(null)
  const [needAll, setNeedAll] = useState(false)

  function markPbSeen(pb) {
    setPbSeen((prev) => {
      const next = new Set(prev).add(pbKey(pb))
      try { localStorage.setItem(PB_SEEN, JSON.stringify([...next].slice(-200))) } catch { /* private mode: fine for this visit */ }
      return next
    })
  }


  async function handleAddClient(fields) {
    const err = await addClient(fields)
    if (!err) setShowAdd(false)
    return err
  }

  // One row per client who is owed a reply (their latest check-in, new messages or
  // both), newest first. Reply opens their chat over Overview (ReplySheet).
  const replyItems = active
    .filter((c) => c.awaitingCheckin || c.unreadMessages > 0)
    .map((c) => {
      const m = latestMsg[c.id]
      const msgAt = c.unreadMessages > 0 ? m?.created_at ?? '' : ''
      const ciAt = c.awaitingCheckin?.submitted_at ?? ''
      return {
        id: c.id, client: c, ci: c.awaitingCheckin, count: c.unreadMessages,
        preview: c.unreadMessages > 0 && m && m.sender_id !== user.id ? m.body : '',
        at: new Date(msgAt || 0) > new Date(ciAt || 0) ? msgAt : ciAt,
      }
    })
    .sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0))
  // Each client shows once in Needs you, in this order: owed a reply, follow-up due, back
  // from a break, slipping, check-in late, program finishing, new personal best, not set up yet.
  const shown = new Set(replyItems.map((i) => i.id))
  const take = (list) => { list.forEach((c) => shown.add(c.id)); return list }
  const followUps = take(active.filter((c) => !shown.has(c.id) && !c.paused && followUpDue(c.reach)))
  const welcomes = take(active.filter((c) => !shown.has(c.id) && c.breakOver))
  const slipping = take(active
    .filter((c) => !shown.has(c.id) && (c.status === 'Drifting' || c.status === 'At Risk'))
    .sort((a, b) => ((a.lastActive ?? '') < (b.lastActive ?? '') ? -1 : 1)))
  // Reached out about it since it fell due: the follow-up reminder takes it from there.
  const remindedSince = (c, day) => !!c.reach && !!day && dayOf(c.reach.sent_at) >= day
  const lateCheckins = take(active.filter((c) => !shown.has(c.id) && !c.paused && c.checkinLate && !remindedSince(c, addDays(c.lastCheckinDay, 7))))
  // A program finishing with the next block already lined up needs nothing from the coach.
  const endingPrograms = take(active.filter((c) => !shown.has(c.id) && !c.paused && c.programEnd && !c.queued && !(c.reach?.kind === 'program' && remindedSince(c, addDays(c.programEnd.end, -7)))))
  // A check-in task (photos, weigh-in, measurements) more than 2 days late, not reminded since.
  const lateTasks = take(active.filter((c) => !shown.has(c.id) && !c.paused && c.lateTask && !remindedSince(c, c.lateTask.st.due)))
  // A new best in the last 3 days, not yet celebrated (a reach-out since counts) or waved off.
  const celebrate = take(active.filter((c) => !shown.has(c.id) && !c.paused && c.newPb && !pbSeen.has(pbKey(c.newPb)) && !(c.reach && c.reach.sent_at > c.newPb.achieved_at)))
  const notStarted = active.filter((c) => !shown.has(c.id) && c.status === 'New' && !c.user_id)

  const coachFirst = firstName(user?.user_metadata?.full_name ?? '')
  const needsCount = replyItems.length + followUps.length + welcomes.length + slipping.length + lateCheckins.length + endingPrograms.length + lateTasks.length + celebrate.length + notStarted.length
  const counted = active.filter((c) => !c.paused)

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Mark size={40} className="text-ink animate-pulse" />
      </div>
    )
  }

  function openNudge(c, kind = null, reason = null) {
    setNudgeKindFor(kind ? { kind, reason } : null)
    setNudge([c])
  }

  // Everyone who needs the coach, in four groups the coach flicks between with chips.
  const replyRows = replyItems.map((item) => {
                const c = item.client
                const ci = item.ci
                const note = ci ? checkinNote(ci) : ''
                return (
                  <div key={item.id} className="flex items-center gap-3 py-3 animate-[need-in_420ms_cubic-bezier(.2,.8,.2,1)_both]">
                    <Avatar name={c.full_name} src={c.profile_photo_url} size={40} />
                    <button className="min-w-0 flex-1 text-left" onClick={() => navigate(`/clients/${c.id}`)}>
                      <p className="flex flex-wrap items-baseline gap-x-2 min-w-0">
                        <span className="font-bold">{c.full_name}</span>
                        {item.at && <span className="text-[13px] text-hero-muted whitespace-nowrap">{ci && item.at === ci.submitted_at ? relativeDay(item.at) : messageTime(item.at)}</span>}
                      </p>
                      {ci && (
                        <span className="flex items-center gap-2 flex-wrap">
                          <Scores ci={ci} />
                          {c.status !== 'Engaged' && <Chip tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Chip>}
                        </span>
                      )}
                      {item.count > 0 && (
                        <span className="flex items-center gap-1.5 text-[13px] font-bold">
                          <MessageCircle size={14} /> {item.count === 1 ? 'New message' : `${item.count} new messages`}
                        </span>
                      )}
                      {(item.preview || note) && <p className="text-[14px] text-hero-muted truncate mt-0.5">"{item.preview || note}"</p>}
                      {c.programEnd && !c.paused && !c.queued && <p className="text-[13px] text-hero-muted mt-0.5">{programEndingLine(c.programEnd)}</p>}
                    </button>
                    <button
                      onClick={() => setReplyTo({ client: c, checkinId: ci?.id ?? null })}
                      aria-label={`Reply to ${c.full_name}`}
                      className="h-[38px] max-sm:w-[38px] sm:px-4 rounded-full bg-on-hero text-hero text-[13px] font-bold flex items-center justify-center gap-1.5 shrink-0 hover:opacity-90"
                    >
                      <MessageSquare size={15} /> <span className="max-sm:hidden">Reply</span>
                    </button>
                  </div>
                )
              })
  const slipRows = [
    ...followUps.map((c) => (
      <NeedRow
        key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)}
        chip={c.status === 'Drifting' || c.status === 'At Risk' ? c.status : null}
        line={`No reply since you reached out ${relativeDay(c.reach.sent_at).toLowerCase()}${c.reach.channel === 'text' ? ' by text' : ''}`}
        action={{ label: 'Follow up', icon: MessageCircleHeart, onClick: () => openNudge(c, 'followup', `No reply since you reached out ${relativeDay(c.reach.sent_at).toLowerCase()}.`) }}
      />
    )),
    ...slipping.map((c) => {
      const open = c.reach && !c.reach.came_back_at && !c.reach.closed_at ? c.reach.sent_at : null
      const nudged = open ?? nudgedAt(latestMsg[c.id], user.id, c.lastActive)
      return (
        <NeedRow
          key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)}
          chip={c.status}
          line={nudgeReason(c)}
          sub={nudged ? `You reached out ${relativeDay(nudged).toLowerCase()}, waiting to hear back` : null}
          action={{ label: nudged ? 'Follow up' : 'Reach out', icon: MessageCircleHeart, quiet: !!nudged, onClick: () => openNudge(c, nudged ? 'followup' : null) }}
        />
      )
    }),
    ...lateCheckins.map((c) => (
      <NeedRow
        key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)}
        line={`Weekly check-in ${c.checkinLate} days late`}
        action={{ label: 'Remind', icon: MessageCircleHeart, onClick: () => openNudge(c, 'checkin', `Weekly check-in ${c.checkinLate} days late. Still training, just not checking in.`) }}
      />
    )),
  ]
  const setupRows = [
    ...endingPrograms.map((c) => (
      <NeedRow
        key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)}
        line={programEndingLine(c.programEnd)}
        action={{ label: 'Next block', icon: ClipboardList, onClick: () => navigate(`/clients/${c.id}`, { state: { tab: 'training', assign: true } }) }}
      />
    )),
    ...lateTasks.map((c) => {
      const k = TASK_KINDS[c.lateTask.kind]
      const line = `${k.label} ${c.lateTask.st.late} days late`
      return (
        <NeedRow
          key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)}
          line={line}
          action={{ label: 'Remind', icon: MessageCircleHeart, onClick: () => openNudge(c, `task_${c.lateTask.kind}`, `${line}.`) }}
        />
      )
    }),
  ]
  const celebrateRows = [
    ...welcomes.map((c) => (
      <NeedRow
        key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)}
        line={`Back from a break ${relativeDay(c.pause_until).toLowerCase()}`}
        action={{ label: 'Welcome back', icon: Sun, onClick: () => openNudge(c, 'welcome', `Back from a break ${relativeDay(c.pause_until).toLowerCase()}.`) }}
      />
    )),
    ...celebrate.map((c) => (
      <NeedRow
        key={c.id} client={c} onOpen={() => navigate(`/clients/${c.id}`)}
        line={`New best on ${c.newPb.exercises?.name || 'a lift'}, ${fmtKg(c.newPb.value)} kg est. 1RM`}
        extra={<button onClick={() => markPbSeen(c.newPb)} aria-label={`Not now, ${c.full_name}`} title="Not now" className="w-[38px] h-[38px] rounded-full flex items-center justify-center text-hero-muted hover:text-on-hero hover:bg-hero-track shrink-0"><X size={16} /></button>}
        action={{ label: 'Celebrate', icon: Trophy, onClick: () => openNudge(c, 'pb', `New best on ${c.newPb.exercises?.name || 'a lift'}, ${fmtKg(c.newPb.value)} kg est. 1RM.`) }}
      />
    )),
  ]
  setupRows.push(
    ...notStarted.map((c) => (
                <div key={c.id} className="flex items-center gap-3 py-3 animate-[need-in_420ms_cubic-bezier(.2,.8,.2,1)_both]">
                  <Avatar name={c.full_name} src={c.profile_photo_url} size={40} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => navigate(`/clients/${c.id}`)}>
                    <span className="block font-bold truncate">{c.full_name}</span>
                    <span className="block text-[14px] text-hero-muted">Has not set up their account yet</span>
                  </button>
                  <InviteButton client={c} compact />
                </div>
              )),
  )
  const groups = [
    { id: 'replies', label: 'Replies', rows: replyRows },
    { id: 'slipping', label: 'Slipping', rows: slipRows },
    { id: 'celebrate', label: 'Celebrate', rows: celebrateRows },
    { id: 'setup', label: 'To set up', rows: setupRows },
  ].filter((g) => g.rows.length > 0)
  // The chosen group, or the first one with anyone in it. Five rows, then Show all.
  const group = groups.find((g) => g.id === needGroup) ?? groups[0]
  const SHOW = 5
  const rowsShown = group && !needAll ? group.rows.slice(0, SHOW) : group?.rows ?? []

  return (
    <div className="pb-8">
      <AddClientSheet open={showAdd} onClose={() => setShowAdd(false)} onSave={handleAddClient} />

      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-muted">{new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="font-display text-[clamp(34px,8vw,44px)] leading-none text-ink mt-1">{greeting()}{coachFirst ? `, ${coachFirst}` : ''}.</h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <NotificationBell role="coach" tone="chip" onNavigate={(t) => navigate(t.path)} />
          {openSettings && (
            <button onClick={openSettings} aria-label="You: account and settings" className="md:hidden rounded-full shrink-0">
              <Avatar name={user?.user_metadata?.full_name || user?.email} size={40} />
            </button>
          )}
          <Button variant="secondary" onClick={() => setImportOpen(true)} size="md" className="shrink-0 max-md:hidden" aria-label="Import clients">
            <Upload size={18} /> <span className="max-sm:hidden">Import</span>
          </Button>
          <Button onClick={() => setShowAdd(true)} size="md" className="shrink-0 max-sm:h-10 max-sm:px-4">
            <Plus size={18} /> <span className="max-sm:hidden">Add client</span><span className="sm:hidden">Add</span>
          </Button>
        </div>
      </div>

      <CheckinQuestionsSheet open={questionsOpen} onClose={() => setQuestionsOpen(false)} />
      {!loading && clients.length === 0 ? (
        <StartHere onAdd={() => setShowAdd(true)} onPrograms={() => navigate('/program-builder')} onQuestions={() => setQuestionsOpen(true)} />
      ) : (<>
      <div className="grid grid-cols-1 gap-4 mt-6 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
        <div className="flex flex-col gap-4 min-w-0">
        {/* Needs you */}
        <Hero className="min-w-0 !px-5 md:!px-6 animate-[rise-in_420ms_cubic-bezier(.2,.8,.2,1)_both]">
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-[clamp(24px,5vw,30px)] leading-none">
              {needsCount === 0 ? 'All caught up' : needsCount === 1 ? '1 client needs you' : `${needsCount} clients need you`}
            </p>
          </div>
          {groups.length > 0 && (
            <div className="flex gap-1.5 mt-3.5 overflow-x-auto [scrollbar-width:none] -mx-1 px-1" role="tablist" aria-label="Who needs you">
              {groups.map((g) => {
                const on = g.id === group.id
                return (
                  <button
                    key={g.id}
                    role="tab"
                    aria-selected={on}
                    onClick={() => { setNeedGroup(g.id); setNeedAll(false) }}
                    className={`h-9 px-3.5 rounded-full text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${on ? 'bg-on-hero text-hero' : 'bg-hero-track text-on-hero hover:opacity-90'}`}
                  >
                    {g.label} <span className="tabular-nums opacity-70">{g.rows.length}</span>
                  </button>
                )
              })}
            </div>
          )}
          {needsCount === 0 ? (
            <p className="text-[14px] text-hero-muted mt-2">Every check-in and message has a reply, and everyone is showing up.</p>
          ) : (
            <>
              <div key={group.id} className="mt-2 divide-y divide-hero-track">
                {rowsShown}
              </div>
              {group.rows.length > SHOW && (
                <button onClick={() => setNeedAll(!needAll)} className="mt-1 h-9 text-[13px] font-bold text-hero-muted hover:text-on-hero">
                  {needAll ? 'Show fewer' : `Show all ${group.rows.length}`}
                </button>
              )}
            </>
          )}
        </Hero>
        <RecentActivity clients={active} checkins={checkins} personalBests={personalBests} onOpen={(c) => navigate(`/clients/${c.id}`)} />
        </div>

        {/* Summary, then client health under it */}
        <div className="flex flex-col gap-4 min-w-0 animate-[rise-in_420ms_120ms_cubic-bezier(.2,.8,.2,1)_both]">
        <Card className="!py-2 !px-5 grid grid-cols-4 lg:grid-cols-1 gap-x-3">
          {[
            { label: 'Clients', value: active.length },
            // Share of current clients showing up: the number a retention business lives by.
            // Clients on a break are left out until they're back.
            ...(counted.length > 0 ? [{ label: 'Engaged', value: `${Math.round((counted.filter((c) => c.status === 'Engaged').length / counted.length) * 100)}%` }] : []),
            { label: 'Check-ins this week', short: 'This week', value: checkinsThisWeek(checkins) },
            // Sessions done in the last 7 days across current clients (same count as each profile).
            { label: 'Sessions in 7 days', short: 'Sessions', value: active.reduce((n, c) => n + (c.sessions || 0), 0) },
          ].map((s, i) => (
            <div key={s.label} className={`py-2.5 lg:flex lg:items-baseline lg:justify-between ${i > 0 ? 'lg:border-t lg:border-line' : ''}`}>
              <p className="text-[13px] lg:text-[14px] font-semibold text-muted truncate">
                {s.short ? <><span className="lg:hidden">{s.short}</span><span className="max-lg:hidden">{s.label}</span></> : s.label}
              </p>
              <p className="font-display text-[30px] lg:text-[36px] leading-none tabular-nums text-ink mt-1 lg:mt-0">{s.value}</p>
            </div>
          ))}
        </Card>
        <ClientHealth clients={counted} onPick={(v) => navigate('/clients', { state: { filter: v } })} />
        <ShowingUp clients={counted} onOpen={(c) => navigate(`/clients/${c.id}`)} />
        <KeepingClients clients={enriched} reachOuts={reachOuts} />
        <Card as="button" onClick={() => navigate('/clients')} className="w-full flex items-center justify-between gap-3 text-left">
          <span className="text-[15px] font-bold text-ink">All {active.length} clients</span>
          <ChevronRight size={18} className="text-faint" />
        </Card>
        </div>
      </div>

      <NudgeSheet
        open={!!nudge}
        clients={nudge ?? []}
        coachId={user.id}
        kind={nudgeKindFor?.kind}
        reason={nudgeKindFor?.reason}
        onClose={() => { setNudge(null); setNudgeKindFor(null) }}
        onSent={(msgs) => {
          setLatestMsg((prev) => ({ ...prev, ...Object.fromEntries(msgs.map((m) => [m.client_id, m])) }))
          if (nudgeKindFor?.kind === 'welcome') msgs.forEach((m) => endPause(m.client_id))
          if (nudgeKindFor?.kind === 'pb') msgs.forEach((m) => { const c = enriched.find((x) => x.id === m.client_id); if (c?.newPb) markPbSeen(c.newPb) })
        }}
        onLogged={(rows) => {
          if (rows.length) setReachOuts((prev) => [...rows, ...prev.map((r) => (rows.some((n) => n.client_id === r.client_id) && !r.closed_at && !r.came_back_at ? { ...r, closed_at: new Date().toISOString() } : r))])
          if (nudgeKindFor?.kind === 'welcome') rows.filter((r) => r.channel === 'text').forEach((r) => endPause(r.client_id))
        }}
      />
      {replyTo && (
        <ReplySheet
          client={replyTo.client}
          checkinId={replyTo.checkinId}
          userId={user.id}
          onClose={() => setReplyTo(null)}
          onOpenMessages={() => navigate(`/messages/${replyTo.client.id}`, replyTo.checkinId ? { state: { replyCheckin: replyTo.checkinId } } : undefined)}
        />
      )}
      <ImportClientsSheet open={importOpen} onClose={() => setImportOpen(false)} coachId={user.id} existing={clients} onImported={addImported} />

      </>)}
    </div>
  )
}

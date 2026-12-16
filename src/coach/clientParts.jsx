// Pieces shared by the coach's Overview and Clients pages.
import { useState } from 'react'
import { ChevronRight, ChevronLeft, Link2, Check, Send } from 'lucide-react'
import { supabase } from '../supabase'
import { Button, Sheet, Field } from '../ui'

// "1 of 3" with back and forward buttons, for lists shown a page at a time.
export function Pager({ page, pages, onPage, tone }) {
  const btn = tone === 'hero'
    ? 'w-9 h-9 rounded-full flex items-center justify-center text-on-hero hover:bg-hero-track disabled:opacity-30'
    : 'w-9 h-9 rounded-full flex items-center justify-center text-ink hover:bg-surface-2 disabled:opacity-30'
  return (
    <div className="flex items-center gap-1 shrink-0">
      <button className={btn} onClick={() => onPage(page - 1)} disabled={page === 0} aria-label="Previous page"><ChevronLeft size={18} /></button>
      <span className={`text-[13px] font-semibold tabular-nums ${tone === 'hero' ? 'text-hero-muted' : 'text-muted'}`}>{page + 1} of {pages}</span>
      <button className={btn} onClick={() => onPage(page + 1)} disabled={page >= pages - 1} aria-label="Next page"><ChevronRight size={18} /></button>
    </div>
  )
}

// A client who has not claimed an account needs their invite link. Once they have one
// they check in inside the app, so there is nothing to hand them.
// header: the profile header's version. Full labels, one row the height of the buttons
// beside it (no "Sent" line under them: the header's detail line says when it went), and
// onSent tells the profile the new date.
export function InviteButton({ client, compact, header = false, onSent }) {
  const [copied, setCopied] = useState(false)
  const [sending, setSending] = useState(false)
  const [sentAt, setSentAt] = useState(client.invite_sent_at ?? null)
  const [problem, setProblem] = useState(null)
  if (client.user_id) return null
  if (!client.email) {
    return (
      <span title="Add an email to this client before you can invite them" className="text-xs font-semibold text-faint whitespace-nowrap">
        Needs email
      </span>
    )
  }
  const link = `${window.location.origin}/claim/${client.claim_token}`
  async function handleCopy(e) {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy this invite link:', link)
    }
  }
  // Emails the same link to the client (send-invite function), from no-reply@unfnshd.app
  // with replies coming to the coach.
  async function handleSend(e) {
    e.stopPropagation()
    if (sending) return
    setSending(true)
    setProblem(null)
    const { data, error } = await supabase.functions.invoke('send-invite', { body: { clientId: client.id } })
    setSending(false)
    if (data?.ok) { setSentAt(data.sentAt); onSent?.(data.sentAt); return }
    let code = data?.error
    if (!code && error?.context?.json) { try { code = (await error.context.json())?.error } catch { /* not JSON */ } }
    setProblem(code === 'email_not_set_up' ? "Email isn't switched on yet. Copy the link instead." : code === 'already_on_app' ? 'Already on the app.' : "Couldn't send. Try again, or copy the link.")
  }
  const sentLabel = sentAt ? `Sent ${new Date(sentAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : null
  return (
    <span className="inline-flex flex-col items-end gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
      <span className="inline-flex items-center gap-1.5">
        <Button variant="secondary" size="sm" onClick={handleSend} disabled={sending} title={sentAt ? 'Email the invite again' : 'Email the invite to the client'}>
          <Send size={15} />
          {sending ? 'Sending' : sentAt ? (compact ? 'Resend' : header ? 'Resend invite' : 'Send again') : compact ? 'Invite' : 'Send invite'}
        </Button>
        <Button variant="ghost" size="sm" onClick={handleCopy} title="Copy the invite link to send yourself" aria-label="Copy invite link">
          {copied ? <Check size={16} className="text-accent" /> : <Link2 size={16} />}
          {!compact && (copied ? 'Copied' : 'Copy link')}
        </Button>
      </span>
      {(problem || (sentLabel && !header)) && <span className={`text-[12px] font-semibold ${problem ? 'text-bad' : 'text-muted'}`}>{problem ?? sentLabel}</span>}
    </span>
  )
}

export function AddClientSheet({ open, onClose, onSave }) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [goal, setGoal] = useState('')
  const [phone, setPhone] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  function reset() {
    setFullName(''); setEmail(''); setGoal(''); setPhone(''); setError(null); setLoading(false)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    // Name and email are all it needs (the invite goes to the email). Goal and phone can wait.
    if (!fullName.trim()) { setError('Add their name.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Add an email address their invite can go to.'); return }
    setLoading(true)
    const err = await onSave({ full_name: fullName.trim(), email: email.trim(), goal: goal.trim() || null, phone: phone.trim() || null })
    if (err) { setError(err); setLoading(false) } else reset()
  }

  return (
    <Sheet open={open} onClose={() => { reset(); onClose() }} title="Add client">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 pt-1">
        <Field label="Full name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jane Smith" autoComplete="off" />
        <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jane@example.com" hint="Their invite link is tied to this email." autoComplete="off" />
        <Field label="Goal (optional)" type="text" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="For example, get strong for summer" />
        <Field label="Phone (optional)" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0400 000 000" />
        {error && <p className="text-sm text-bad bg-bad-soft rounded-[14px] px-4 py-3">{error}</p>}
        <Button type="submit" size="lg" block disabled={loading} className="mt-1">
          {loading ? 'Saving' : 'Add client'}
        </Button>
        <p className="text-[13px] text-muted text-center -mt-1">Next you can send their invite and give them a program.</p>
      </form>
    </Sheet>
  )
}

// Sessions in each of the last 4 weeks as small bars, this week's dark, with its count.
export function WeekBars({ weeks }) {
  const max = Math.max(3, ...weeks)
  return (
    <span className="inline-flex items-end gap-1 h-7" aria-label={`Sessions in the last 4 weeks: ${weeks.join(', ')}`}>
      {weeks.map((n, i) => (
        <span key={i} className="flex flex-col items-center justify-end gap-0.5 w-5 h-full">
          <span className={`w-full rounded-[3px] ${i === 3 ? 'bg-accent' : 'bg-line-strong'}`} style={{ height: `${Math.max(8, (n / max) * 100)}%` }} />
        </span>
      ))}
      <span className="text-[13px] font-bold text-ink tabular-nums ml-1">{weeks[3]}</span>
    </span>
  )
}

// Where every client sits, as one bar: Engaged, Drifting, At risk, New, Inactive, each part
// as long as its count, with a legend underneath. Tap a part of the legend to filter to it.
// Overview and Clients both draw it from here, so the two pages always agree.
const HEALTH = [
  { value: 'Engaged', label: 'Engaged', bar: 'bg-good' },
  { value: 'Drifting', label: 'Drifting', bar: 'bg-warn' },
  { value: 'At Risk', label: 'At risk', bar: 'bg-bad' },
  { value: 'New', label: 'New', bar: 'bg-faint' },
  { value: 'Inactive', label: 'Inactive', bar: 'bg-line-strong' },
]

export function HealthBar({ clients, onPick, active, legendClass = 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-x-4 gap-y-2 mt-3' }) {
  const counts = HEALTH.map((h) => ({ ...h, n: clients.filter((c) => c.status === h.value).length }))
  const parts = counts.filter((h) => h.n > 0)
  return (
    <>
      <div className="flex h-3 rounded-full overflow-hidden gap-1" role="img" aria-label={counts.map((h) => `${h.n} ${h.label.toLowerCase()}`).join(', ')}>
        {parts.map((h) => <div key={h.value} className={`${h.bar} rounded-full`} style={{ flexGrow: h.n }} />)}
      </div>
      <div className={legendClass}>
        {counts.map((h) => (
          <button
            key={h.value}
            type="button"
            onClick={() => onPick(h.value)}
            disabled={h.n === 0}
            aria-pressed={active ? active === h.value : undefined}
            className={`inline-flex items-center gap-2 text-[14px] text-ink rounded-full hover:underline underline-offset-2 disabled:no-underline disabled:text-muted ${active === h.value ? 'font-bold underline' : ''}`}
          >
            <span className={`w-2.5 h-2.5 rounded-full ${h.bar}`} />
            <span className="font-bold tabular-nums">{h.n}</span> {h.label.toLowerCase()}
          </button>
        ))}
      </div>
    </>
  )
}

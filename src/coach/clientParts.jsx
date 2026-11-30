// Pieces shared by the coach's Overview and Clients pages.
import { useState } from 'react'
import { ChevronRight, ChevronLeft, Link2, Check } from 'lucide-react'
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
export function InviteButton({ client, compact }) {
  const [copied, setCopied] = useState(false)
  if (client.user_id) return null
  if (!client.email) {
    return (
      <span title="Add an email to this client before you can invite them" className="text-xs font-semibold text-faint whitespace-nowrap">
        Needs email
      </span>
    )
  }
  async function handleCopy(e) {
    e.stopPropagation()
    const link = `${window.location.origin}/claim/${client.claim_token}`
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy this invite link:', link)
    }
  }
  return (
    <Button variant="secondary" size="sm" onClick={handleCopy} title="Copy account invite link" className="shrink-0">
      {copied ? <Check size={16} className="text-accent" /> : <Link2 size={16} />}
      {compact ? (copied ? 'Copied' : 'Invite') : copied ? 'Copied' : 'Copy invite'}
    </Button>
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
    setLoading(true)
    const err = await onSave({ full_name: fullName, email: email.trim(), goal, phone })
    if (err) { setError(err); setLoading(false) } else reset()
  }

  return (
    <Sheet open={open} onClose={() => { reset(); onClose() }} title="Add client">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
        <Field label="Full name" type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jane Smith" autoComplete="off" />
        <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jane@example.com" hint="Their invite link is tied to this email." autoComplete="off" />
        <Field label="Goal" type="text" required value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="For example, get strong for summer" />
        <Field label="Phone" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0400 000 000" />
        {error && <p className="text-sm text-bad bg-bad-soft rounded-[14px] px-4 py-3">{error}</p>}
        <Button type="submit" size="lg" block disabled={loading} className="mt-1">
          {loading ? 'Saving' : 'Add client'}
        </Button>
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

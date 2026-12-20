// Weekly payments to the coach, through Stripe (supabase/functions/stripe-billing).
// variant 'home': only when something needs doing (not set up yet, or a failed payment).
// variant 'profile': always, once the coach has set a price. Nothing shows before that.
import { useEffect, useState } from 'react'
import { CreditCard } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Button } from '../ui'

const money = (c) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0 })}`
const day = (ts) => new Date(ts).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })
const PAYING = ['active', 'trialing']

export default function Membership({ client, coachName, variant = 'profile' }) {
  const [price, setPrice] = useState(undefined)
  const [billing, setBilling] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const justPaid = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('billing') === 'done'

  useEffect(() => {
    if (!client.pt_id) return
    let live = true
    Promise.all([
      supabase.from('coach_billing').select('weekly_price_cents').eq('coach_id', client.pt_id).maybeSingle(),
      supabase.from('client_billing').select('*').eq('client_id', client.id).maybeSingle(),
    ]).then(([p, b]) => { if (live) { setPrice(p.data?.weekly_price_cents ?? null); setBilling(b.data ?? null) } })
    return () => { live = false }
  }, [client.id, client.pt_id])

  async function go(action) {
    setBusy(true); setError('')
    const { data, error: e } = await supabase.functions.invoke('stripe-billing', { body: { action } })
    if (data?.url) { window.location.href = data.url; return }
    setBusy(false)
    const code = data?.error ?? (await e?.context?.json?.().catch(() => null))?.error
    setError(code === 'not_configured' ? `Payments aren't switched on yet. ${coachName || 'Your coach'} will let you know.` : 'That did not open. Try again in a moment.')
  }

  if (!price) return null
  const status = billing?.status ?? 'none'
  const paying = PAYING.includes(status)
  const failed = status === 'past_due' || status === 'unpaid'
  const needsSetup = ['none', 'canceled', 'incomplete', 'incomplete_expired'].includes(status)
  if (variant === 'home' && (justPaid || !(needsSetup || failed))) return null

  const amount = money(billing?.price_cents ?? price)
  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-full bg-surface-2 text-ink grid place-items-center shrink-0"><CreditCard size={19} /></span>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-muted">Coaching with {coachName || 'your coach'}</p>
          {paying ? (
            <>
              <p className="text-[17px] font-bold text-ink">{amount} a week</p>
              {billing.current_period_end && <p className="text-[13px] text-muted">{billing.cancel_at_period_end ? `Ends ${day(billing.current_period_end)}` : `Next payment ${day(billing.current_period_end)}`}</p>}
            </>
          ) : failed ? (
            <>
              <p className="text-[17px] font-bold text-ink">Your last payment didn't go through</p>
              <p className="text-[13px] text-muted">Update your card or account and it will try again.</p>
            </>
          ) : justPaid ? (
            <p className="text-[17px] font-bold text-ink">Thanks, your payments are being set up</p>
          ) : (
            <>
              <p className="text-[17px] font-bold text-ink">{amount} a week</p>
              <p className="text-[13px] text-muted">Pay by card, Apple Pay, Google Pay or bank account. Cancel any time.</p>
            </>
          )}
        </div>
      </div>
      {error && <p className="text-[13px] text-bad">{error}</p>}
      {!justPaid && (paying || failed
        ? <Button variant={failed ? 'primary' : 'secondary'} size="sm" disabled={busy} onClick={() => go('portal')}>{busy ? 'Opening...' : failed ? 'Update payment' : 'Manage payment'}</Button>
        : <Button size="sm" disabled={busy} onClick={() => go('checkout')}>{busy ? 'Opening...' : 'Set up weekly payments'}</Button>)}
    </Card>
  )
}

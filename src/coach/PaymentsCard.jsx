// Payments on Insights: the coach's weekly price, who is paying, this month's takings and
// any failed payments. Money moves through Stripe (stripe-billing and stripe-webhook edge
// functions); this only reads what the webhook recorded.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CreditCard } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Button, SectionLabel } from '../ui'

const money = (c) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`
const input = 'h-11 w-28 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent'

export default function PaymentsCard({ user, clients = [] }) {
  const navigate = useNavigate()
  const [price, setPrice] = useState(undefined)
  const [draft, setDraft] = useState('30')
  const [editing, setEditing] = useState(false)
  const [billing, setBilling] = useState([])
  const [payments, setPayments] = useState([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    Promise.all([
      supabase.from('coach_billing').select('weekly_price_cents').eq('coach_id', user.id).maybeSingle(),
      supabase.from('client_billing').select('client_id, status, price_cents, cancel_at_period_end').eq('coach_id', user.id),
      supabase.from('billing_payments').select('client_id, amount_cents, status, paid_at').eq('coach_id', user.id).gte('paid_at', monthStart.toISOString()),
    ]).then(([p, b, pay]) => {
      if (!live) return
      const cents = p.data?.weekly_price_cents ?? null
      setPrice(cents)
      if (cents) setDraft(String(cents / 100))
      setBilling(b.data ?? [])
      setPayments(pay.data ?? [])
    })
    return () => { live = false }
  }, [user.id])

  async function save() {
    const cents = Math.round(Number(draft) * 100)
    if (!(cents >= 500 && cents <= 100000)) return
    setBusy(true)
    const q = price == null
      ? supabase.from('coach_billing').insert({ coach_id: user.id, weekly_price_cents: cents })
      : supabase.from('coach_billing').update({ weekly_price_cents: cents, updated_at: new Date().toISOString() }).eq('coach_id', user.id)
    const { error } = await q
    setBusy(false)
    if (!error) { setPrice(cents); setEditing(false) }
  }

  if (price === undefined) return null
  const name = Object.fromEntries(clients.map((c) => [c.id, c.full_name]))
  const paying = billing.filter((b) => ['active', 'trialing'].includes(b.status))
  const failing = billing.filter((b) => ['past_due', 'unpaid'].includes(b.status))
  const taken = payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount_cents, 0)
  const weekly = paying.reduce((s, b) => s + (b.price_cents ?? price ?? 0), 0)
  const valid = Number(draft) >= 5 && Number(draft) <= 1000

  return (
    <section>
      <SectionLabel>Payments</SectionLabel>
      <Card className="space-y-4">
        {price == null || editing ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-ink"><CreditCard size={17} /> Weekly price for clients</p>
            <p className="text-[14px] text-muted">Clients see a "Set up weekly payments" button once this is saved. Money goes to your Stripe account.</p>
            <div className="flex items-center gap-2">
              <span className="text-[17px] font-bold text-ink">$</span>
              <input inputMode="decimal" value={draft} onChange={(e) => setDraft(e.target.value.replace(/[^\d.]/g, ''))} aria-label="Weekly price in dollars" className={input} />
              <span className="text-[15px] text-muted">a week</span>
            </div>
            <div className="flex gap-2">
              {editing && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
              <Button size="sm" disabled={!valid || busy} onClick={save}>{busy ? 'Saving...' : 'Save price'}</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <p><span className="block font-display text-[26px] leading-none text-ink tabular-nums">{paying.length}</span><span className="text-[13px] text-muted">paying weekly</span></p>
              <p><span className="block font-display text-[26px] leading-none text-ink tabular-nums">{money(weekly)}</span><span className="text-[13px] text-muted">a week</span></p>
              <p><span className="block font-display text-[26px] leading-none text-ink tabular-nums">{money(taken)}</span><span className="text-[13px] text-muted">taken this month</span></p>
            </div>
            {failing.length > 0 && (
              <div>
                <p className="text-[13px] font-semibold text-muted mb-1">Payment didn't go through</p>
                {failing.map((b) => (
                  <button key={b.client_id} type="button" onClick={() => navigate(`/clients/${b.client_id}`)} className="block text-[15px] font-semibold text-ink hover:underline">{name[b.client_id] ?? 'A client'}</button>
                ))}
              </div>
            )}
            <p className="text-[13px] text-muted">{money(price)} a week for new clients. <button type="button" onClick={() => setEditing(true)} className="font-semibold text-ink underline underline-offset-2">Change</button></p>
          </>
        )}
      </Card>
    </section>
  )
}

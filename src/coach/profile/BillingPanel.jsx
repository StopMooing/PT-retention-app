// The client's payment status on their Overview, from what the Stripe webhook recorded.
// Hidden until the coach has set a weekly price.
import { useEffect, useState } from 'react'
import { CreditCard } from 'lucide-react'
import { supabase } from '../../supabase'
import { Panel } from './parts'

const money = (c) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0 })}`
const day = (ts) => new Date(ts).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })

function billingLine(b) {
  if (!b || ['none', 'incomplete', 'incomplete_expired'].includes(b.status)) return 'Not set up yet. They see a "Set up weekly payments" button in the app.'
  if (b.status === 'canceled') return 'Payments cancelled.'
  if (b.status === 'past_due' || b.status === 'unpaid') return "Last payment didn't go through. Stripe is trying again."
  const price = b.price_cents ? `${money(b.price_cents)} a week` : 'Paying weekly'
  if (!b.current_period_end) return price
  return `${price}, ${b.cancel_at_period_end ? 'ends' : 'next payment'} ${day(b.current_period_end)}`
}

export default function BillingPanel({ client }) {
  const [state, setState] = useState(undefined)
  useEffect(() => {
    let live = true
    Promise.all([
      supabase.from('coach_billing').select('weekly_price_cents').eq('coach_id', client.pt_id).maybeSingle(),
      supabase.from('client_billing').select('*').eq('client_id', client.id).maybeSingle(),
    ]).then(([p, b]) => { if (live) setState({ price: p.data?.weekly_price_cents ?? null, billing: b.data ?? null }) })
    return () => { live = false }
  }, [client.id, client.pt_id])
  if (!state?.price) return null
  return (
    <Panel title="Payments" icon={CreditCard}>
      <p className="text-[15px] text-ink">{billingLine(state.billing)}</p>
    </Panel>
  )
}

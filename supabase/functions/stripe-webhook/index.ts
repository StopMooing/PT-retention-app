// Stripe tells us about payments here (no sign-in; every request is checked against
// STRIPE_WEBHOOK_SECRET with Stripe's signature scheme, and anything unsigned or older than
// five minutes is refused). Keeps client_billing in step with the subscription, records
// each invoice in billing_payments, and tells the coach when a payment fails.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const enc = new TextEncoder()

async function verify(raw: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]))
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3))
  const t = Number(parts.t)
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${raw}`)))
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('')
  // Same-length comparison that does not stop early.
  return sigs.some((s) => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0)
}

const iso = (sec?: number | null) => (sec ? new Date(sec * 1000).toISOString() : null)

async function billingFor(customer: string | null, clientId?: string | null) {
  if (clientId) {
    const { data } = await db.from('client_billing').select('*').eq('client_id', clientId).maybeSingle()
    if (data) return data
  }
  if (!customer) return null
  const { data } = await db.from('client_billing').select('*').eq('stripe_customer_id', customer).maybeSingle()
  return data
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')
  if (!secret) return new Response('not configured', { status: 503 })
  const raw = await req.text()
  if (!(await verify(raw, req.headers.get('stripe-signature') ?? '', secret))) return new Response('bad signature', { status: 400 })
  const event = JSON.parse(raw)
  const obj = event.data?.object ?? {}

  if (event.type === 'checkout.session.completed' && obj.mode === 'subscription') {
    const b = await billingFor(obj.customer, obj.metadata?.client_id)
    if (b) await db.from('client_billing').update({ stripe_subscription_id: obj.subscription, status: 'active', updated_at: new Date().toISOString() }).eq('client_id', b.client_id)
  }

  if (event.type?.startsWith('customer.subscription.')) {
    const b = await billingFor(obj.customer, obj.metadata?.client_id)
    if (b) {
      const item = obj.items?.data?.[0]
      await db.from('client_billing').update({
        stripe_subscription_id: obj.id,
        status: event.type === 'customer.subscription.deleted' ? 'canceled' : obj.status,
        price_cents: item?.price?.unit_amount ?? b.price_cents,
        current_period_end: iso(obj.current_period_end ?? item?.current_period_end),
        cancel_at_period_end: !!obj.cancel_at_period_end,
        updated_at: new Date().toISOString(),
      }).eq('client_id', b.client_id)
    }
  }

  if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
    const b = await billingFor(obj.customer, null)
    if (b) {
      const paid = event.type === 'invoice.paid'
      const amount = paid ? obj.amount_paid : obj.amount_due
      await db.from('billing_payments').upsert({
        client_id: b.client_id, coach_id: b.coach_id, stripe_invoice_id: obj.id, amount_cents: amount ?? 0,
        status: paid ? 'paid' : 'failed', paid_at: iso(obj.status_transitions?.paid_at) ?? new Date().toISOString(),
      }, { onConflict: 'stripe_invoice_id' })
      if (paid) {
        await db.from('client_billing').update({ last_payment_at: new Date().toISOString(), last_payment_cents: amount, updated_at: new Date().toISOString() }).eq('client_id', b.client_id)
      } else {
        const { data: c } = await db.from('clients').select('full_name').eq('id', b.client_id).maybeSingle()
        const first = (c?.full_name ?? '').trim().split(/\s+/)[0] || 'A client'
        await db.from('notifications').upsert({
          user_id: b.coach_id, kind: 'payment_failed', title: `${first}'s payment didn't go through`,
          body: 'Stripe will try again. You can check it on their profile.', link: `/clients/${b.client_id}`, dedupe_key: obj.id,
        }, { onConflict: 'user_id,kind,dedupe_key', ignoreDuplicates: true })
      }
    }
  }

  return new Response(JSON.stringify({ received: true }), { headers: { 'content-type': 'application/json' } })
})

// Client payments with Stripe. POST { action: 'checkout' } starts weekly payments at the
// coach's price (Stripe Checkout: card, Apple Pay, Google Pay, BECS direct debit) and
// returns { url }; { action: 'portal' } returns a Stripe page to change card or cancel.
// Signed-in clients only (JWT checked). STRIPE_SECRET_KEY is an edge function secret that
// Luke adds himself. Billing rows are written here (customer id) and by stripe-webhook.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const SITE = 'https://unfnshd.app'
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })

async function stripe(path: string, params: Record<string, string>) {
  const key = Deno.env.get('STRIPE_SECRET_KEY')
  if (!key) throw new Error('not_configured')
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data?.error?.message ?? 'stripe_error')
  return data
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method' })
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: auth } = await db.auth.getUser(token)
  const user = auth?.user
  if (!user) return json(401, { error: 'auth' })

  let action = ''
  try { action = (await req.json())?.action ?? '' } catch { /* no body */ }

  const { data: client } = await db.from('clients').select('id, pt_id, full_name, email, archived_at').eq('user_id', user.id).maybeSingle()
  if (!client || !client.pt_id || client.archived_at) return json(403, { error: 'no_coach' })
  const { data: billing } = await db.from('client_billing').select('*').eq('client_id', client.id).maybeSingle()

  try {
    if (action === 'portal') {
      if (!billing?.stripe_customer_id) return json(400, { error: 'no_customer' })
      const s = await stripe('billing_portal/sessions', { customer: billing.stripe_customer_id, return_url: `${SITE}/my-workout?tab=home` })
      return json(200, { url: s.url })
    }
    if (action !== 'checkout') return json(400, { error: 'action' })
    if (billing && ['active', 'trialing', 'past_due'].includes(billing.status)) return json(409, { error: 'already_paying' })

    const { data: price } = await db.from('coach_billing').select('weekly_price_cents').eq('coach_id', client.pt_id).maybeSingle()
    if (!price) return json(400, { error: 'no_price' })
    const { data: coach } = await db.from('profiles').select('full_name').eq('id', client.pt_id).maybeSingle()
    const coachFirst = (coach?.full_name ?? '').trim().split(/\s+/)[0] || 'your coach'

    let customer = billing?.stripe_customer_id
    if (!customer) {
      const c = await stripe('customers', { email: client.email ?? user.email ?? '', name: client.full_name ?? '', 'metadata[client_id]': client.id })
      customer = c.id
      await db.from('client_billing').upsert({ client_id: client.id, coach_id: client.pt_id, stripe_customer_id: customer, updated_at: new Date().toISOString() })
    }
    const s = await stripe('checkout/sessions', {
      mode: 'subscription',
      customer: customer!,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'aud',
      'line_items[0][price_data][unit_amount]': String(price.weekly_price_cents),
      'line_items[0][price_data][recurring][interval]': 'week',
      'line_items[0][price_data][product_data][name]': `Coaching with ${coachFirst}`,
      'payment_method_types[0]': 'card',
      'payment_method_types[1]': 'au_becs_debit',
      'metadata[client_id]': client.id,
      'subscription_data[metadata][client_id]': client.id,
      'subscription_data[metadata][coach_id]': client.pt_id,
      success_url: `${SITE}/my-workout?tab=home&billing=done`,
      cancel_url: `${SITE}/my-workout?tab=home`,
    })
    return json(200, { url: s.url })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'error'
    return json(msg === 'not_configured' ? 503 : 502, { error: msg === 'not_configured' ? 'not_configured' : 'stripe_error' })
  }
})

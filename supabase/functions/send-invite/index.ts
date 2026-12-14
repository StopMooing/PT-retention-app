// Emails a client their invite to set up UNFNSHD (the same /claim link the coach can copy).
// Called by the signed-in coach with { clientId }. Runs as that coach (their JWT), so the
// database only lets them invite their own clients. Sends through Resend from
// no-reply@unfnshd.app, with replies going to the coach. Needs the RESEND_API_KEY secret.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const SITE = 'https://unfnshd.app'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const first = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || ''

function emailHtml(clientFirst: string, coachName: string, link: string) {
  const coach = esc(coachName)
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#F7F2EA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F2EA;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
          <tr><td style="padding:0 4px 20px;font-size:26px;font-weight:800;letter-spacing:0.5px;color:#1C1A17;">UNFNSHD</td></tr>
          <tr><td style="background:#FFFFFF;border:1px solid #E6D3B3;border-radius:20px;padding:28px 24px;">
            <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#1C1A17;">${clientFirst ? `${esc(clientFirst)}, your` : 'Your'} training is ready</h1>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#1C1A17;">${coach} has set you up on UNFNSHD. Your program, check-ins, food and messages with ${esc(first(coachName)) || 'your coach'} are all in one place.</p>
            <p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#1C1A17;">Tap the button to choose a password and you're in.</p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px;"><tr><td style="background:#1C1A17;border-radius:999px;">
              <a href="${link}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:700;color:#F7F2EA;text-decoration:none;">Set up my account</a>
            </td></tr></table>
            <p style="margin:0;font-size:14px;line-height:1.5;color:#5C564D;">Or copy this link into your browser:<br><a href="${link}" style="color:#5C564D;word-break:break-all;">${link}</a></p>
          </td></tr>
          <tr><td style="padding:18px 4px 0;font-size:13px;line-height:1.5;color:#5C564D;">Questions? Reply to this email and it goes to ${coach}.</td></tr>
          <tr><td style="padding:6px 4px 0;font-size:13px;line-height:1.5;color:#5C564D;">We aren't done. unfnshd.app</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const authHeader = req.headers.get('Authorization') ?? ''
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: { user } } = await db.auth.getUser()
  if (!user) return json({ error: 'sign_in' }, 401)

  let clientId = ''
  try { clientId = String((await req.json())?.clientId ?? '') } catch { /* empty body */ }
  if (!clientId) return json({ error: 'client' }, 400)

  const { data: client } = await db.from('clients')
    .select('id, full_name, email, claim_token, user_id, pt_id, invite_sent_at').eq('id', clientId).maybeSingle()
  if (!client || client.pt_id !== user.id) return json({ error: 'not_your_client' }, 403)
  if (client.user_id) return json({ error: 'already_on_app' }, 409)
  if (!client.email || !client.claim_token) return json({ error: 'no_email' }, 400)
  // One email a minute per client, so a double tap doesn't send two.
  if (client.invite_sent_at && Date.now() - Date.parse(client.invite_sent_at) < 60_000) return json({ ok: true, sentAt: client.invite_sent_at, repeat: true })

  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) return json({ error: 'email_not_set_up' }, 503)

  const { data: coach } = await db.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const coachName = coach?.full_name?.trim() || 'Your coach'
  const link = `${SITE}/claim/${client.claim_token}`
  const clientFirst = first(client.full_name)
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'UNFNSHD <no-reply@unfnshd.app>',
      to: [client.email],
      reply_to: user.email ? [user.email] : undefined,
      subject: `${first(coachName) || 'Your coach'} has set you up on UNFNSHD`,
      html: emailHtml(clientFirst, coachName, link),
      text: `${clientFirst ? `${clientFirst}, your` : 'Your'} training is ready.\n\n${coachName} has set you up on UNFNSHD. Choose a password here and you're in:\n${link}\n\nQuestions? Reply to this email and it goes to ${coachName}.`,
    }),
  })
  if (!res.ok) {
    console.error('resend', res.status, await res.text())
    return json({ error: 'send_failed' }, 502)
  }
  const sentAt = new Date().toISOString()
  const { error: upErr } = await db.from('clients').update({ invite_sent_at: sentAt }).eq('id', client.id)
  if (upErr) console.error('invite_sent_at', upErr)
  return json({ ok: true, sentAt })
})

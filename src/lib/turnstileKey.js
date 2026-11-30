// The Cloudflare Turnstile site key (public). Empty means the bot check is off.
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || ''

// The form's button works straight away; if the check hasn't finished when someone
// presses it, wait for it (a few seconds at most) instead of making them wait to press.
export async function waitForCaptcha(ref, ms = 8000) {
  if (!TURNSTILE_SITE_KEY) return undefined
  for (let waited = 0; !ref.current && waited < ms; waited += 100) {
    await new Promise((r) => setTimeout(r, 100))
  }
  return ref.current || undefined
}

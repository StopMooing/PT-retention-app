// Cloudflare Turnstile: a check that the person signing up or in is not a script.
// Most people never see it; Cloudflare only shows a box to tick when something looks off.
// Off until VITE_TURNSTILE_SITE_KEY is set in Vercel. Supabase then needs CAPTCHA switched
// on (Authentication > Attack protection) with the matching secret, and checks the token.
// A token works once, so the form gives this a new `key` after every attempt.
import { useEffect, useRef } from 'react'
import { TURNSTILE_SITE_KEY } from './turnstileKey'

let scriptPromise = null
function loadScript() {
  if (window.turnstile) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      s.async = true
      s.onload = () => resolve()
      s.onerror = () => { scriptPromise = null; reject(new Error('Turnstile did not load')) }
      document.head.appendChild(s)
    })
  }
  return scriptPromise
}

export default function Turnstile({ onToken }) {
  const box = useRef(null)
  const cb = useRef(onToken)
  useEffect(() => { cb.current = onToken })

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return
    let id = null
    let gone = false
    loadScript().then(() => {
      if (gone || !box.current) return
      id = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY,
        appearance: 'interaction-only',
        theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
        callback: (token) => cb.current(token),
        'expired-callback': () => cb.current(null),
        'error-callback': () => cb.current(null),
      })
    }).catch(() => cb.current(null))
    return () => {
      gone = true
      if (id !== null && window.turnstile) window.turnstile.remove(id)
    }
  }, [])

  if (!TURNSTILE_SITE_KEY) return null
  return <div ref={box} className="flex justify-center empty:hidden" />
}

// Weekly check of the library exercise videos (exercise_library_videos). For each one it asks
// YouTube's public oEmbed address whether the video still exists and may be embedded. If not
// (removed, made private, or embedding turned off), the row is marked ok = false and the app
// stops showing it; the exercise then appears under "No video yet" on the Exercises page.
// A video that comes back is marked ok again. Title and channel are refreshed on the way.
// Called by the weekly job in migrations/20261130232517_check_videos_cron.sql.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

type Row = { exercise_id: string; youtube_id: string; is_short: boolean }

// true: plays; false: gone or not embeddable; null: could not tell (leave as is).
async function check(r: Row): Promise<{ ok: boolean | null; title?: string; channel?: string }> {
  const page = `https://www.youtube.com/watch?v=${r.youtube_id}`
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(page)}`)
    if (res.ok) {
      const j = await res.json()
      return { ok: true, title: j.title, channel: j.author_name }
    }
    if ([400, 401, 403, 404].includes(res.status)) return { ok: false }
    return { ok: null }
  } catch {
    return { ok: null }
  }
}

// Peek mode ({ peek: [ids], frames: true }): looks videos up without saving anything, for
// choosing new library videos. Returns channel, title, whether it plays in the app, whether
// it is a Short, and (frames) the middle preview frame as base64 so it can be looked at.
async function peek(ids: string[], frames: boolean) {
  return await Promise.all(ids.slice(0, 60).map(async (id) => {
    const c = await check({ exercise_id: '', youtube_id: id, is_short: true })
    let short: boolean | null = null
    try {
      const r = await fetch(`https://www.youtube.com/shorts/${id}`, { redirect: 'manual' })
      short = r.status === 200
    } catch { /* unknown */ }
    let frame: string | null = null
    if (frames) {
      try {
        const r = await fetch(`https://i.ytimg.com/vi/${id}/2.jpg`)
        if (r.ok) {
          const bytes = new Uint8Array(await r.arrayBuffer())
          let bin = ''
          for (const b of bytes) bin += String.fromCharCode(b)
          frame = btoa(bin)
        }
      } catch { /* none */ }
    }
    return { id, ok: c.ok, channel: c.channel ?? null, title: c.title ?? null, short, frame }
  }))
}

Deno.serve(async (req) => {
  const body = await req.json().catch(() => ({}))
  if (Array.isArray(body?.peek)) {
    return new Response(JSON.stringify(await peek(body.peek.filter((x: unknown) => typeof x === 'string' && /^[A-Za-z0-9_-]{11}$/.test(x)), !!body.frames)), { headers: { 'Content-Type': 'application/json' } })
  }
  const { data, error } = await db.from('exercise_library_videos').select('exercise_id, youtube_id, is_short').limit(5000)
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  const rows = (data ?? []) as Row[]
  let ok = 0, broken = 0, unknown = 0
  // A few at a time so YouTube is not hammered.
  for (let i = 0; i < rows.length; i += 8) {
    await Promise.all(rows.slice(i, i + 8).map(async (r) => {
      const c = await check(r)
      if (c.ok === null) { unknown++; return }
      if (c.ok) ok++; else broken++
      const patch: Record<string, unknown> = { ok: c.ok, checked_at: new Date().toISOString() }
      if (c.title) patch.title = c.title
      if (c.channel) patch.channel = c.channel
      await db.from('exercise_library_videos').update(patch).eq('exercise_id', r.exercise_id)
    }))
  }
  return new Response(JSON.stringify({ checked: rows.length, ok, broken, unknown }), { headers: { 'Content-Type': 'application/json' } })
})

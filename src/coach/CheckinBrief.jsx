// A short AI read of a client's week, on their weekly check-in, for the coach only: what
// changed, something to celebrate, something to ask, and a line to start the reply with.
// Made once per check-in by /api/chat (mode checkin_brief) and kept in checkin_briefs, so
// opening the check-in again just reads it. auto: make it straight away (a check-in still
// waiting for a reply); otherwise a button makes it on request.
import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { supabase } from '../supabase'

const cache = new Map() // checkin id -> brief, for this visit
// checkin id -> the request in flight: a check-in can show in two places at once (a page
// lays out phone and desktop views), and they share one AI call instead of making two.
const pending = new Map()

async function requestBrief(checkinId) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Not signed in')
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ mode: 'checkin_brief', checkin_id: checkinId }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.brief) throw new Error(data.error || 'Request failed')
  return data.brief
}

export default function CheckinBrief({ checkinId, auto = false, onUseReply, compact = false }) {
  const [brief, setBrief] = useState(() => cache.get(checkinId) ?? null)
  const [state, setState] = useState(brief ? 'ready' : 'idle') // idle | loading | ready | error

  async function make() {
    setState('loading')
    try {
      if (!pending.has(checkinId)) pending.set(checkinId, requestBrief(checkinId).finally(() => pending.delete(checkinId)))
      const b = await pending.get(checkinId)
      cache.set(checkinId, b)
      setBrief(b)
      setState('ready')
    } catch (e) {
      console.error('Check-in summary error:', e)
      setState('error')
    }
  }

  // A summary made before is read straight from the database (no AI call). Then, for a
  // check-in still waiting on a reply, one is made.
  useEffect(() => {
    if (cache.has(checkinId)) return
    let gone = false
    supabase.from('checkin_briefs').select('brief').eq('checkin_id', checkinId).maybeSingle().then(({ data }) => {
      if (gone) return
      if (data?.brief) { cache.set(checkinId, data.brief); setBrief(data.brief); setState('ready') }
      else if (auto) make()
    })
    return () => { gone = true }
    // make is stable for this card; run once per check-in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkinId, auto])

  if (state === 'idle') {
    return (
      <button type="button" onClick={make} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface-2 text-ink text-[13px] font-bold">
        <Sparkles size={15} /> Summarise their week
      </button>
    )
  }
  if (state === 'loading') {
    return <p className="text-[13px] text-muted inline-flex items-center gap-1.5"><Sparkles size={15} className="animate-pulse" /> Reading their week...</p>
  }
  if (state === 'error') {
    return (
      <p className="text-[13px] text-muted">
        Couldn't make the summary right now. <button type="button" onClick={make} className="font-bold text-ink underline underline-offset-2">Try again</button>
      </p>
    )
  }
  return (
    <div className="rounded-[16px] bg-accent-soft px-4 py-3">
      <p className="text-[12px] font-bold text-muted inline-flex items-center gap-1.5"><Sparkles size={13} /> Their week, in short</p>
      {brief.changed?.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {brief.changed.map((c, i) => <li key={i} className="text-[14px] text-ink leading-snug flex gap-2"><span aria-hidden="true" className="text-muted">•</span><span>{c}</span></li>)}
        </ul>
      )}
      {!compact && brief.praise && <p className="text-[14px] text-ink leading-snug mt-2"><span className="font-bold">Celebrate: </span>{brief.praise}</p>}
      {!compact && brief.ask && <p className="text-[14px] text-ink leading-snug mt-1"><span className="font-bold">Ask: </span>{brief.ask}</p>}
      {onUseReply && brief.reply_start && (
        <button type="button" onClick={() => onUseReply(brief.reply_start)} className="mt-2.5 h-8 px-3 rounded-full bg-surface text-ink text-[13px] font-bold">
          Start my reply with this
        </button>
      )}
    </div>
  )
}

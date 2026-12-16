// Messages: the private thread between the client and their coach, with the client's
// check-ins in it (weekly check-ins, the coach's replies, daily check-ins with a note).
// Uses the shared useConversation (src/lib/messages.js), the same timeline the coach
// sees. It loads the thread, keeps messages live and marks the coach's messages read
// while this screen is open. Only shown to clients with a coach.
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Sparkles, Dumbbell, Utensils, ClipboardCheck } from 'lucide-react'
import { useConversation, markConversationOpened } from '../lib/messages'
import { CheckinChatCard, DailyChatCard, ReplyLabel } from '../lib/CheckinChatCards'
import { CoachAvatar, Loading } from './common'
import { ChatAttachment, AttachButton, PendingAttachment } from '../lib/ChatAttachments'
import { uploadErrorText, defaultCaption, useChatAttachment } from '../lib/chatMedia'
import { toLocalDateStr, chatDayLabel, clockTime, formatShortDate } from './dates'
import { checkinStatus } from './metrics'
import { Card } from '../ui'

const cx = (...c) => c.filter(Boolean).join(' ')
const isCard = (it) => it?.kind === 'checkin' || it?.kind === 'daily'

// Timeline items grouped by local day, oldest first: [{ day, items }].
function byDay(items) {
  const out = []
  for (const it of items) {
    const day = toLocalDateStr(new Date(it.at))
    if (out[out.length - 1]?.day !== day) out.push({ day, items: [] })
    out[out.length - 1].items.push(it)
  }
  return out
}

export default function MessagesTab({ clientId, userId, coachName, coachPhoto, checkins, onAsk, onCheckin }) {
  const { items, loading, error, send } = useConversation({ clientId, userId, viewer: 'client' })
  // The client's latest message: 'Seen' under it once the coach has read it.
  const lastMineId = [...items].reverse().find((it) => it.kind === 'message' && it.mine)?.key ?? null
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)
  const endRef = useRef(null)
  const name = coachName || 'your coach'
  const { att, pick, clear, upload } = useChatAttachment(clientId)

  // Newest at the bottom, in view.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [items.length, loading])

  // Check-in replies count as read once Messages has been opened.
  useEffect(() => {
    markConversationOpened(clientId)
  }, [clientId])

  async function submit() {
    const body = draft.trim()
    if ((!body && !att.file) || sending) return
    setSending(true)
    setSendError(null)
    let attachment
    if (att.file) {
      const res = await upload()
      if (res?.error) { setSending(false); setSendError(uploadErrorText(res.error)); return }
      attachment = res
    }
    const { ok } = await send(body, attachment)
    setSending(false)
    if (ok) { setDraft(''); clear() }
    else setSendError("Couldn't send. Check your signal and try again.")
  }

  // Enter sends on a keyboard; on a phone Enter is a new line and the button sends.
  function onKeyDown(e) {
    const finePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches
    if (e.key === 'Enter' && !e.shiftKey && finePointer) {
      e.preventDefault()
      submit()
    }
  }

  const today = toLocalDateStr()
  const status = checkinStatus(checkins ?? [], today)
  return (
    <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:px-8 lg:items-start">
    <div className="min-h-[calc(100vh-128px)] flex flex-col lg:col-span-8">
      <header className="sticky top-0 z-20 bg-bg border-b border-line px-5 pt-[max(env(safe-area-inset-top),20px)] pb-3 flex items-center gap-3">
        <CoachAvatar name={coachName} src={coachPhoto} size={48} />
        <div className="min-w-0">
          <h1 className="font-display text-[28px] text-ink leading-none truncate">{coachName || 'Your coach'}</h1>
          <p className="text-[13px] text-muted">Your coach</p>
        </div>
      </header>

      <div className="flex-1 px-4 pt-4 pb-28">
        {loading ? (
          <Loading />
        ) : error && items.length === 0 ? (
          <p className="text-[15px] text-muted text-center py-16">{error} Try again in a moment.</p>
        ) : items.length === 0 ? (
          <div className="text-center py-16 px-6">
            <span className="inline-flex mb-3"><CoachAvatar name={coachName} src={coachPhoto} size={56} /></span>
            <p className="text-[17px] font-bold text-ink">Say hi to {name}.</p>
            <p className="text-[15px] text-muted mt-1">Questions, wins, form checks, anything.</p>
          </div>
        ) : (
          <div className="space-y-5">
            {byDay(items).map((g) => (
              <section key={g.day} className="space-y-1.5">
                <p className="text-center text-[12px] font-semibold text-muted py-1">{chatDayLabel(g.day, today)}</p>
                {g.items.map((it, i) => {
                  const next = g.items[i + 1]
                  const showTime = !next || next.mine !== it.mine || isCard(it) || isCard(next)
                  return (
                    <div key={it.key} className={cx('flex flex-col', it.mine ? 'items-end' : 'items-start', isCard(it) && 'py-1')}>
                      {it.kind === 'checkin' ? (
                        <CheckinChatCard ci={it.ci} mine={it.mine} />
                      ) : it.kind === 'daily' ? (
                        <DailyChatCard d={it.d} mine={it.mine} />
                      ) : (
                        <>
                          {it.m?.attachment_path && <ChatAttachment path={it.m.attachment_path} kind={it.m.attachment_kind} />}
                          {!(it.m?.attachment_path && it.m.body === defaultCaption(it.m.attachment_kind)) && (
                            <p
                              className={cx(
                                'max-w-[80%] px-4 py-3 text-[15px] leading-[1.45] whitespace-pre-wrap break-words rounded-[22px]',
                                it.m?.attachment_path && 'mt-1',
                                it.mine ? 'bg-hero text-on-hero rounded-br-[6px]' : 'bg-surface text-ink rounded-bl-[6px]',
                              )}
                            >
                              {it.kind === 'reply' && <ReplyLabel />}
                              {it.kind === 'reply' ? it.ci.coach_reply : it.m.body}
                            </p>
                          )}
                        </>
                      )}
                      {showTime && <span className="text-[11px] text-faint mt-1 px-1">{clockTime(it.at)}{it.key === lastMineId && it.m?.read_at ? ' · Seen' : ''}</span>}
                    </div>
                  )
                })}
              </section>
            ))}
          </div>
        )}
        <div ref={endRef} style={{ scrollMarginBottom: 150 }} />
      </div>

      {/* Composer: just above the tab bar on phones; under the conversation on desktop. */}
      <div className="fixed inset-x-0 z-20 bottom-[var(--tabbar-space)] lg:sticky lg:bottom-6">
        <div className="max-w-[480px] lg:max-w-none mx-auto px-4 pb-2">
          {sendError && <p role="alert" className="text-[13px] font-semibold text-bad mb-1.5">{sendError}</p>}
          <PendingAttachment att={att} onRemove={clear} />
          <div className="flex items-end gap-1 rounded-[28px] bg-surface border border-line-strong pl-1 pr-1.5 py-1.5 shadow-[0_8px_24px_var(--shadow)]">
            <AttachButton onPick={pick} disabled={sending} />
            <textarea
              rows={1}
              maxLength={4000}
              aria-label={`Message ${name}`}
              placeholder={att.file ? 'Add a note (optional)' : `Message ${name}`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              className="flex-1 min-h-[44px] max-h-32 bg-transparent text-ink placeholder:text-faint px-3 py-2.5 text-[16px] outline-none resize-none field-sizing-content"
            />
            <button
              onClick={submit}
              disabled={(!draft.trim() && !att.file) || sending}
              aria-label="Send"
              className="w-11 h-11 rounded-full bg-accent text-on-accent flex items-center justify-center shrink-0 transition-opacity disabled:opacity-40"
            >
              <ArrowUp size={20} strokeWidth={2.6} />
            </button>
          </div>
        </div>
      </div>
    </div>

    {/* Desktop: quick help, kept apart from the coach, and when the next check-in is due. */}
    <aside className="max-lg:hidden lg:col-span-4 lg:sticky lg:top-10 lg:mt-10 flex flex-col gap-5">
      {onAsk && (
        <Card className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[16px] font-bold text-ink">Ask anytime</p>
            <p className="text-[12px] text-muted">Answers in seconds</p>
          </div>
          {[
            { mode: 'workout', icon: Dumbbell, title: 'Build a workout', body: 'Tell it the time, the gear and the focus.' },
            { mode: 'nutrition', icon: Utensils, title: 'Meal ideas', body: 'What fits what you have left today.' },
          ].map((h) => (
            <button key={h.mode} type="button" onClick={() => onAsk(h.mode)} className="w-full flex items-start gap-3 rounded-[18px] bg-surface-2 p-3.5 text-left hover:brightness-95 transition">
              <span className="w-9 h-9 rounded-full bg-tan text-on-tan flex items-center justify-center shrink-0"><h.icon size={17} /></span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-ink">{h.title}</span>
                <span className="block text-[13px] text-muted">{h.body}</span>
              </span>
            </button>
          ))}
          <p className="flex items-start gap-2 text-[12px] text-muted"><Sparkles size={14} className="shrink-0 mt-0.5" />Big calls still go to {name}. The helper never changes your plan.</p>
        </Card>
      )}
      <Card className="!bg-tan space-y-1.5">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-on-tan"><ClipboardCheck size={15} /> Weekly check-in</p>
        <p className="font-display text-[26px] leading-tight text-on-tan">{status.due ? 'Due today' : `Next: ${formatShortDate(status.nextDate)}`}</p>
        <p className="text-[13px] text-on-tan opacity-75">{status.due ? 'It is waiting on your Today screen. About a minute.' : `About a minute. ${name.charAt(0).toUpperCase() + name.slice(1)} replies here.`}</p>
        {status.due && onCheckin && (
          <button type="button" onClick={onCheckin} className="mt-2 h-10 px-4 rounded-full bg-hero text-on-hero text-[14px] font-bold hover:opacity-90">Go to Today</button>
        )}
      </Card>
    </aside>
    </div>
  )
}

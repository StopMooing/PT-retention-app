// The home page's opening moment: the coach's "Needs you" list, playing out a real week.
// Sophie misses a session, then another; UNFNSHD puts her on the list with the reason;
// the ready-made message writes itself and sends; she trains again and drops off the list.
// Built from the app's own pieces and wording (Avatar, Chip, nudgeReason, NUDGES), so it
// is what a coach really sees. Pauses off screen and on hover; still for reduced motion.
import { useEffect, useRef, useState } from 'react'
import { MessageCircleHeart, MessageSquare, Check } from 'lucide-react'
import { Avatar, Chip } from '../ui'
import { NUDGES, personalise } from '../coach/lib'

const cx = (...c) => c.filter(Boolean).join(' ')
const MESSAGE = personalise(NUDGES.missed[0].body, 'Sophie Brown')

// How long each part of the story stays on screen (ms).
const SCENES = [
  { ms: 2600, caption: 'Tuesday. Sophie misses a session.' },
  { ms: 3400, caption: 'Thursday. She misses another, and lands on your list with the reason.' },
  { ms: 6400, caption: "The message is already written. Change a word, or send it as it is." },
  { ms: 2800, caption: "Sent. You'll see when she replies." },
  { ms: 3000, caption: "Saturday. She's back training, and off your list." },
]
const STILL = 1 // the scene shown to people who ask their phone for less motion

const calm = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Row({ name, sub, chip, action, gone, fresh }) {
  // Leaving the list: the row fades and folds away so the others move up.
  return (
    <div className={cx('grid transition-[grid-template-rows,opacity] duration-500 ease-out', gone ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]')}>
    <div className="overflow-hidden min-h-0">
    <div className={cx(
      'flex items-center gap-3 py-3 border-b border-line',
      fresh && 'animate-[site-row-in_500ms_ease-out]',
    )}>
      <Avatar name={name} size={38} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 min-w-0">
          <p className="m-0 min-w-0 text-[15px] font-bold truncate">{name}</p>
          {chip}
        </div>
        <p className="m-0 mt-0.5 text-[13px] leading-snug text-muted truncate">{sub}</p>
      </div>
      {action}
    </div>
    </div>
    </div>
  )
}

const pill = 'shrink-0 h-8 px-3 rounded-full text-[13px] font-bold inline-flex items-center gap-1.5'

export default function LiveNeeds() {
  const still = calm()
  const [scene, setScene] = useState(still ? STILL : 0)
  const [typed, setTyped] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const [paused, setPaused] = useState(false)
  const [onScreen, setOnScreen] = useState(true)
  const box = useRef(null)

  useEffect(() => {
    if (still || !box.current || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.3 })
    io.observe(box.current)
    return () => io.disconnect()
  }, [still])

  const running = !still && !paused && onScreen

  // Move to the next scene when this one's time is up.
  useEffect(() => {
    if (!running) return
    const t = setTimeout(() => {
      setScene((s) => (s + 1) % SCENES.length)
      setTyped(0)
      setLeaving(false)
    }, SCENES[scene].ms)
    return () => clearTimeout(t)
  }, [scene, running])

  // The message types itself in scene 2.
  useEffect(() => {
    if (!running || scene !== 2 || typed >= MESSAGE.length) return
    const t = setTimeout(() => setTyped((n) => Math.min(MESSAGE.length, n + 2)), typed === 0 ? 500 : 22)
    return () => clearTimeout(t)
  }, [scene, typed, running])

  // Saturday: she shows as trained for a moment, then leaves the list.
  useEffect(() => {
    if (!running || scene !== 4) return
    const t = setTimeout(() => setLeaving(true), 1300)
    return () => clearTimeout(t)
  }, [scene, running])

  const sophieShown = scene >= 1
  const reached = scene >= 3
  const back = scene === 4
  const count = sophieShown && !leaving ? 4 : 3
  const done = typed >= MESSAGE.length

  return (
    <div
      ref={box}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <p className="sr-only">
        An example from the coach side: when a client misses two planned sessions, UNFNSHD adds her to the Needs you list with the reason and a ready-made message to send.
      </p>
      <div aria-hidden="true" className="relative overflow-hidden rounded-[22px] bg-surface text-ink shadow-[0_30px_70px_-30px_rgba(0,0,0,0.55)] h-[348px]">
        <div className="px-4 sm:px-5 pt-4 sm:pt-5">
          <div className="flex items-center justify-between gap-3 h-7">
            <p className="m-0 font-display text-[22px] leading-none whitespace-nowrap">{count} clients need you</p>
            {scene === 3
              ? <span className="rounded-full bg-hero text-on-hero px-3 h-7 inline-flex items-center gap-1.5 text-[12px] font-bold animate-[site-row-in_300ms_ease-out]"><Check size={13} /> Sent<span className="hidden sm:inline"> to Sophie</span></span>
              : <span className="text-[12px] font-semibold text-faint">This week</span>}
          </div>
          <div className="mt-2">
            {sophieShown && (
              <Row
                key="sophie"
                fresh={scene === 1}
                gone={leaving}
                name="Sophie Brown"
                chip={back ? <Chip tone="neutral" className="shrink-0">Trained today</Chip> : <Chip tone="warn" className="shrink-0">Drifting</Chip>}
                sub={back ? 'Logged Lower A' : reached ? 'You reached out just now, waiting to hear back' : 'Last 2 planned sessions not logged'}
                action={reached
                  ? <span className={cx(pill, 'border border-line text-muted')}><MessageCircleHeart size={14} /><span className="hidden sm:inline">Follow up</span></span>
                  : <span className={cx(pill, 'bg-accent text-on-accent', scene === 1 && 'animate-[site-pulse_1.6s_ease-in-out_infinite]')}><MessageCircleHeart size={14} /><span className="hidden sm:inline">Reach out</span></span>}
              />
            )}
            <Row
              name="Daniel Wright"
              sub={'Checked in yesterday: "Good week overall."'}
              action={<span className={cx(pill, 'border border-line')}><MessageSquare size={14} /><span className="hidden sm:inline">Reply</span></span>}
            />
            <Row
              name="Jane Carter"
              sub={'Checked in: "Feeling strong, weight is moving."'}
              action={<span className={cx(pill, 'border border-line')}><MessageSquare size={14} /><span className="hidden sm:inline">Reply</span></span>}
            />
            <Row
              name="Mia Thompson"
              sub={'Checked in: "Sleep was better this week."'}
              action={<span className={cx(pill, 'border border-line')}><MessageSquare size={14} /><span className="hidden sm:inline">Reply</span></span>}
            />
          </div>
        </div>

        {/* Reach out sheet */}
        <div className={cx('absolute inset-0 bg-[rgba(20,19,17,0.28)] transition-opacity duration-300', scene === 2 ? 'opacity-100' : 'opacity-0')} />
        <div className={cx(
          'absolute inset-x-0 bottom-0 rounded-t-[22px] bg-surface px-4 sm:px-5 pt-4 pb-4 shadow-[0_-12px_40px_-16px_rgba(0,0,0,0.5)] transition-transform duration-500 ease-out',
          scene === 2 ? 'translate-y-0' : 'translate-y-full',
        )}>
          <p className="m-0 text-[15px] font-bold">Reach out to Sophie</p>
          <p className="m-0 mt-0.5 text-[12px] text-muted">Move the days</p>
          <div className="mt-3 rounded-[14px] bg-surface-2 px-3.5 py-3 min-h-[96px] text-[14px] leading-relaxed">
            {MESSAGE.slice(0, scene === 2 ? typed : 0)}
            {scene === 2 && !done && <span className="inline-block w-[2px] h-[1em] align-[-2px] ml-0.5 bg-ink animate-pulse" />}
          </div>
          <div className="mt-3 flex gap-2">
            <span className={cx(pill, 'h-9 flex-1 justify-center bg-accent text-on-accent transition-transform', done && 'scale-[1.03]')}>Send in the app</span>
            <span className={cx(pill, 'h-9 border border-line')}>Text</span>
          </div>
        </div>

      </div>

      <p className="m-0 mt-5 min-h-[2.6em] text-[15px] font-semibold leading-snug">
        {still ? 'Who needs you, and why, before you would notice yourself.' : SCENES[scene].caption}
      </p>
    </div>
  )
}

// The home page's opening moment: the coach's "Needs you" list, playing out a real week.
// Sophie misses a session, then another; UNFNSHD puts her on the list with the reason;
// the ready-made message writes itself and sends; she trains again and drops off the list.
// Built from the app's own pieces and wording (Avatar, Chip, nudgeReason, NUDGES), so it
// is what a coach really sees. Pauses off screen and on hover; still for reduced motion.
// Movement is Motion (motion.dev): springs, rows that make room, and text that swaps in place.
import { useEffect, useRef, useState } from 'react'
import { m, AnimatePresence } from 'motion/react'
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

// Springs used throughout: quick and settled, no wobble.
const SPRING = { type: 'spring', stiffness: 380, damping: 34 }
const SOFT = { type: 'spring', stiffness: 220, damping: 30 }

// Text that swaps in place: the old line slides up and out, the new one in from below.
function Swap({ k, children, className }) {
  return (
    <span className={cx('relative inline-grid overflow-hidden align-bottom', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span
          key={k}
          className="block"
          initial={{ y: '70%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '-70%', opacity: 0 }}
          transition={SPRING}
        >
          {children}
        </m.span>
      </AnimatePresence>
    </span>
  )
}

function Row({ name, sub, subKey, chip, chipKey, action }) {
  return (
    <div className="flex items-center gap-3 py-3 border-b border-line">
      <Avatar name={name} size={38} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 min-w-0">
          <p className="m-0 min-w-0 text-[15px] font-bold truncate">{name}</p>
          {chip && (
            <AnimatePresence mode="wait" initial={false}>
              <m.span key={chipKey} className="shrink-0" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={SPRING}>
                {chip}
              </m.span>
            </AnimatePresence>
          )}
        </div>
        <p className="m-0 mt-0.5 text-[13px] leading-snug text-muted min-w-0 grid">
          {subKey ? <Swap k={subKey} className="min-w-0 [&>span]:truncate">{sub}</Swap> : <span className="truncate">{sub}</span>}
        </p>
      </div>
      {action}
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

  const reply = <span className={cx(pill, 'border border-line')}><MessageSquare size={14} /><span className="hidden sm:inline">Reply</span></span>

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
            <p className="m-0 font-display text-[22px] leading-none whitespace-nowrap">
              <Swap k={count}>{count}</Swap> clients need you
            </p>
            <AnimatePresence mode="wait" initial={false}>
              {scene === 3
                ? <m.span key="sent" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} transition={SPRING} className="rounded-full bg-hero text-on-hero px-3 h-7 inline-flex items-center gap-1.5 text-[12px] font-bold"><Check size={13} /> Sent<span className="hidden sm:inline"> to Sophie</span></m.span>
                : <m.span key="week" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[12px] font-semibold text-faint">This week</m.span>}
            </AnimatePresence>
          </div>
          <div className="mt-2">
            {/* Sophie's row opens up and pushes the list down, and folds away when she's back */}
            <AnimatePresence initial={false}>
              {sophieShown && !leaving && (
                <m.div
                  key="sophie"
                  className="overflow-hidden"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0, x: -28 }}
                  transition={SOFT}
                >
                  <Row
                    name="Sophie Brown"
                    chipKey={back ? 'trained' : 'drifting'}
                    chip={back ? <Chip tone="neutral">Trained today</Chip> : <Chip tone="warn">Drifting</Chip>}
                    subKey={back ? 'logged' : reached ? 'reached' : 'missed'}
                    sub={back ? 'Logged Lower A' : reached ? 'You reached out just now, waiting to hear back' : 'Last 2 planned sessions not logged'}
                    action={reached
                      ? <span className={cx(pill, 'border border-line text-muted')}><MessageCircleHeart size={14} /><span className="hidden sm:inline">Follow up</span></span>
                      : (
                        <m.span
                          className={cx(pill, 'bg-accent text-on-accent')}
                          animate={scene === 1 ? { scale: [1, 1.07, 1] } : { scale: 1 }}
                          transition={scene === 1 ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut', delay: 0.6 } : SPRING}
                        >
                          <MessageCircleHeart size={14} /><span className="hidden sm:inline">Reach out</span>
                        </m.span>
                      )}
                  />
                </m.div>
              )}
            </AnimatePresence>
            <Row name="Daniel Wright" sub={'Checked in yesterday: "Good week overall."'} action={reply} />
            <Row name="Jane Carter" sub={'Checked in: "Feeling strong, weight is moving."'} action={reply} />
            <Row name="Mia Thompson" sub={'Checked in: "Sleep was better this week."'} action={reply} />
          </div>
        </div>

        {/* Reach out sheet: slides up on a spring, the message types, Send gets pressed */}
        <m.div
          className="absolute inset-0 bg-[rgba(20,19,17,0.28)] pointer-events-none"
          initial={false}
          animate={{ opacity: scene === 2 ? 1 : 0 }}
          transition={{ duration: 0.3 }}
        />
        <m.div
          className="absolute inset-x-0 bottom-0 rounded-t-[22px] bg-surface px-4 sm:px-5 pt-4 pb-4 shadow-[0_-12px_40px_-16px_rgba(0,0,0,0.5)]"
          initial={false}
          animate={{ y: scene === 2 ? 0 : '105%' }}
          transition={SOFT}
        >
          <p className="m-0 text-[15px] font-bold">Reach out to Sophie</p>
          <p className="m-0 mt-0.5 text-[12px] text-muted">Move the days</p>
          <div className="mt-3 rounded-[14px] bg-surface-2 px-3.5 py-3 min-h-[96px] text-[14px] leading-relaxed">
            {MESSAGE.slice(0, scene === 2 ? typed : 0)}
            {scene === 2 && !done && <span className="inline-block w-[2px] h-[1em] align-[-2px] ml-0.5 bg-ink animate-pulse" />}
          </div>
          <div className="mt-3 flex gap-2">
            <m.span
              className={cx(pill, 'h-9 flex-1 justify-center bg-accent text-on-accent')}
              animate={scene === 2 && done ? { scale: [1, 0.94, 1.03, 1] } : { scale: 1 }}
              transition={{ duration: 0.5, delay: 0.5 }}
            >
              Send in the app
            </m.span>
            <span className={cx(pill, 'h-9 border border-line')}>Text</span>
          </div>
        </m.div>
      </div>

      <p className="m-0 mt-5 min-h-[2.6em] text-[15px] font-semibold leading-snug">
        {still ? 'Who needs you, and why, before you would notice yourself.' : (
          <AnimatePresence mode="wait" initial={false}>
            <m.span key={scene} className="block" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
              {SCENES[scene].caption}
            </m.span>
          </AnimatePresence>
        )}
      </p>
    </div>
  )
}

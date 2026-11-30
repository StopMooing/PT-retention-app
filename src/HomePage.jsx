// unfnshd.app for anyone signed out. Built around one idea: show a coach's real week on the
// real app, so a trainer gets it without reading feature lists. Screens are the app running
// on made-up sample data (tools/screenshots), in light and dark to match the visitor's phone,
// with close-ups on small screens. No invented customers, numbers or quotes.
import { Fragment, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, ChevronLeft, ChevronRight, Check, Flame, Trophy, Dumbbell, Utensils, Users, MessageCircleHeart, Send, Activity } from 'lucide-react'
import { Mark, Ring, Avatar } from './ui'
import { NUDGES } from './coach/lib'
import LiveNeeds from './site/LiveNeeds'
import { m, LazyMotion, AnimatePresence, MotionConfig, useInView, useScroll, useTransform, useMotionValue, useSpring, useAnimationFrame } from 'motion/react'

const cx = (...c) => c.filter(Boolean).join(' ')
// The app's own ready-made messages (src/coach/lib.js), so the site shows the real wording.
const NUDGE_TEXT = { missed: NUDGES.missed[0].body, quiet: NUDGES.quiet[1].body, away: NUDGES.away[0].body, shout: NUDGES.general[1].body }

// Motion (motion.dev). One spring feel for the whole page: quick, settled, no wobble.
// MotionConfig reducedMotion="user" turns movement into plain fades for people who ask for less.
const SPRING = { type: 'spring', stiffness: 260, damping: 32 }
// Page load: the hero arrives in order, top to bottom.
const rise = (i) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { ...SPRING, delay: 0.08 * i },
})
const loadMotion = () => import('./site/motionFeatures').then((r) => r.default)

// Sections slide in as they arrive: from the left, the right, or from below. Once only.
const FROM = { left: { x: -48 }, right: { x: 48 }, up: { y: 40 } }
function Reveal({ from = 'up', delay = 0, className, children }) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, ...FROM[from] }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ type: 'spring', stiffness: 90, damping: 20, delay }}
    >
      {children}
    </m.div>
  )
}

// The end of the headline types itself: "Keep every client you coach / showing up / checking in
// / training". Holds each one, deletes it, types the next. Still for reduced motion.
const ROTATE = ['you coach.', 'showing up.', 'checking in.', 'training.']
function Typed() {
  const [i, setI] = useState(0)
  const [n, setN] = useState(ROTATE[0].length)
  const [phase, setPhase] = useState('hold')
  const word = ROTATE[i]
  useEffect(() => {
    if (calmNow()) return
    let t
    if (phase === 'hold') t = setTimeout(() => setPhase('delete'), 2600)
    else if (phase === 'delete') {
      t = n > 0
        ? setTimeout(() => setN(n - 1), 38)
        : setTimeout(() => { setI((i + 1) % ROTATE.length); setPhase('type') }, 220)
    } else {
      t = n < word.length ? setTimeout(() => setN(n + 1), 80) : setTimeout(() => setPhase('hold'), 0)
    }
    return () => clearTimeout(t)
  }, [phase, n, i, word])
  return (
    <span className="block whitespace-nowrap overflow-hidden pb-[0.08em] -mb-[0.08em]">
      <m.span
        className="inline-block"
        initial={{ y: '125%' }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 26, delay: 0.31 }}
      >
        {word.slice(0, n)}
        {!calmNow() && (
          <m.span
            className="inline-block w-[0.07em] h-[0.78em] ml-[0.06em] align-[-0.04em] bg-ink"
            animate={{ opacity: phase === 'hold' ? [1, 1, 0, 0] : 1 }}
            transition={phase === 'hold' ? { duration: 1, repeat: Infinity, times: [0, 0.5, 0.5, 1] } : { duration: 0 }}
          />
        )}
      </m.span>
    </span>
  )
}

// A paragraph that lights up word by word as it scrolls through the screen.
function LitWord({ progress, range, children }) {
  const opacity = useTransform(progress, range, [0.18, 1])
  return <m.span style={{ opacity }}>{children}</m.span>
}
function Lit({ text, className }) {
  const box = useRef(null)
  const { scrollYProgress } = useScroll({ target: box, offset: ['start 0.9', 'end 0.55'] })
  const words = text.split(' ')
  if (calmNow()) return <p className={className}>{text}</p>
  return (
    <p ref={box} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <Fragment key={i}>
            <LitWord progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]}>{w}</LitWord>
            {i < words.length - 1 && ' '}
          </Fragment>
        ))}
      </span>
    </p>
  )
}

// Behind the live list: the logo drawn big around it. The open ring sweeps round, then the
// champagne dot drops into the gap. On a computer both drift gently with the mouse.
function HeroShapes({ mx, my }) {
  const soft = { stiffness: 50, damping: 18 }
  const ringX = useSpring(useTransform(mx, (v) => v * -22), soft)
  const ringY = useSpring(useTransform(my, (v) => v * -16), soft)
  const dotX = useSpring(useTransform(mx, (v) => v * 10), soft)
  const dotY = useSpring(useTransform(my, (v) => v * 8), soft)
  return (
    <m.svg
      aria-hidden="true"
      viewBox="0 0 240 240"
      className="pointer-events-none absolute -z-10 -left-[43%] -top-[45%] w-[186%] h-auto"
      style={{ x: ringX, y: ringY }}
    >
      <g transform="rotate(-30 120 120)">
        <m.circle
          cx="120" cy="120" r="80" fill="none" stroke="var(--tan)" strokeWidth="2.2" strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: ARC }}
          transition={{ duration: 1.8, ease: [0.65, 0, 0.35, 1], delay: 0.6 }}
        />
      </g>
      {/* the logo's dot, sitting in the ring's gap */}
      <m.circle
        cx="160" cy="50.7" r="7" fill="var(--dot)"
        style={{ x: dotX, y: dotY, transformOrigin: '160px 50.7px' }}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 14, delay: 2.2 }}
      />
    </m.svg>
  )
}

// Two rows of the app's own words drifting past in opposite directions: what clients see on
// top, what the coach sees underneath. Real wording from the screens above, not reviews.
const BAND = [
  [
    [Check, 'Done. Not finished.'],
    [Flame, '5 weeks in a row'],
    [Trophy, 'New best: Barbell Back Squat, 108 kg'],
    [Activity, '1 of 3 this week'],
    [Dumbbell, 'Lower A is ready when you are'],
    [Utensils, '440 kcal to go'],
  ],
  [
    [Users, '4 clients need you'],
    [MessageCircleHeart, 'Last 2 planned sessions not logged'],
    [Send, 'Sent to Sophie'],
    [Check, 'Engaged 67%'],
    [MessageCircleHeart, 'You reached out just now, waiting to hear back'],
    [Users, 'Awaiting reply 4'],
  ],
]
function Band() {
  return (
    <section aria-label="Things the app says" className="bg-hero text-on-hero py-10 sm:py-14 overflow-hidden group">
      {BAND.map((row, r) => (
        <div key={r} className={cx('flex w-max gap-3 pr-3 animate-[site-marquee_70s_linear_infinite] group-hover:[animation-play-state:paused]', r === 1 && 'mt-3 [animation-direction:reverse]')} aria-hidden={r === 1 || undefined}>
          {[...row, ...row].map(([Icon, text], i) => (
            <span
              key={i}
              aria-hidden={i >= row.length || undefined}
              className={cx('shrink-0 h-12 sm:h-14 px-5 rounded-full inline-flex items-center gap-2.5 text-[15px] sm:text-[17px] font-bold whitespace-nowrap', r === 0 ? 'bg-tan text-on-tan' : 'border border-hero-track text-on-hero')}
            >
              <Icon size={18} />
              {text}
            </span>
          ))}
        </div>
      ))}
    </section>
  )
}

// The main button leans a little towards the mouse, and springs back when it leaves.
function Magnetic({ className, onClick, children }) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const sx = useSpring(x, { stiffness: 250, damping: 18 })
  const sy = useSpring(y, { stiffness: 250, damping: 18 })
  const move = (e) => {
    if (e.pointerType !== 'mouse' || calmNow()) return
    const r = e.currentTarget.getBoundingClientRect()
    x.set((e.clientX - (r.left + r.width / 2)) * 0.22)
    y.set((e.clientY - (r.top + r.height / 2)) * 0.3)
  }
  const leave = () => { x.set(0); y.set(0) }
  return (
    <m.button type="button" onClick={onClick} onPointerMove={move} onPointerLeave={leave} whileTap={{ scale: 0.97 }} style={{ x: sx, y: sy }} className={className}>
      {children}
    </m.button>
  )
}

// Words that rise into place one after another, each from behind its own line.
// Used for the three big lines: the hero, the week and the close. `show` waits for a cue.
function Words({ text, show = true, delay = 0 }) {
  const words = text.split(' ')
  return words.map((w, i) => (
    <Fragment key={i}>
      <span className="inline-block overflow-hidden align-bottom pb-[0.08em] -mb-[0.08em]">
        <m.span
          className="inline-block"
          initial={{ y: '125%' }}
          animate={show ? { y: 0 } : undefined}
          transition={{ type: 'spring', stiffness: 200, damping: 26, delay: delay + 0.07 * i }}
        >
          {w}
        </m.span>
      </span>
      {i < words.length - 1 && ' '}
    </Fragment>
  ))
}

// The logo drawing itself: the open ring sweeps round, then the champagne dot drops into the gap.
const ARC = 400 / 502.65 // the logo's ring is 400 of a 502.65 circumference, leaving the gap
function DrawMark({ size, show }) {
  return (
    <svg width={size} height={size} viewBox="0 0 240 240" aria-hidden="true">
      <g transform="rotate(-30 120 120)">
        <m.circle
          cx="120" cy="120" r="80" fill="none" stroke="currentColor" strokeWidth="26" strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={show ? { pathLength: ARC, opacity: 1 } : undefined}
          transition={{ pathLength: { duration: 1.1, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.1 } }}
        />
      </g>
      <m.circle
        cx="160" cy="50.7" r="15" fill="var(--dot)"
        style={{ transformOrigin: '160px 50.7px' }}
        initial={{ scale: 0 }}
        animate={show ? { scale: 1 } : undefined}
        transition={{ type: 'spring', stiffness: 420, damping: 13, delay: 1.0 }}
      />
    </svg>
  )
}

// Questions open and close smoothly, one at a time.
function Faq() {
  const [open, setOpen] = useState(0)
  return (
    <div className="border-t border-line">
      {FAQ.map((f, i) => {
        const on = open === i
        return (
          <div key={f.q} className="border-b border-line">
            <h3>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(on ? -1 : i)}
                className="w-full text-left flex items-center justify-between gap-4 py-5 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <span className="text-[18px] font-bold leading-snug">{f.q}</span>
                <m.span className="shrink-0 text-muted" animate={{ rotate: on ? 45 : 0 }} transition={SPRING}><Plus size={22} /></m.span>
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {on && (
                <m.div
                  id={`faq-${i}`}
                  className="overflow-hidden"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={SPRING}
                >
                  <p className="pb-6 -mt-1 text-[16px] leading-relaxed text-muted max-w-[40em]">{f.a}</p>
                </m.div>
              )}
            </AnimatePresence>
          </div>
        )
      })}
    </div>
  )
}

// The closing call: the logo draws itself and the line rises in when it comes into view.
function Close({ join, demo, primary, secondary }) {
  const box = useRef(null)
  const seen = useInView(box, { once: true, amount: 0.5 })
  return (
    <section ref={box} className={cx(WRAP, 'py-20 sm:py-32')}>
      <DrawMark size={72} show={seen} />
      <h2 className="mt-6 font-display text-[clamp(44px,9vw,96px)] leading-[0.92] max-w-[11em]">
        <Words text="Your clients are worth keeping." show={seen} delay={0.5} />
      </h2>
      <div className="mt-9 flex flex-col sm:flex-row gap-3">
        <Magnetic onClick={join} className={primary}>Join as a founding coach</Magnetic>
        <button onClick={demo} className={secondary}>Try the demo</button>
      </div>
      <p className="mt-4 text-[14px] text-muted">Free for the first {FOUNDING.places} coaches while we're in beta. No card needed.</p>
    </section>
  )
}

// "A week with UNFNSHD." rises in as the dark section arrives.
function WeekTitle() {
  const box = useRef(null)
  const seen = useInView(box, { once: true, amount: 0.8 })
  return (
    <h2 ref={box} className="font-display text-[clamp(40px,7vw,76px)] leading-[0.95]">
      <Words text="A week with UNFNSHD." show={seen} />
    </h2>
  )
}

// Engaged / Drifting / At risk: the rings fill one after another as the list comes into view.
function States() {
  const list = useRef(null)
  const seen = useInView(list, { once: true, amount: 0.6 })
  return (
    <ul ref={list} className="mt-8 space-y-6">
      {STATES.map((s, i) => (
        <m.li
          key={s.name}
          className="flex items-start gap-4"
          initial={{ opacity: 0, x: -14 }}
          animate={seen ? { opacity: 1, x: 0 } : undefined}
          transition={{ ...SPRING, delay: 0.15 * i }}
        >
          <Ring value={seen ? s.value : 0.001} size={44} stroke={5} />
          <div className="pt-1">
            <h3 className="text-[18px] font-bold">{s.name}</h3>
            <p className="mt-0.5 text-[16px] leading-relaxed text-muted">{s.body}</p>
          </div>
        </m.li>
      ))}
    </ul>
  )
}
const WRAP = 'w-full max-w-[1200px] mx-auto px-4 sm:px-6'

// Founding coaches: the full top plan, free for the beta, for the first few coaches.
const FOUNDING = { clients: 50, places: 20 }
// Luke's photo for the letter, e.g. '/site/luke.webp'. Left empty, the letter shows without one.
const FOUNDER_PHOTO = ''

const darkNow = () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
const wideNow = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
const calmNow = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// One app screen in the visitor's light or dark mode. `close` is a close-up used on phones
// and tablets instead of a full computer screen. Only the image on show loads.
function Screen({ name, close, alt, eager, className }) {
  const dark = darkNow()
  const wide = wideNow()
  const img = (file, theme, cls, onShow) => (
    <img
      key={`${file}-${theme}`}
      src={`/site/${file}-${theme}.webp`}
      alt={alt}
      loading={eager && onShow ? 'eager' : 'lazy'}
      decoding="async"
      className={cx('block', cls, className)}
    />
  )
  if (!close) return <>{[img(name, 'light', 'dark:hidden', !dark), img(name, 'dark', 'hidden dark:block', dark)]}</>
  return (
    <>
      {[
        img(name, 'light', 'hidden lg:block lg:dark:hidden', wide && !dark),
        img(name, 'dark', 'hidden lg:dark:block', wide && dark),
        img(close, 'light', 'lg:hidden dark:hidden', !wide && !dark),
        img(close, 'dark', 'hidden dark:block lg:dark:hidden', !wide && dark),
      ]}
    </>
  )
}

const WEEK = [
  {
    day: 'Mon', time: '6am',
    title: "See how everyone's going.",
    body: 'Before your first session you can see every client at a glance: engaged, drifting or at risk, and who has trained this week. Worked out for you, every day.',
    shot: 'dash', close: 'health',
    alt: 'Your clients at a glance: six clients, four engaged, one drifting, one at risk, and who has trained this week',
  },
  {
    day: 'Mon', time: '7am',
    title: 'Reply to check-ins over coffee.',
    body: "Their answers sit next to how they've felt all week: energy, sleep and soreness. Write a few lines and it lands in their app.",
    shot: 'profile', close: 'checkin',
    alt: "A client's check-in with their answers, how they've been feeling this week, and a reply box",
  },
  {
    day: 'Mon', time: '12:30pm',
    title: "A client's gone quiet? The message is written.",
    body: 'Ready-made messages for missed sessions, quiet weeks, time away and a well done. Pick one, change a word or two, then send it in the app or as a text.',
    kind: 'messages',
    alt: 'Four ready-made messages: missed sessions, a quiet week, time away and a shout-out',
  },
  {
    day: 'Tue', time: '5:45pm',
    title: 'Jane does her session, set by set.',
    body: "She sees your plan with every target, ticks each set as she goes, and can swap an exercise if the rack is taken. When she's done, you see it.",
    kind: 'session',
    alt: "Jane's session in the app: the plan for today, logging sets against your targets, and the finished screen",
  },
  {
    day: 'Sun', time: '7:30pm',
    title: 'Build next week in minutes.',
    body: 'Every set is its own row: reps, kg, RPE and rest. Add a week and it adds 2.5 kg or a rep for you. You see what your client will see as you build.',
    shot: 'builder', close: 'buildercard',
    alt: "The program builder with set rows on the left and the client's view on the right",
  },
]

const STATES = [
  { name: 'Engaged', value: 0.9, body: 'Training and checking in as planned.' },
  { name: 'Drifting', value: 0.5, body: 'Two planned sessions missed in a row, or a week without a session or a check-in.' },
  { name: 'At risk', value: 0.18, body: 'Two weeks without a session or a check-in.' },
]

const INCLUDED = [
  { tab: 'Keeping clients', items: [
    ['Needs you', 'Who to talk to today, and why.'],
    ['Reach out', 'Ready-made messages to change and send.'],
    ['Client health', 'Engaged, drifting or at risk, for every client.'],
    ['Weekly check-ins', 'Your questions, their answers, your reply.'],
    ['Messages', 'Chat in the app, plus a quick daily check-in.'],
  ] },
  { tab: 'Training', items: [
    ['Program builder', 'Set by set, with weeks, warm-ups, drop sets and supersets.'],
    ['Exercise library', 'Over 300 exercises with cues, and your own videos.'],
    ['Ready-made programs', 'Assign one in a tap, or copy it and make it yours.'],
    ['Swaps', 'Rack taken? Clients swap an exercise for that session, and you see it.'],
  ] },
  { tab: 'Food', items: [
    ['Food log', 'Australian food data and a barcode scanner.'],
    ['Meal plans', '54 ready-made plans with recipes.'],
    ['Targets', 'Calories, protein, carbs and fats, set by you.'],
  ] },
  { tab: 'Progress', items: [
    ['Habits', 'Daily habits your clients tick off.'],
    ['Body', 'Weigh-ins, measurements and progress photos.'],
    ['PBs', 'Personal bests, picked up from their sessions.'],
  ] },
]

// What's included, a group at a time.
function Included() {
  const [at, setAt] = useState(0)
  // The dark pill slides from the old tab to the new one. Until the first tap (and after a
  // resize) the chosen tab simply has the pill as its own background.
  const tabs = useRef([])
  const [slide, setSlide] = useState(null)
  useEffect(() => {
    const reset = () => setSlide(null)
    window.addEventListener('resize', reset)
    return () => window.removeEventListener('resize', reset)
  }, [])
  const pick = (i, el) => {
    const from = tabs.current[at]
    if (from && el) setSlide({ from: { x: from.offsetLeft, width: from.offsetWidth }, to: { x: el.offsetLeft, width: el.offsetWidth } })
    setAt(i)
  }
  return (
    <div className="min-w-0">
      <div role="tablist" aria-label="What's included" className="relative -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto pb-1">
        {slide && (
          <m.span
            key={at}
            aria-hidden="true"
            className="absolute left-0 top-0 z-[1] h-11 rounded-full bg-accent"
            initial={slide.from}
            animate={slide.to}
            transition={SPRING}
          />
        )}
        {INCLUDED.map((g, i) => (
          <button
            key={g.tab}
            ref={(el) => { tabs.current[i] = el }}
            role="tab"
            aria-selected={i === at}
            onClick={(e) => pick(i, e.currentTarget)}
            className={cx('relative shrink-0 h-11 px-5 rounded-full text-[15px] font-bold transition-colors', i === at ? cx('z-[2] text-on-accent', !slide && 'bg-accent') : 'bg-bg text-ink hover:bg-surface-2')}
          >
            {g.tab}
          </button>
        ))}
      </div>
      {/* Every tab's list sits in the same spot, so the box is always as tall as the longest
          one and the page below never moves when the tab changes. */}
      <div className="grid mt-6">
        {INCLUDED.map((g, gi) => {
          const on = gi === at
          return (
            <div key={g.tab} role="tabpanel" aria-label={g.tab} aria-hidden={!on || undefined} className={cx('[grid-area:1/1]', !on && 'invisible')}>
              <dl key={on ? `on-${at}` : 'off'} className="border-t border-line">
                {g.items.map(([name, body], i) => (
                  <m.div
                    key={name}
                    className="border-b border-line py-4 sm:grid sm:grid-cols-[220px_1fr] sm:gap-6"
                    initial={on ? { opacity: 0, y: 10 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SPRING, delay: 0.04 * i }}
                  >
                    <dt className="text-[17px] font-bold">{name}</dt>
                    <dd className="mt-0.5 sm:mt-0 text-[16px] leading-relaxed text-muted">{body}</dd>
                  </m.div>
                ))}
              </dl>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const PLANS = [
  { clients: 8, price: 50 },
  { clients: 16, price: 75 },
  { clients: 50, price: 100 },
]

const FAQ = [
  { q: 'Do my clients pay anything?', a: 'No. Your plan covers your clients. They join through the invite link you send them.' },
  { q: 'Does it work on iPhone and Android?', a: "Yes. UNFNSHD runs in the phone's browser and adds to the home screen like an app, so there's no app store to go through. On iPhone, notifications need it added to the home screen first." },
  { q: 'I already use another coaching app. Is moving across hard?', a: "There's no big moving day. Add a client and send their invite link, and they're set up in about a minute on the phone they already have. Build your programs set by set, or start from a ready-made one and change it. Start with a few clients and bring the rest across when you're ready." },
  { q: 'What does founding coach mean?', a: `The first ${FOUNDING.places} coaches use the full plan, for up to ${FOUNDING.clients} clients, free while we're in beta, and get a say in what gets built next. Before the beta ends you'll hear from us, and nothing is charged unless you choose a plan.` },
  { q: 'Can I try it before signing up?', a: 'Yes. The demo runs the real app on made-up clients, both the coach side and the client app. Nothing you do there is saved.' },
  { q: 'Can I use my own programs?', a: 'Yes. Build them set by set in the program builder, or start from a ready-made program and change it to suit.' },
  { q: "Who can see my clients' information?", a: "Only you and each client. Coaches see their own clients and nobody else's, clients see only their own information, and progress photos stay private to the client and their coach." },
]

// The client app, tab by tab in the app's own order, on a row that drifts along by itself and
// loops forever. It stops while the mouse is over it, can be dragged or swiped, and the arrows
// on either side move it one screen. Still for reduced motion (arrows and swipe still work).
const CLIENT = [
  ['home', "This week, and what's on today", "Home: this week ring, today's session, calories and water"],
  ['train', 'Their program, week by week', "Training: the coach's program with this week's sessions"],
  ['food', 'Food, water and meal plans', "Nutrition: calories and macros left, with today's meal plan"],
  ['progress', 'Weight, measurements and photos', 'Progress: body weight trend, weigh-ins and measurements'],
  ['msgs', 'Check-ins and messages with you', 'Messages with the coach, including a daily check-in'],
]
const DRIFT = 0.035 // pixels per millisecond, about 35 a second

function ClientScreens() {
  const box = useRef(null)
  const items = useRef([])
  const loop = useRef(0) // width of one full set of screens
  const holdUntil = useRef(0) // after a drag or an arrow, wait a moment before drifting again
  const drag = useRef(null)
  const target = useRef(null) // where an arrow press is gliding the row to
  const [hover, setHover] = useState(false)
  const seen = useInView(box, { amount: 0.25 })
  const x = useMotionValue(0)
  // x keeps counting; what's shown is wrapped into one set's width, so the row never ends.
  const shown = useTransform(x, (v) => {
    const L = loop.current
    if (!L) return v
    const r = v % L
    return r > 0 ? r - L : r
  })

  useEffect(() => {
    const measure = () => {
      const a = items.current[0]
      const b = items.current[CLIENT.length]
      if (a && b) loop.current = b.offsetLeft - a.offsetLeft
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  useAnimationFrame((_, delta) => {
    if (target.current !== null) {
      // glide to the next screen, easing out
      const left = target.current - x.get()
      if (Math.abs(left) < 0.5) { x.set(target.current); target.current = null } else x.set(x.get() + left * Math.min(1, delta / 110))
      return
    }
    if (calmNow() || hover || drag.current || !seen || performance.now() < holdUntil.current) return
    x.set(x.get() - delta * DRIFT)
  })

  const step = () => (loop.current || 1) / CLIENT.length
  const nudge = (d) => {
    holdUntil.current = performance.now() + 3000
    const to = (target.current ?? x.get()) - d * step()
    if (calmNow()) x.set(to)
    else target.current = to
  }
  const down = (e) => {
    target.current = null
    drag.current = { from: e.clientX, x0: x.get() }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const move = (e) => { if (drag.current) x.set(drag.current.x0 + (e.clientX - drag.current.from)) }
  const up = () => { drag.current = null; holdUntil.current = performance.now() + 2000 }

  const arrow = 'absolute z-10 top-[38%] -translate-y-1/2 w-12 h-12 rounded-full bg-surface/95 backdrop-blur text-ink border border-line shadow-[0_12px_30px_-14px_var(--shadow)] inline-flex items-center justify-center hover:scale-105 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink'
  const card = (name, label, alt, i, copy) => (
    <m.li
      key={`${copy}-${name}`}
      ref={(el) => { items.current[copy * CLIENT.length + i] = el }}
      aria-hidden={copy > 0 || undefined}
      whileHover={{ y: -8 }}
      transition={SPRING}
      className="shrink-0 w-[64cqw] sm:w-[calc((100cqw-2rem)/2)] lg:w-[calc((100cqw-4rem)/3)]"
    >
      <Screen name={name} alt={copy > 0 ? '' : alt} className="w-full h-auto aspect-[780/1688] rounded-[32px] border border-line shadow-[0_24px_60px_-30px_var(--shadow)] pointer-events-none select-none" />
      <p className="mt-4 text-[16px] font-bold">{label}</p>
    </m.li>
  )
  return (
    <div
      ref={box}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => { setHover(false); up() }}
      className="relative mt-12 -mx-4 sm:mx-0 [container-type:inline-size]"
    >
      <button type="button" className={cx(arrow, 'left-2 sm:-left-3')} onClick={() => nudge(-1)} aria-label="Previous screen"><ChevronLeft size={22} /></button>
      <button type="button" className={cx(arrow, 'right-2 sm:-right-3')} onClick={() => nudge(1)} aria-label="Next screen"><ChevronRight size={22} /></button>
      <div className="overflow-hidden sm:[mask-image:linear-gradient(to_right,transparent,black_4%,black_96%,transparent)]">
        <m.ul
          aria-label="Screens from the client app"
          style={{ x: shown }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className="flex gap-5 sm:gap-8 px-4 sm:px-0 pt-3 pb-2 w-max cursor-grab active:cursor-grabbing touch-pan-y"
        >
          {CLIENT.map(([n, l, a], i) => card(n, l, a, i, 0))}
          {CLIENT.map(([n, l, a], i) => card(n, l, a, i, 1))}
        </m.ul>
      </div>
    </div>
  )
}

// Moment 3: four of the ready-made messages, the way a coach picks one.
const MESSAGES = [
  ['Missed sessions', 'Sophie Brown', NUDGE_TEXT.missed],
  ['A quiet week', 'Tom Nguyen', NUDGE_TEXT.quiet],
  ['Been away', 'Priya Shah', NUDGE_TEXT.away],
  ['A well done', 'Daniel Wright', NUDGE_TEXT.shout],
]
function MessageCards({ few }) {
  const list = few ? MESSAGES.slice(0, 2) : MESSAGES
  return (
    <div className={cx('grid gap-3 sm:gap-4 w-full', few ? 'grid-cols-1' : 'grid-cols-2')}>
      {list.map(([label, name, body], i) => (
        <m.div
          key={label}
          className="rounded-[18px] bg-surface text-ink p-4 sm:p-5 shadow-[0_24px_50px_-28px_rgba(0,0,0,0.6)] text-left"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SPRING, delay: 0.08 * i }}
        >
          <div className="flex items-center gap-2.5">
            <Avatar name={name} size={30} />
            <div className="min-w-0">
              <p className="m-0 text-[13px] font-bold leading-tight truncate">{name}</p>
              <p className="m-0 text-[12px] text-muted leading-tight">{label}</p>
            </div>
          </div>
          <p className={cx('m-0 mt-3 text-[13px] sm:text-[14px] leading-relaxed', few && 'line-clamp-3')}>{body.split('{first name}').join(name.split(' ')[0])}</p>
          <div className={cx('mt-3 gap-2', few ? 'hidden' : 'flex')}>
            <span className="h-7 px-3 rounded-full bg-accent text-on-accent text-[12px] font-bold inline-flex items-center">Send in the app</span>
            <span className="h-7 px-3 rounded-full border border-line text-[12px] font-bold inline-flex items-center">Text</span>
          </div>
        </m.div>
      ))}
    </div>
  )
}

// Moment 4: the whole session on three phones: today's plan, logging sets, done.
const SESSION = [
  ['sess-plan', "Today's plan: Lower A, five exercises and sixteen sets"],
  ['sess-log', "Logging sets against the coach's kg and reps targets"],
  ['sess-done', 'Done. Not finished. One of three sessions this week, with a new best'],
]
function SessionPhones({ fan }) {
  return (
    <div className={cx('relative w-full flex items-center justify-center h-full', fan ? 'max-w-[320px]' : 'gap-4 xl:gap-6')}>
      {SESSION.map(([name, alt], i) => (
        <m.div
          key={name}
          className={cx('h-full', fan && i !== 1 && 'absolute', fan && i === 0 && 'left-0 scale-[0.86] -rotate-3', fan && i === 2 && 'right-0 scale-[0.86] rotate-3', fan && i === 1 && 'relative z-10')}
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SPRING, delay: 0.1 * i }}
        >
          <Screen name={name} alt={alt} className="h-full w-auto aspect-[780/1688] rounded-[22px] sm:rounded-[26px] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.65)]" />
        </m.div>
      ))}
    </div>
  )
}

// What a moment shows: a screen, the message cards or the session phones.
function MomentVisual({ w, phone }) {
  if (w.kind === 'messages') return <MessageCards few={phone} />
  if (w.kind === 'session') return <SessionPhones fan={phone} />
  if (phone) return <Screen name={w.shot} close={w.close} alt={w.alt} className="max-h-full max-w-full w-auto h-auto rounded-[14px]" />
  return <Screen name={w.shot} alt={w.alt} className="max-h-full max-w-full w-auto h-auto rounded-[14px] shadow-[0_30px_70px_-30px_rgba(0,0,0,0.6)]" />
}

// The week, one moment, with a ring that fills as the week goes, like the client's
// week ring in the app. Big screens: pick a moment and the screen changes. Phones: swipe across.
function Week() {
  const [at, setAt] = useState(0)
  const [chosen, setChosen] = useState(false) // a visitor picked a moment: stop playing
  const [hover, setHover] = useState(false)
  const [inView, setInView] = useState(false)
  const desk = useRef(null)
  const [swiped, setSwiped] = useState(0)
  const track = useRef(null)
  const cur = WEEK[at]
  const step = () => {
    const el = track.current
    const card = el?.firstElementChild
    return card ? card.offsetWidth + 12 : 1
  }
  const onSwipe = () => {
    const i = Math.round(track.current.scrollLeft / step())
    setSwiped(Math.max(0, Math.min(WEEK.length - 1, i)))
  }
  // On computers the week plays through by itself while it is on screen, and stops for good
  // once the visitor picks a moment. Pauses while the mouse is over it; never for reduced motion.
  useEffect(() => {
    if (calmNow() || !desk.current || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.4 })
    io.observe(desk.current)
    return () => io.disconnect()
  }, [])
  const playing = inView && !hover && !chosen && wideNow() && !calmNow()
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setAt((i) => (i + 1) % WEEK.length), 5500)
    return () => clearTimeout(t)
  }, [playing, at])
  const swipeTo = (i) => track.current?.scrollTo({ left: i * step(), behavior: calmNow() ? 'auto' : 'smooth' })
  const ring = (i, size, stroke) => (
    <Ring value={(i + 1) / WEEK.length} size={size} stroke={stroke} color="var(--tan)" track="var(--hero-track)" dot="var(--hero-dot)" />
  )
  return (
    <>
      <div ref={desk} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} className="hidden lg:grid grid-cols-[minmax(0,4fr)_minmax(0,8fr)] gap-12 mt-14 items-start">
        <div>
          <div className="flex items-center gap-4">
            {ring(at, 76, 8)}
            <p className="font-display text-[34px] leading-none inline-grid overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <m.span key={cur.time} className="block" initial={{ y: '80%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-80%', opacity: 0 }} transition={SPRING}>
                  {cur.day} <span className="text-hero-muted">{cur.time}</span>
                </m.span>
              </AnimatePresence>
            </p>
          </div>
          <ol className="mt-8 border-t border-hero-track">
            {WEEK.map((w, i) => {
              const on = i === at
              return (
                <li key={w.time} className="relative border-b border-hero-track">
                  <button
                    onClick={() => { setAt(i); setChosen(true) }}
                    aria-pressed={on}
                    className={cx('w-full text-left py-4 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tan', on ? 'text-on-hero' : 'text-hero-muted hover:text-on-hero')}
                  >
                    <span className="block text-[14px] font-semibold tabular-nums">{w.day} {w.time}</span>
                    <span className="block mt-0.5 text-[19px] font-bold leading-snug">{w.title}</span>
                    <AnimatePresence initial={false}>
                      {on && (
                        <m.span
                          className="block overflow-hidden"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={SPRING}
                        >
                          <span className="block pt-2 text-[16px] leading-relaxed text-hero-muted font-normal">{w.body}</span>
                        </m.span>
                      )}
                    </AnimatePresence>
                  </button>
                  {/* While the week plays by itself, a line under the moment fills until the next one */}
                  {on && playing && (
                    <m.span
                      key={at}
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-px h-[2px] bg-tan origin-left"
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 5.5, ease: 'linear' }}
                    />
                  )}
                </li>
              )
            })}
          </ol>
        </div>
        <div className="sticky top-24">
          <div className="relative aspect-[1600/1025]">
            <AnimatePresence initial={false}>
              <m.div
                key={cur.time}
                className="absolute inset-0 flex items-center justify-center"
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.98 }}
                transition={SPRING}
              >
                <MomentVisual w={cur} />
              </m.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <div className="lg:hidden mt-10">
        <div className="flex items-center gap-3">
          {ring(swiped, 48, 6)}
          <p className="font-display text-[26px] leading-none">{WEEK[swiped].day} <span className="text-hero-muted">{WEEK[swiped].time}</span></p>
          <p className="ml-auto text-[14px] font-semibold text-hero-muted">{swiped + 1} of {WEEK.length}</p>
        </div>
        <ol ref={track} onScroll={onSwipe} tabIndex={0} aria-label="A week with UNFNSHD, swipe for the next moment" className="focus-visible:outline-2 focus-visible:outline-tan mt-5 -mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {WEEK.map((w) => (
            <li key={w.time} className="snap-start shrink-0 w-[86%] rounded-[24px] bg-hero-chip p-5 flex flex-col">
              <h3 className="font-display text-[26px] leading-[1.05]">{w.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-hero-muted">{w.body}</p>
              <div className="mt-5 h-[340px] flex items-center justify-center">
                <MomentVisual w={w} phone />
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-5 flex justify-center gap-2">
          {WEEK.map((w, i) => (
            <button key={w.time} onClick={() => swipeTo(i)} aria-label={`${w.day} ${w.time}: ${w.title}`} className="p-1.5">
              <span className={cx('block h-2 rounded-full transition-all', i === swiped ? 'w-6 bg-tan' : 'w-2 bg-hero-track')} />
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

export default function HomePage() {
  const navigate = useNavigate()
  const join = () => navigate('/signup')
  const signIn = () => navigate('/login')
  const demo = () => navigate('/demo')
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: calmNow() ? 'auto' : 'smooth', block: 'start' })

  const primary = 'h-[52px] px-6 rounded-full bg-accent text-on-accent font-bold text-[16px] inline-flex items-center justify-center hover:bg-accent-strong hover:-translate-y-0.5 active:translate-y-0 transition'
  const secondary = 'h-[52px] px-6 rounded-full border border-line-strong text-ink font-bold text-[16px] inline-flex items-center justify-center hover:bg-surface hover:-translate-y-0.5 active:translate-y-0 transition'
  const link = 'px-3 py-2 rounded-full hover:text-ink transition-colors'
  const { scrollY } = useScroll()
  // Where the mouse is over the hero, from -1 to 1 each way (computers only).
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const heroDrift = useTransform(scrollY, [0, 800], [0, calmNow() ? 0 : 60])
  // The open ring in the header turns as you move down the page: we aren't done, keep moving.
  const logoTurn = useTransform(scrollY, (y) => (calmNow() ? 0 : y * 0.12))

  return (
    <LazyMotion features={loadMotion} strict>
    <MotionConfig reducedMotion="user">
    <div className="site min-h-screen bg-bg text-ink overflow-x-clip">
      <header className="sticky top-0 z-30 bg-bg/90 backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className={cx(WRAP, 'h-16 flex items-center gap-4')}>
          <a href="/" className="flex items-center gap-2 shrink-0" aria-label="UNFNSHD home">
            <m.span className="inline-flex" style={{ rotate: logoTurn }}><Mark size={26} /></m.span>
            <span className="font-display text-[22px] leading-none tracking-[0.5px] pt-0.5">UNFNSHD</span>
          </a>
          <nav className="hidden md:flex items-center ml-6 text-[15px] font-semibold text-muted">
            <button onClick={() => go('week')} className={link}>How it works</button>
            <button onClick={() => go('pricing')} className={link}>Pricing</button>
            <button onClick={() => go('questions')} className={link}>Questions</button>
            <button onClick={demo} className={link}>Demo</button>
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <button onClick={signIn} className="h-9 px-3.5 rounded-full text-[14px] font-bold hover:bg-surface transition-colors">Sign in</button>
            <button onClick={join} className="h-9 px-4 rounded-full bg-accent text-on-accent text-[14px] font-bold hover:bg-accent-strong transition-colors">Join free</button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero: the promise on the left, the screen that keeps it on the right */}
        <section
          onPointerMove={(e) => { if (e.pointerType === 'mouse' && !calmNow()) { mx.set((e.clientX / window.innerWidth - 0.5) * 2); my.set((e.clientY / window.innerHeight - 0.5) * 2) } }}
          className={cx(WRAP, 'pt-8 sm:pt-14 pb-20 sm:pb-28 grid gap-10 lg:gap-14 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] items-center')}
        >
          <div>
            <m.p {...rise(0)} className="text-[16px] font-semibold text-muted">For personal trainers and online coaches</m.p>
            <h1 className="mt-4 font-display text-[clamp(52px,10.5vw,104px)] lg:text-[84px] xl:text-[104px] leading-[0.9] tracking-[-0.01em]">
              <span className="sr-only">Keep every client you coach.</span>
              <span aria-hidden="true">
                <Words text="Keep every client" delay={0.1} />
                <Typed />
              </span>
            </h1>
            <m.p {...rise(5)} className="mt-6 text-[18px] sm:text-[20px] leading-relaxed text-muted max-w-[34em]">
              UNFNSHD tells you which clients are slipping and why, and hands you the message to send. Programs, weekly check-ins, food and the app your clients train from all come with it.
            </m.p>
            <m.div {...rise(6)} className="mt-8 flex flex-col sm:flex-row gap-3">
              <Magnetic onClick={join} className={primary}>Join as a founding coach</Magnetic>
              <m.button whileTap={{ scale: 0.97 }} onClick={demo} className={secondary}>Try the demo</m.button>
            </m.div>
            <m.div {...rise(7)}>
            <p className="mt-4 text-[14px] text-muted">Free for the first {FOUNDING.places} coaches while we're in beta. No card needed.</p>
            <p className="mt-1 text-[14px] text-muted">
              Coming to train with your coach? <button onClick={signIn} className="font-semibold text-ink underline underline-offset-2">Sign in to your app</button>
            </p>
            </m.div>
          </div>

          {/* The live list drifts up a little slower than the page as you scroll past */}
          <m.div style={{ y: heroDrift }} className="relative isolate">
            <HeroShapes mx={mx} my={my} />
            <m.figure
              className="rounded-[32px] bg-tan text-on-tan p-5 sm:p-9"
              initial={{ opacity: 0, y: 40, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 140, damping: 22, delay: 0.35 }}
            >
              <LiveNeeds />
            </m.figure>
          </m.div>
        </section>

        {/* The problem, in the app's own words */}
        <section className={cx(WRAP, 'pb-20 sm:pb-28 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center')}>
          <Reveal from="left">
            <h2 className="font-display text-[clamp(36px,6vw,60px)] leading-[0.98]">Clients rarely quit loudly. They go quiet first.</h2>
          </Reveal>
          <div>
            <Lit
              className="text-[21px] sm:text-[25px] font-semibold leading-snug text-ink max-w-[30em]"
              text="A missed session, a skipped check-in, a few days without a word. UNFNSHD watches every client for those signs, every day, and sorts them for you, so you can step in while it's still an easy conversation."
            />
            <States />
          </div>
        </section>

        {/* A week with UNFNSHD: the one big moment on the page */}
        <section id="week" className="bg-hero text-on-hero scroll-mt-16">
          <div className={cx(WRAP, 'py-20 sm:py-28')}>
            <WeekTitle />
            <Week />
            <Reveal className="mt-14 flex flex-col sm:flex-row sm:items-center gap-4">
              <button onClick={demo} className="h-[52px] px-6 rounded-full bg-tan text-on-tan font-bold text-[16px] inline-flex items-center justify-center hover:brightness-105 hover:-translate-y-0.5 transition">Try it yourself in the demo</button>
              <p className="text-[15px] text-hero-muted">The coach side and the client app. Nothing you do there is saved.</p>
            </Reveal>
          </div>
        </section>

        {/* The client app */}
        <section className={cx(WRAP, 'py-20 sm:py-28')}>
          <Reveal from="left" className="max-w-[720px]">
            <h2 className="font-display text-[clamp(36px,6vw,60px)] leading-[0.98]">Your clients get their own app.</h2>
            <p className="mt-4 text-[18px] leading-relaxed text-muted">
              Their week, today's session, food, habits and you, on the phone they already have. It celebrates showing up and always points to the next step.
            </p>
          </Reveal>
          <Reveal from="right" delay={0.1}><ClientScreens /></Reveal>
        </section>

        <Band />

        {/* Everything included */}
        <section className="bg-surface">
          <div className={cx(WRAP, 'py-20 sm:py-28 grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]')}>
            <Reveal from="left">
              <h2 className="font-display text-[clamp(36px,6vw,60px)] leading-[0.98]">One app instead of five.</h2>
              <p className="mt-4 text-[17px] leading-relaxed text-muted">No more juggling a training app, a food tracker, a chat app, a check-in form and a spreadsheet of who you haven't heard from. Every plan has all of it.</p>
            </Reveal>
            <Reveal from="right" delay={0.1} className="min-w-0"><Included /></Reveal>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className={cx(WRAP, 'py-20 sm:py-28 scroll-mt-16')}>
          <Reveal from="left" className="max-w-[720px]">
            <h2 className="font-display text-[clamp(36px,6vw,60px)] leading-[0.98]">What it costs.</h2>
            <p className="mt-4 text-[18px] leading-relaxed text-muted">One price, set by how many clients you coach. Every feature is on every plan, and your clients never pay for the app.</p>
          </Reveal>

          <Reveal className="mt-10 rounded-[32px] bg-hero text-on-hero p-7 sm:p-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div>
              <p className="text-[16px] font-bold text-hero-muted">The first {FOUNDING.places} coaches</p>
              <p className="mt-2 font-display text-[clamp(40px,7vw,68px)] leading-[0.95]">Free while we're in beta.</p>
              <p className="mt-4 text-[17px] leading-relaxed text-hero-muted max-w-[36em]">
                The full plan for up to {FOUNDING.clients} clients, every new feature as it lands, and a say in what gets built next. You'll hear from us before the beta ends, and nothing is charged unless you choose a plan.
              </p>
            </div>
            <button onClick={join} className="h-[52px] px-6 rounded-full bg-tan text-on-tan font-bold text-[16px] inline-flex items-center justify-center hover:brightness-105 hover:-translate-y-0.5 transition">Join as a founding coach</button>
          </Reveal>

          <p className="mt-14 text-[17px] font-bold">After the beta</p>
          <div className="mt-4 grid sm:grid-cols-3 border-t border-line sm:border-t-0">
            {PLANS.map((p, i) => (
              <m.div
                key={p.clients}
                initial={{ opacity: 0, y: 28 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.5 }}
                transition={{ type: 'spring', stiffness: 90, damping: 20, delay: 0.12 * i }}
                className={cx('flex sm:block items-baseline justify-between border-b sm:border-b-0 border-line py-5 sm:py-2', i > 0 && 'sm:border-l sm:pl-8', i < PLANS.length - 1 && 'sm:pr-8')}>
                <p className="text-[16px] font-semibold text-muted">Up to {p.clients} clients</p>
                <p className="sm:mt-3">
                  <span className="font-display text-[44px] sm:text-[64px] leading-none tabular-nums">A${p.price}</span>
                  <span className="ml-1.5 text-[15px] text-muted">a month</span>
                </p>
              </m.div>
            ))}
          </div>
          <div className="mt-10 space-y-2 text-[15px] leading-relaxed text-muted">
            <p>Prices in Australian dollars. Coaching more than {FOUNDING.clients} clients, or running a team of coaches? Bigger plans are on the way.</p>
            <p>Training without a coach? The UNFNSHD app for one, with workouts, programs, food and progress, will be A$14.99 a month once the coach beta ends.</p>
          </div>
        </section>

        {/* A note from Luke. Draft in his voice: he checks every line. */}
        <section className={cx(WRAP, 'pb-20 sm:pb-28')}>
          <Reveal>
          <article className="max-w-[720px] mx-auto rounded-[32px] bg-surface px-6 py-10 sm:px-14 sm:py-14">
            <h2 className="font-display text-[clamp(32px,5vw,48px)] leading-[1]">Why I built it.</h2>
            <div className="mt-6 space-y-4 text-[18px] leading-[1.65] text-ink">
              <p>I'm Luke, a personal trainer in Adelaide. I built UNFNSHD for my own clients first.</p>
              <p>It keeps an eye on every client for me, every day, and tells me who needs me and why. The rest of it, the programs, check-ins, food and the client app, is there because I needed it with real people.</p>
              <p>The name says it: we aren't done. We can still work and move, and there's always a next session. If you coach, try it, and tell me what's missing.</p>
            </div>
            <div className="mt-8 flex items-center gap-4">
              {FOUNDER_PHOTO && <img src={FOUNDER_PHOTO} alt="Luke" className="w-16 h-16 rounded-full object-cover" />}
              <div>
                <p className="font-display text-[36px] leading-none">Luke</p>
                <p className="mt-1 text-[15px] text-muted">Personal trainer and founder, UNFNSHD</p>
              </div>
            </div>
          </article>
          </Reveal>
        </section>

        {/* Questions */}
        <section id="questions" className="bg-surface scroll-mt-16">
          <div className={cx(WRAP, 'py-20 sm:py-28 grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]')}>
            <Reveal from="left"><h2 className="font-display text-[clamp(36px,6vw,60px)] leading-[0.98]">Questions.</h2></Reveal>
            <Reveal from="right" delay={0.1}><Faq /></Reveal>
          </div>
        </section>

        {/* Close */}
        <Close join={join} demo={demo} primary={primary} secondary={secondary} />
      </main>

      <footer className="border-t border-line">
        <div className={cx(WRAP, 'py-8 flex flex-col sm:flex-row sm:items-center gap-4 text-[14px] text-muted')}>
          <div className="flex items-center gap-2 text-ink">
            <Mark size={20} />
            <span className="font-display text-[17px] leading-none pt-0.5">UNFNSHD</span>
          </div>
          <span className="sm:ml-2">We aren't done. Neither are you.</span>
          <div className="sm:ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
            <button onClick={signIn} className="font-semibold text-ink">Sign in</button>
            <button onClick={demo} className="font-semibold text-ink">Demo</button>
            <a href="/privacy" className="font-semibold text-ink">Privacy</a>
            <a href="/terms" className="font-semibold text-ink">Terms</a>
            <span>© 2026 UNFNSHD</span>
          </div>
        </div>
      </footer>
    </div>
    </MotionConfig>
    </LazyMotion>
  )
}

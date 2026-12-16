// Home: what do I do today. Top to bottom on a phone: date and greeting, this week (day
// by day, kilos moved and new bests), the dark card (today's Ready score from the daily
// check-in, or "How are you today?", and today's session with Start), a To do card (weekly
// check-in on its day, check-in tasks, habits; hidden when there is nothing), food (log it
// right here) and water, and body weight. Wide screens put food and weight in a column on
// the right. Tapping a day on the week strip opens that day's session in full, or the day
// itself when there was no session.
import { useState } from 'react'
import { ChevronRight, ChevronLeft, Check, Pencil, ClipboardCheck, Plus } from 'lucide-react'
import { Card, Button, Avatar, Sheet, Hero, Ring } from '../ui'
import AddFoodSheet from './AddFoodSheet'
import NotificationBell from '../lib/Notifications'
import { toLocalDateStr, getGreeting, weekDays, weekdayName, parseDay, formatShortDate, formatDateLabel, addDays, daysBetween } from './dates'
import {
  isDone, workoutName, groupByDate, nextSession, weekStreak, checkinStatus, sessionExercises, isPaused,
  logsForDate, foodTotals, nutritionTargetsFor, fmtLitres, plannedLine, sessionStatusLine, dailyCheckinFor, DAILY_SCALES, sessionsThisWeek,
  readiness, weekSoFar, currentWeight, weightChange, weightSeries, fmtKg, programProgress,
} from './metrics'
import { addWater } from './data'
import IntakeCard from './IntakeCard'
import TasksCard from './TasksCard'
import CheckinSheet from './CheckinSheet'
import DailyCheckinSheet from './DailyCheckinSheet'
import HabitsCard from './HabitsCard'
import { NutritionSummary, DoneDot } from './common'

const greetWord = () => getGreeting().replace('Good ', '').replace(/^./, (c) => c.toUpperCase())

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const cx = (...c) => c.filter(Boolean).join(' ')

/* "Thursday 5 November" */
const longDate = (d) => parseDay(d).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })

/* A card title row: name on the left, a quiet note or link on the right. */
function CardHead({ title, note, onClick, onTan }) {
  const inner = (
    <>
      <span className={cx('text-[16px] font-bold', onTan ? 'text-on-tan' : 'text-ink')}>{title}</span>
      <span className={cx('flex items-center gap-1 text-[13px]', onTan ? 'text-on-tan' : 'text-muted')}>{note}{onClick && <ChevronRight size={16} className={onTan ? 'text-on-tan opacity-60' : 'text-faint'} />}</span>
    </>
  )
  return onClick
    ? <button type="button" onClick={onClick} className="w-full flex items-baseline justify-between gap-3 text-left mb-3 group">{inner}</button>
    : <div className="flex items-baseline justify-between gap-3 mb-3">{inner}</div>
}

/* The dark card: how ready you are today (or the daily check-in, until it's done), then
   today's session with Start. Tapping the score changes today's check-in. */
function TodayHero({ ready, daily, onDaily, todo }) {
  return (
    <Hero className="space-y-4">
      {ready ? (
        <>
          <button type="button" onClick={onDaily} aria-label="Change today's check-in" className="w-full flex items-center gap-4 text-left rounded-[20px] focus-visible:outline-2 focus-visible:outline-on-hero">
            <Ring value={ready.score / 100} size={92} stroke={9} color="var(--on-hero)" track="var(--hero-track)" dot="var(--hero-dot)">
              <span className="font-display text-[32px] leading-none tabular-nums">{ready.score}</span>
              <span className="text-[11px] font-semibold text-hero-muted mt-0.5">Ready</span>
            </Ring>
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-semibold text-hero-muted">From today's check-in</span>
              <span className="block font-display text-[24px] leading-[1.1] mt-1">{ready.title}</span>
            </span>
            <Pencil size={15} className="text-hero-muted shrink-0" />
          </button>
          <div className="flex flex-wrap gap-1.5">
            {DAILY_SCALES.map((sc) => (
              <span key={sc.key} className="inline-flex items-center h-8 px-3 rounded-full text-[13px] font-semibold" style={{ backgroundColor: 'var(--hero-chip)' }}>
                {sc.label} {daily[sc.key]} of 5
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-3">
          <span className="flex-1 min-w-0">
            <span className="block font-display text-[24px] leading-[1.1]">How are you today?</span>
            <span className="block text-[13px] text-hero-muted mt-1">Three quick taps and you get a Ready score for today.</span>
          </span>
          <button type="button" onClick={onDaily} className="h-11 px-5 rounded-full bg-on-hero text-hero text-[15px] font-bold shrink-0 hover:opacity-90 active:scale-95 transition-transform">Check in</button>
        </div>
      )}

      <div className="rounded-[20px] p-4" style={{ backgroundColor: 'var(--hero-chip)' }}>
        {todo.onClick && !todo.start ? (
          <button type="button" onClick={todo.onClick} className="w-full flex items-center gap-3 text-left">
            <TodayText todo={todo} />
            <ChevronRight size={20} className="text-hero-muted shrink-0" />
          </button>
        ) : <TodayText todo={todo} />}
        {todo.start && (
          <button type="button" onClick={todo.start} className="mt-4 w-full h-12 rounded-full bg-tan text-on-tan text-[15px] font-bold hover:opacity-90 active:scale-[0.98] transition-transform">
            Start workout
          </button>
        )}
      </div>
    </Hero>
  )
}

function TodayText({ todo }) {
  return (
    <span className="block flex-1 min-w-0">
      <span className="block text-[13px] font-semibold text-hero-muted">{todo.label}</span>
      <span className="block font-display text-[28px] leading-[1.05] mt-0.5 break-words">{todo.title}</span>
      {todo.body && <span className="block text-[14px] text-hero-muted mt-1">{todo.body}</span>}
    </span>
  )
}

/* This week, day by day: a tick when done, a ring on today, a plain ring on a planned day,
   a dashed ring on a day with nothing planned. Desktop names each session under its day. */
function WeekCard({ today, train, streak, byDate, completedIds, onPickDay, soFar }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[16px] font-bold text-ink">This week</span>
          {streak > 1 && <span className="inline-flex items-center h-7 px-2.5 rounded-full bg-accent text-on-accent text-[12px] font-bold whitespace-nowrap">{streak} weeks in a row</span>}
        </div>
        <span className="text-[13px] text-muted tabular-nums shrink-0">
          {train.scheduled > 0 ? `${Math.min(train.done, train.scheduled)} of ${train.scheduled} done` : 'Nothing planned'}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weekDays(today).map((d, i) => {
          const sessions = byDate[d] ?? []
          const anyDone = sessions.some((sw) => isDone(sw, completedIds))
          const isTodayD = d === today
          const name = sessions[0] ? workoutName(sessions[0]) : null
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPickDay(d)}
              aria-label={`${formatShortDate(d)}${name ? `, ${name}` : ''}${anyDone ? ', done' : ''}`}
              className="flex flex-col items-center gap-1.5 py-1.5 rounded-[14px] hover:bg-surface-2 transition-colors min-w-0"
            >
              <span className={cx('text-[12px] font-semibold', isTodayD ? 'text-ink' : 'text-muted')}>{DAY_LETTERS[i]}</span>
              <span
                className={cx(
                  'w-9 h-9 rounded-full flex items-center justify-center',
                  anyDone ? 'bg-accent text-on-accent' : isTodayD ? 'border-2 border-ink' : sessions.length ? 'border-2 border-line-strong' : 'border-2 border-dashed border-line',
                )}
              >
                {anyDone ? <Check size={15} strokeWidth={3.5} /> : isTodayD && sessions.length ? <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--dot)' }} /> : null}
              </span>
              <span className={cx('hidden lg:block text-[12px] max-w-full truncate px-0.5', isTodayD ? 'font-bold text-ink' : 'text-muted')}>{name || 'Rest'}</span>
            </button>
          )
        })}
      </div>
      {(soFar.kg > 0 || soFar.bests > 0) && (
        <p className="mt-4 pt-3 border-t border-line text-[14px] text-ink">
          {soFar.kg > 0 && <><b className="tabular-nums">{soFar.kg.toLocaleString('en-AU')} kg</b> moved</>}
          {soFar.kg > 0 && soFar.bests > 0 && <span className="text-muted"> · </span>}
          {soFar.bests > 0 && <><b className="tabular-nums">{soFar.bests}</b> new {soFar.bests === 1 ? 'best' : 'bests'}</>}
        </p>
      )}
    </Card>
  )
}

/* Food today: calories and the three macros, big enough to read at a glance, with Log food
   (the same search as Nutrition, without leaving Home) and one-tap water. The full log is
   on the Nutrition tab. */
function FoodCard({ totals, targets, waterMl, waterTarget, onOpen, onLog, onAddWater, adding }) {
  const n = (v) => Math.round(v).toLocaleString('en-AU')
  const left = targets.kcal > 0 ? Math.max(0, targets.kcal - totals.kcal) : null
  const macros = [
    { k: 'Protein', v: totals.protein, t: targets.protein, c: 'var(--protein)' },
    { k: 'Carbs', v: totals.carbs, t: targets.carbs, c: 'var(--carbs)' },
    { k: 'Fats', v: totals.fats, t: targets.fats, c: 'var(--fats)' },
  ]
  return (
    <Card>
      <CardHead title="Food today" note="Full log" onClick={onOpen} />
      <div className="flex items-end justify-between gap-3">
        <p className="leading-none min-w-0">
          <span className="font-display text-[40px] sm:text-[48px] text-ink tabular-nums">{n(totals.kcal)}</span>
          <span className="text-[15px] text-muted tabular-nums whitespace-nowrap">{targets.kcal > 0 ? ` / ${n(targets.kcal)} kcal` : ' kcal'}</span>
        </p>
        {left != null && <span className="text-[13px] font-semibold text-muted mb-1 tabular-nums whitespace-nowrap shrink-0">{n(left)} to go</span>}
      </div>
      {targets.kcal > 0 && (
        <div className="h-2 rounded-full bg-surface-2 overflow-hidden mt-3">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (totals.kcal / targets.kcal) * 100)}%` }} />
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 mt-4">
        {macros.map((m) => (
          <div key={m.k} className="rounded-[16px] bg-surface-2 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-muted"><span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.c }} />{m.k}</p>
            <p className="font-display text-[22px] leading-none text-ink tabular-nums mt-1.5">{n(m.v)}g</p>
            {m.t > 0 && <p className="text-[12px] text-muted tabular-nums mt-1">of {n(m.t)}g</p>}
          </div>
        ))}
      </div>
      <button type="button" onClick={onLog} className="mt-4 w-full h-12 rounded-full bg-accent text-on-accent text-[15px] font-bold inline-flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] transition-transform">
        <Plus size={18} strokeWidth={2.6} /> Log food
      </button>
      {waterMl !== null && (
        <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-surface-2 pl-4 pr-1.5 py-1.5">
          <span className="flex-1 min-w-0 text-[14px] text-ink">Water <b className="tabular-nums">{fmtLitres(waterMl)}</b> <span className="text-muted">of {fmtLitres(waterTarget)} L</span></span>
          <button type="button" onClick={onAddWater} disabled={adding} className="inline-flex items-center gap-1 h-9 px-3.5 rounded-full bg-surface text-ink text-[13px] font-bold hover:bg-bg disabled:opacity-50 transition-colors">
            <Plus size={14} strokeWidth={2.6} /> 250 ml
          </button>
        </div>
      )}
    </Card>
  )
}

/* Body weight: the latest weigh-in, the change over the last month, and a small line. */
function WeightCard({ weightLogs, today, onOpen }) {
  const kg = currentWeight(weightLogs)
  if (kg == null) return null
  const series = weightSeries(weightLogs).filter((p) => p.date >= addDays(today, -60))
  const ch = weightChange(weightLogs, 30, today)
  const latest = series[series.length - 1]?.date
  const when = latest === today ? 'today' : latest === addDays(today, -1) ? 'yesterday' : latest ? formatShortDate(latest) : ''
  return (
    <Card>
      <CardHead title="Body weight" onClick={onOpen} />
      <p className="leading-none">
        <span className="font-display text-[40px] text-ink tabular-nums">{fmtKg(kg)}</span>
        <span className="text-[15px] text-muted"> kg</span>
      </p>
      <p className="text-[13px] text-muted mt-1.5">
        Weighed in {when}{ch && ch.change !== 0 ? `. ${ch.change < 0 ? 'Down' : 'Up'} ${fmtKg(Math.abs(ch.change))} kg since ${formatShortDate(ch.from)}.` : '.'}
      </p>
      {series.length >= 2 && <div className="mt-3"><Spark values={series.map((p) => p.weight)} /></div>}
    </Card>
  )
}

function Spark({ values, w = 280, h = 44 }) {
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const rng = hi - lo || 1
  const pts = values.map((v, i) => [4 + (i * (w - 8)) / (values.length - 1), h - 6 - ((v - lo) / rng) * (h - 12)])
  const [x, y] = pts[pts.length - 1]
  // The line stretches to the card's width; the dot is drawn on top so it stays round.
  return (
    <div className="relative" style={{ height: h }} aria-hidden="true">
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" className="block">
        <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute w-[9px] h-[9px] -ml-[4.5px] -mt-[4.5px] rounded-full" style={{ left: `${(x / w) * 100}%`, top: y, backgroundColor: 'var(--dot)' }} />
    </div>
  )
}

/* One day: its sessions and, up to today, what was eaten. Arrows step a day either way
   without closing the sheet. Start for today's and upcoming sessions. */
function DaySheet({ date, setDate, today, byDate, completedIds, workoutLogs, workoutExercises, foodLogs, targets, onOpenWorkout }) {
  const sessions = date ? byDate[date] ?? [] : []
  const food = date ? logsForDate(foodLogs, date) : []
  const totals = foodTotals(food)
  const showFood = food.length > 0 || (sessions.length > 0 && !!date && date <= today)
  const onClose = () => setDate(null)
  const open = (sw) => { onClose(); onOpenWorkout(sw) }
  const arrow = 'w-9 h-9 rounded-full flex items-center justify-center text-ink hover:bg-surface-2 shrink-0'
  return (
    <Sheet
      open={!!date}
      onClose={onClose}
      title={date ? formatDateLabel(date) : ''}
      actions={
        <div className="flex items-center gap-1">
          <button onClick={() => setDate(addDays(date, -1))} aria-label="Previous day" className={arrow}><ChevronLeft size={20} /></button>
          <button onClick={() => setDate(addDays(date, 1))} aria-label="Next day" className={arrow}><ChevronRight size={20} /></button>
        </div>
      }
    >
      <div className="space-y-5">
        {sessions.length > 0 && (
          <section>
            <p className="text-[13px] font-semibold text-muted mb-2">Training</p>
            <div className="rounded-[16px] border border-line divide-y divide-line">
              {sessions.map((sw) => {
                const done = isDone(sw, completedIds)
                const upcoming = !done && date >= today
                const meta = sessionStatusLine(sw, { completedIds, workoutLogs, exMap: workoutExercises, today }) || plannedLine(sessionExercises(sw, workoutExercises))
                const body = (
                  <>
                    <DoneDot done={done} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-bold text-ink truncate">{workoutName(sw)}</p>
                      {meta && <p className="text-[13px] text-muted truncate">{meta}</p>}
                    </div>
                  </>
                )
                return (
                  <div key={sw.id} className="flex items-center gap-3 px-4 py-3 min-h-[64px]">
                    {done ? (
                      <button onClick={() => open(sw)} className="flex-1 min-w-0 flex items-center gap-3 text-left">
                        {body}
                        <ChevronRight size={18} className="text-faint shrink-0" />
                      </button>
                    ) : (
                      <div className="flex-1 min-w-0 flex items-center gap-3">{body}</div>
                    )}
                    {upcoming && <Button size="sm" onClick={() => open(sw)}>Start</Button>}
                  </div>
                )
              })}
            </div>
          </section>
        )}
        {showFood && (
          <section>
            <p className="text-[13px] font-semibold text-muted mb-2">Food</p>
            <NutritionSummary compact totals={totals} targets={targets} />
          </section>
        )}
        {sessions.length === 0 && food.length === 0 && (
          <p className="text-[15px] text-muted py-2">A rest day.</p>
        )}
      </div>
    </Sheet>
  )
}

export default function HomeTab({
  client, checkins, setCheckins, dailyCheckins, setDailyCheckins, scheduledWorkouts, completedIds, workoutLogs, workoutExercises,
  foodLogs, setFoodLogs, refreshFoodLogs, nutritionTargets, coachName, weightLogs, strength, assignment, programWorkouts,
  onOpenWorkout, onStartWorkout, onOpenProfile, showToast, waterLogs, setWaterLogs,
  onGoTab,
}) {
  const [checkinOpen, setCheckinOpen] = useState(false)
  const [dailyOpen, setDailyOpen] = useState(false)
  const [dayOpen, setDayOpen] = useState(null) // 'YYYY-MM-DD' of the day tapped on the strip
  const [addingWater, setAddingWater] = useState(false)
  const [addFoodOpen, setAddFoodOpen] = useState(false)
  const today = toLocalDateStr()
  const firstName = client.full_name?.split(' ')[0] || client.full_name || ''
  const hasCoach = !!client.pt_id

  const streak = weekStreak(workoutLogs, today)
  const status = checkinStatus(checkins, today)
  const byDate = groupByDate(scheduledWorkouts)
  const todays = byDate[today] ?? []
  const todayLeft = todays.filter((sw) => !isDone(sw, completedIds))
  const next = nextSession(scheduledWorkouts, completedIds, today)
  const todaysDaily = dailyCheckinFor(dailyCheckins, today)
  const ready = readiness(todaysDaily)
  const totals = foodTotals(logsForDate(foodLogs, today))
  const targets = nutritionTargetsFor(client, nutritionTargets)
  const train = sessionsThisWeek(scheduledWorkouts, completedIds, today)
  const soFar = weekSoFar({ workoutLogs, personalBests: strength?.personalBests, today })
  const prog = assignment ? programProgress({ assignment, programWorkouts, workoutLogs, today }) : null
  // Loaded with everything else when the app opens, so the row is there straight away.
  const waterMl = waterLogs ? waterLogs.reduce((t, w) => t + (w.amount_ml || 0), 0) : null
  const waterTarget = client.water_target_ml || 2000

  // A day on the strip with a session opens that session in full (what was done, or the
  // plan). A day without one opens the day: food, weight and check-ins.
  function pickDay(d) {
    const sessions = byDate[d] ?? []
    const sw = sessions.find((x) => isDone(x, completedIds)) ?? sessions[0]
    if (sw) onOpenWorkout(sw)
    else setDayOpen(d)
  }

  async function addGlass() {
    if (addingWater) return
    setAddingWater(true)
    const row = await addWater(client, today, 250)
    setAddingWater(false)
    if (!row) { showToast?.("Couldn't add that. Try again."); return }
    setWaterLogs?.((prev) => [...prev, row])
  }

  // Today's workout, always: still to do, done, or a rest day pointing to the next one.
  let todayCard
  let title = `${greetWord()}, ${firstName}.`
  if (todayLeft.length > 0) {
    const sw = todayLeft[0]
    const exs = sessionExercises(sw, workoutExercises)
    todayCard = { label: "Today's session", title: workoutName(sw), body: plannedLine(exs) || null, start: () => onStartWorkout(sw) }
    title = `${workoutName(sw)} today, ${firstName}.`
  } else if (todays.length > 0) {
    const sw = todays[0]
    todayCard = {
      label: 'Today',
      title: `${workoutName(sw)}, done.`,
      body: next && next.scheduled_date > today
        ? `Next: ${workoutName(next)}, ${daysBetween(today, next.scheduled_date) < 7 ? weekdayName(next.scheduled_date) : formatShortDate(next.scheduled_date)}`
        : 'Nice work. Tap to see what you did.',
      onClick: () => onOpenWorkout(sw),
    }
    title = `Nice work, ${firstName}.`
  } else {
    const when = next && (daysBetween(today, next.scheduled_date) < 7 ? weekdayName(next.scheduled_date) : formatShortDate(next.scheduled_date))
    todayCard = {
      label: 'Today',
      title: 'Rest day',
      body: next ? `Next up: ${workoutName(next)}, ${when}` : 'Rest and recover',
      onClick: next ? () => onOpenWorkout(next) : undefined,
    }
  }
  // For the weekly check-in: the week so far, leaving out anything still at zero.
  const wkChange = weightChange(weightLogs, 7, today)
  const weekSummary = [
    train.scheduled > 0 && { label: 'Sessions', value: `${Math.min(train.done, train.scheduled)} of ${train.scheduled}` },
    soFar.kg > 0 && { label: 'Moved', value: `${soFar.kg.toLocaleString('en-AU')} kg` },
    soFar.bests > 0 && { label: 'New bests', value: String(soFar.bests) },
    wkChange && wkChange.change !== 0 && { label: 'Weight', value: `${wkChange.change < 0 ? 'Down' : 'Up'} ${fmtKg(Math.abs(wkChange.change))} kg` },
  ].filter(Boolean)
  // One practical line under the greeting when there's a session to do and a check-in.
  const sub = todayLeft.length > 0 && ready ? ready.tip : null

  // On a break (the coach paused coaching): no check-in nudges, just a calm note.
  const onBreak = hasCoach && isPaused(client, today)

  // The weekly check-in, on the day it's due (7 calendar days after the last one) and after.
  const checkinDue = status.due && !onBreak

  return (
    <div className="px-4 md:px-8 pt-[max(env(safe-area-inset-top),24px)] md:pt-10">
      {/* Date and greeting */}
      <header className="flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-muted">
            {longDate(today)}{prog?.week ? ` · Week ${prog.week} of ${prog.weeks}` : ''}
          </p>
          <h1 className="font-display text-[34px] md:text-[48px] leading-[1.02] text-ink mt-1 break-words">{title}</h1>
          {sub && <p className="text-[15px] text-muted mt-2">{sub}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <NotificationBell role="client" onNavigate={(t) => onGoTab?.(t.tab || 'home')} />
          <button onClick={onOpenProfile} aria-label="Profile and settings" className="md:hidden rounded-full shrink-0 ring-offset-2 ring-offset-bg focus-visible:ring-2 ring-accent">
            <Avatar name={client.full_name} src={client.profile_photo_url} size={44} />
          </button>
        </div>
      </header>

      <div className="mt-5 flex flex-col gap-3.5 md:gap-5 lg:grid lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-3.5 md:gap-5 lg:col-span-8">
          {onBreak && (
            <div className="rounded-[24px] bg-surface-2 px-5 py-4">
              <p className="text-[15px] font-bold text-ink">
                On a break{client.pause_until ? ` until ${formatShortDate(client.pause_until)}` : ''}
              </p>
              <p className="text-[14px] text-muted mt-0.5 leading-relaxed">
                Rest up. Your program is here whenever you want it, and {coachName || 'your coach'} will be in touch when you're back.
              </p>
            </div>
          )}

          {hasCoach && !onBreak && <IntakeCard client={client} coachName={coachName} showToast={showToast} />}

          <WeekCard today={today} train={train} streak={streak} byDate={byDate} completedIds={completedIds} onPickDay={pickDay} soFar={soFar} />

          <TodayHero ready={ready} daily={todaysDaily} onDaily={() => setDailyOpen(true)} todo={todayCard} />

          {/* To do: anything due today in one card. Hidden while it has no rows (the tasks and
              habits load on their own and add rows when there is something). */}
          <Card padded={false} className="overflow-hidden [&:not(:has(.todo-row))]:hidden">
            <p className="px-4 pt-3 text-[13px] font-semibold text-muted">To do</p>
            <div className="divide-y divide-line">
              {checkinDue && (
                <div className="todo-row flex items-center gap-3 px-4 py-3 min-h-[60px]">
                  <span className="w-10 h-10 rounded-full bg-surface-2 text-ink flex items-center justify-center shrink-0"><ClipboardCheck size={18} /></span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-bold text-ink">Weekly check-in</span>
                    <span className="block text-[13px] text-muted">{hasCoach ? `Tell ${coachName || 'your coach'} how your week went` : 'A quick look back at your week'}</span>
                  </span>
                  <Button size="sm" onClick={() => setCheckinOpen(true)}>Start</Button>
                </div>
              )}
              {hasCoach && !onBreak && <TasksCard client={client} onGoTab={onGoTab} />}
              <HabitsCard client={client} showToast={showToast} />
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-3.5 md:gap-5 lg:col-span-4">
          <FoodCard
            totals={totals} targets={targets} waterMl={waterMl} waterTarget={waterTarget}
            onOpen={() => onGoTab?.('food')} onLog={() => setAddFoodOpen(true)} onAddWater={addGlass} adding={addingWater}
          />
          <WeightCard weightLogs={weightLogs} today={today} onOpen={() => onGoTab?.('progress')} />
        </div>
      </div>
      {addFoodOpen && (
        <AddFoodSheet
          onClose={() => setAddFoodOpen(false)}
          date={today}
          client={client}
          onAdded={(row, opts = {}) => {
            if (row) setFoodLogs?.((prev) => [row, ...prev])
            if (opts.quiet) return
            refreshFoodLogs?.(today)
            showToast?.(opts.copied ? `Copied ${opts.copied} ${opts.copied === 1 ? 'item' : 'items'} to ${opts.meal === 'other' ? 'your log' : opts.meal}` : `Added ${row.food_name}`)
          }}
        />
      )}

      <DaySheet
        date={dayOpen}
        setDate={setDayOpen}
        today={today}
        byDate={byDate}
        completedIds={completedIds}
        workoutLogs={workoutLogs}
        workoutExercises={workoutExercises}
        foodLogs={foodLogs}
        targets={targets}
        onOpenWorkout={onOpenWorkout}
      />

      <CheckinSheet
        open={checkinOpen}
        onClose={() => setCheckinOpen(false)}
        client={client}
        summary={weekSummary}
        onSaved={(row) => {
          setCheckins((prev) => [row, ...prev])
          setCheckinOpen(false)
          // The reply comes back in Messages (it shows there with the check-in).
          showToast?.(
            hasCoach ? (coachName ? `Sent to ${coachName}. You'll see the reply in Messages.` : "Sent to your coach. You'll see their reply in Messages.") : 'Check-in saved.',
            { ms: 4500 },
          )
        }}
      />

      <DailyCheckinSheet
        open={dailyOpen}
        onClose={() => setDailyOpen(false)}
        client={client}
        existing={todaysDaily}
        onSaved={(row) => {
          setDailyCheckins((prev) => [row, ...prev.filter((d) => d.checkin_date !== row.checkin_date)])
          setDailyOpen(false)
          showToast?.(todaysDaily ? 'Updated for today' : 'Nice one. Logged for today.')
        }}
      />
    </div>
  )
}

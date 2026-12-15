// Home: what do I do today, and nothing else. Top to bottom: greeting, "How are you today?"
// (a slim row, small once done), today's session with this week underneath (one card), a
// To do card (weekly check-in on its day, check-in tasks, habits; hidden when there is
// nothing), then food and water. Milestones, personal bests and the week recap live on
// Progress; the coach's guides are in the profile menu. Tapping a day on the week strip
// opens a summary of that day, with arrows to step through the days.
import { useState } from 'react'
import { ChevronRight, ChevronLeft, Check, Pencil, ClipboardCheck } from 'lucide-react'
import { Card, Button, Avatar, Sheet, Hero } from '../ui'
import NotificationBell from '../lib/Notifications'
import { toLocalDateStr, getGreeting, weekDays, weekdayName, parseDay, formatShortDate, formatDateLabel, addDays, daysBetween } from './dates'
import {
  isDone, workoutName, groupByDate, nextSession, weekStreak, checkinStatus, sessionExercises, isPaused,
  logsForDate, foodTotals, nutritionTargetsFor, fmtLitres, plannedLine, sessionStatusLine, dailyCheckinFor, DAILY_SCALES, sessionsThisWeek,
} from './metrics'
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

/* The dark card at the top: today's session (or rest day, or done) with Start, and this
   week underneath: "1 of 3 sessions this week", the streak, and the week day by day
   (a tick when done, a dot on planned days). Tapping a day opens it. */
function TodayHero({ today, todo, train, streak, byDate, completedIds, onPickDay }) {
  const top = (
    <>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold text-hero-muted">Today</p>
        <p className="font-display text-[30px] leading-[1.05] mt-0.5 break-words">{todo.title}</p>
        {todo.body && <div className="text-[14px] text-hero-muted mt-1">{todo.body}</div>}
      </div>
      {todo.start ? (
        <button onClick={todo.start} className="h-11 px-5 rounded-full bg-on-hero text-hero text-[15px] font-bold shrink-0 hover:opacity-90 active:scale-95 transition-transform">Start</button>
      ) : todo.onClick ? <ChevronRight size={22} className="text-hero-muted shrink-0" /> : null}
    </>
  )
  return (
    <Hero className="space-y-5">
      {todo.onClick && !todo.start
        ? <button onClick={todo.onClick} className="w-full flex items-center gap-3 text-left">{top}</button>
        : <div className="flex items-center gap-3">{top}</div>}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span className="font-bold tabular-nums">
            {train.scheduled > 0 ? `${Math.min(train.done, train.scheduled)} of ${train.scheduled} sessions this week` : 'No sessions planned this week'}
          </span>
          {streak > 0 && (
            <span className="inline-flex items-center h-7 px-2.5 rounded-full font-bold whitespace-nowrap" style={{ backgroundColor: 'var(--hero-chip)' }}>
              {streak} {streak === 1 ? 'week' : 'weeks'} in a row
            </span>
          )}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {weekDays(today).map((d, i) => {
            const sessions = byDate[d] ?? []
            const anyDone = sessions.some((sw) => isDone(sw, completedIds))
            const isTodayD = d === today
            return (
              <button key={d} onClick={() => onPickDay(d)} className="flex flex-col items-center gap-1.5 rounded-[14px]" aria-label={formatShortDate(d)}>
                <span className={cx('text-[11px] font-semibold', isTodayD ? 'text-on-hero' : 'text-hero-muted')}>{DAY_LETTERS[i]}</span>
                <span
                  className={cx(
                    'w-9 h-9 rounded-full flex items-center justify-center border-2',
                    anyDone ? 'bg-on-hero text-hero border-transparent' : isTodayD ? 'border-[var(--on-hero)]' : 'border-[var(--hero-track)]',
                  )}
                >
                  {anyDone ? <Check size={15} strokeWidth={3.5} /> : sessions.length > 0 ? <span className="w-1.5 h-1.5 rounded-full bg-hero-muted" /> : null}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </Hero>
  )
}

/* A small tile: label, big number with its target, and a bar. */
function Tile({ label, value, of, pct, onClick }) {
  return (
    <Card as="button" onClick={onClick} className="flex flex-col gap-2.5">
      <p className="text-[13px] font-semibold text-muted">{label}</p>
      <p className="font-display text-[26px] leading-none text-ink tabular-nums">
        {value}{of && <span className="font-sans text-[13px] font-semibold text-muted"> {of}</span>}
      </p>
      <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: 'var(--ring)' }} />
      </div>
    </Card>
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

/* How are you today: a slim row with Check in until it's done, then one quiet line with
   the three scores. Tap either to fill in or change today's. */
function DailyRow({ todays, onOpen }) {
  if (!todays) {
    return (
      <Card className="flex items-center gap-3 !py-3">
        <p className="flex-1 min-w-0 text-[16px] font-bold text-ink leading-snug">How are you today?</p>
        <Button variant="soft" size="sm" onClick={onOpen}>Daily check-in</Button>
      </Card>
    )
  }
  return (
    <button onClick={onOpen} aria-label="Change today's check-in" className="w-full flex items-center gap-2 px-1 text-left">
      <Check size={15} strokeWidth={3} className="text-accent shrink-0" />
      <span className="flex-1 min-w-0 text-[13px] font-semibold text-muted truncate">
        Checked in today: {DAILY_SCALES.map((s) => `${s.label} ${todays[s.key]}`).join(', ')}
      </span>
      <Pencil size={14} className="text-faint shrink-0" />
    </button>
  )
}

export default function HomeTab({
  client, checkins, setCheckins, dailyCheckins, setDailyCheckins, scheduledWorkouts, completedIds, workoutLogs, workoutExercises,
  foodLogs, nutritionTargets, coachName,
  onOpenWorkout, onStartWorkout, onOpenProfile, onLogFood, onOpenWater, showToast, waterLogs,
  onGoTab,
}) {
  const [checkinOpen, setCheckinOpen] = useState(false)
  const [dailyOpen, setDailyOpen] = useState(false)
  const [dayOpen, setDayOpen] = useState(null) // 'YYYY-MM-DD' of the day tapped on the strip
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
  const totals = foodTotals(logsForDate(foodLogs, today))
  const targets = nutritionTargetsFor(client, nutritionTargets)
  const train = sessionsThisWeek(scheduledWorkouts, completedIds, today)
  // Loaded with everything else when the app opens, so the tile is there straight away.
  const waterMl = waterLogs ? waterLogs.reduce((t, w) => t + (w.amount_ml || 0), 0) : null
  const waterTarget = client.water_target_ml || 2000

  // Today's workout, always: still to do, done, or a rest day pointing to the next one.
  let todayCard
  if (todayLeft.length > 0) {
    const sw = todayLeft[0]
    todayCard = {
      title: workoutName(sw),
      body: plannedLine(sessionExercises(sw, workoutExercises)) || null,
      start: () => onStartWorkout(sw),
    }
  } else if (todays.length > 0) {
    const sw = todays[0]
    todayCard = {
      title: workoutName(sw),
      body: (
        <span className="block">
          <span className="inline-flex items-center gap-1 font-bold text-on-hero"><Check size={15} strokeWidth={3} /> Done. Nice work.</span>
          {/* What comes next, so a finished day still points forward. */}
          {next && next.scheduled_date > today && (
            <span className="block text-hero-muted mt-0.5">Next: {workoutName(next)}, {daysBetween(today, next.scheduled_date) < 7 ? weekdayName(next.scheduled_date) : formatShortDate(next.scheduled_date)}</span>
          )}
        </span>
      ),
      onClick: () => onOpenWorkout(sw),
    }
  } else {
    const when = next && (daysBetween(today, next.scheduled_date) < 7 ? weekdayName(next.scheduled_date) : formatShortDate(next.scheduled_date))
    todayCard = {
      title: 'Rest day',
      body: next ? `Next up: ${workoutName(next)}, ${when}` : 'Rest and recover',
      onClick: next ? () => onOpenWorkout(next) : undefined,
    }
  }

  // On a break (the coach paused coaching): no check-in nudges, just a calm note.
  const onBreak = hasCoach && isPaused(client, today)

  // The weekly check-in, on the day it's due (7 calendar days after the last one) and after.
  const checkinDue = status.due && !onBreak

  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),24px)] space-y-3.5">
      {/* Date and greeting */}
      <header className="flex items-start justify-between gap-3 px-1 pb-0.5">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-muted">{longDate(today)}</p>
          <h1 className="font-display text-[34px] leading-none text-ink mt-1">{greetWord()}, {firstName}.</h1>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <NotificationBell role="client" onNavigate={(t) => onGoTab?.(t.tab || 'home')} />
          <button onClick={onOpenProfile} aria-label="Profile and settings" className="rounded-full shrink-0 ring-offset-2 ring-offset-bg focus-visible:ring-2 ring-accent">
            <Avatar name={client.full_name} src={client.profile_photo_url} size={44} />
          </button>
        </div>
      </header>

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

      <DailyRow todays={todaysDaily} onOpen={() => setDailyOpen(true)} />

      <TodayHero
        today={today} todo={todayCard} train={train} streak={streak} byDate={byDate} completedIds={completedIds} onPickDay={setDayOpen}
      />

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

      <div className="grid grid-cols-2 gap-3">
        <Tile
          label="Calories today"
          value={totals.kcal.toLocaleString('en-AU')}
          of={targets.kcal > 0 ? `of ${targets.kcal.toLocaleString('en-AU')}` : 'kcal'}
          pct={targets.kcal > 0 ? (totals.kcal / targets.kcal) * 100 : 0}
          onClick={onLogFood}
        />
        {waterMl !== null && (
          <Tile
            label="Water"
            value={fmtLitres(waterMl)}
            of={`of ${fmtLitres(waterTarget)} L`}
            pct={(waterMl / waterTarget) * 100}
            onClick={onOpenWater || onLogFood}
          />
        )}
      </div>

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

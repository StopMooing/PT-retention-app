// Overview: a short summary that points into the other tabs, with no full copies of them. The
// weekly check-in as one line (reply on Check-ins), this week as a ring with the last session,
// habits and notes. Beside it, who they are (injuries, starting answers, tasks), a one-line
// daily check-in summary and how their body and food are tracking.
import { Fragment, useState } from 'react'
import { MessageSquare, Scale, Utensils, Plus, AlertCircle, Activity, CalendarDays, Smartphone, History, ChevronRight } from 'lucide-react'
import { Button, Ring, EmptyState, Segmented, Card, Hero } from '../../ui'
import { Panel, LineChart, UnitInput, Bar } from './parts'
import { startOfWeekStr, addDays, toLocalDateStr, formatDate, dayNutrition, formatMl, sessionsThisMonth, sessionsThisWeek, completedKeys, awaitingReply, checkinNote, dayOf, firstName, relativeDay, lastDays, feelingFlag, scoreTone, DAILY_SCORES } from '../lib'
import { weightSeries, weekStreak, readiness, dailyCheckinFor, DAILY_SCALES } from '../../client/metrics'
import Measurements from '../../lib/Measurements'
import StartingAnswers from './StartingAnswers'
import CheckinTasks from './CheckinTasks'
import HabitsPanel from './HabitsPanel'
import { InjuriesPanel, CoachNotes, PhotosPanel } from './AboutPanels'
import { isGenericName } from './sessionLabels'

const PERIODS = [
  { value: '14', label: '2 wks' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
]

// A client who hasn't set up the app yet: one card saying so, in place of the empty check-in,
// daily check-in and food cards. Send invite and Copy link sit in the profile header, on
// every tab, so they aren't repeated here.
function NotOnApp({ client }) {
  const name = firstName(client.full_name)
  return (
    <Card className="flex flex-col sm:flex-row sm:items-center gap-3">
      <span className="flex items-center gap-3 flex-1 min-w-0">
        <span className="w-11 h-11 rounded-[14px] bg-accent-soft text-accent flex items-center justify-center shrink-0"><Smartphone size={20} /></span>
        <span className="min-w-0">
          <span className="block text-[15px] font-bold text-ink">{name} isn't on the app yet</span>
          <span className="block text-[13px] text-muted">Send their invite from the top of the page. Once they set up, their check-ins, food and how they're feeling show here.</span>
        </span>
      </span>
    </Card>
  )
}

function LatestCheckin({ checkins, client, onOpenTab }) {
  if (checkins.length === 0 && !client.user_id) return <NotOnApp client={client} />
  const first = firstName(client.full_name)
  if (checkins.length === 0) {
    return (
      <Card className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-[14px] bg-surface-2 text-muted flex items-center justify-center shrink-0"><MessageSquare size={20} /></span>
        <span className="min-w-0">
          <span className="block text-[15px] font-bold text-ink">No weekly check-ins yet</span>
          <span className="block text-[13px] text-muted">{first} sends one from the app each week.</span>
        </span>
      </Card>
    )
  }
  // The one still owed a reply (shared rule), else the latest. The full check-in and the reply
  // box live on the Check-ins tab.
  const owed = awaitingReply(checkins)
  const ci = owed ?? checkins[0]
  const note = checkinNote(ci)
  const scores = [ci.training_score && `Training ${ci.training_score}/5`, ci.energy_score && `Energy ${ci.energy_score}/5`, ci.mood_score && `Mood ${ci.mood_score}/5`].filter(Boolean).join(' · ')
  return (
    <Card className="flex flex-col sm:flex-row sm:items-center gap-3">
      <span className="flex items-start gap-3 flex-1 min-w-0">
        <span className={`w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0 ${owed ? 'bg-warn-soft text-warn' : 'bg-accent-soft text-accent'}`}><MessageSquare size={20} /></span>
        <span className="min-w-0">
          <span className="block text-[15px] font-bold text-ink">{owed ? 'Weekly check-in waiting for your reply' : 'Weekly check-in, replied'}</span>
          <span className="block text-[13px] text-muted">{relativeDay(dayOf(ci.submitted_at))}{scores ? ` · ${scores}` : ''}</span>
          {note && <span className="text-[14px] text-ink mt-1 line-clamp-2">"{note}"</span>}
        </span>
      </span>
      <Button size="sm" variant={owed ? 'primary' : 'secondary'} onClick={() => onOpenTab('checkins')}>{owed ? 'Reply' : 'Check-ins'}</Button>
    </Card>
  )
}

function ThisWeek({ scheduledWorkouts, workoutLogs, onOpenTab }) {
  const start = startOfWeekStr()
  const end = addDays(start, 6)
  const today = toLocalDateStr()
  const week = scheduledWorkouts
    .filter((sw) => sw.scheduled_date >= start && sw.scheduled_date <= end)
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
  const doneLog = (sw) => workoutLogs.find((l) => l.scheduled_workout_id === sw.id && l.completed) ?? null
  // Same count as the client's Train ring (a backdated, not done session doesn't count).
  const { scheduled: planned, done } = sessionsThisWeek(scheduledWorkouts, completedKeys(workoutLogs), today)
  const extra = workoutLogs.filter((l) => l.completed && !l.scheduled_workout_id && dayOf(l.logged_at) >= start && dayOf(l.logged_at) <= end).length
  const month = sessionsThisMonth(workoutLogs)

  const streak = weekStreak(workoutLogs)
  const todays = week.find((sw) => sw.scheduled_date === today && !doneLog(sw))
  const lastDone = workoutLogs.filter((l) => l.completed && l.logged_at).sort((a, b) => (a.logged_at < b.logged_at ? 1 : -1))[0]
  const lastName = lastDone ? scheduledWorkouts.find((x) => x.id === lastDone.scheduled_workout_id)?._displayName : null
  const line = [
    todays ? `${todays._displayName} is planned for today.` : null,
    lastDone ? `Last session: ${lastName && !isGenericName(lastName) ? `${lastName}, ` : ''}${relativeDay(dayOf(lastDone.logged_at)).toLowerCase()}.` : null,
    streak > 1 ? `${streak} weeks in a row.` : null,
    extra > 0 ? `Plus ${extra} unscheduled.` : null,
    `${month} ${month === 1 ? 'session' : 'sessions'} this month.`,
  ].filter(Boolean).join(' ')

  return (
    <div className="space-y-3 lg:space-y-4">
      {planned === 0 ? (
        // Nothing booked: a plain line, not an empty 0/0 ring.
        <Card className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-[14px] bg-surface-2 text-muted flex items-center justify-center shrink-0"><CalendarDays size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-ink">Nothing booked this week</span>
            <span className="block text-[13px] text-muted">{[extra > 0 ? `${extra} unscheduled ${extra === 1 ? 'session' : 'sessions'} done.` : null, `${month} ${month === 1 ? 'session' : 'sessions'} this month.`].filter(Boolean).join(' ')}</span>
          </span>
          <Button size="sm" variant="secondary" onClick={() => onOpenTab('calendar')}>Fill the calendar</Button>
        </Card>
      ) : (
      <Hero className="flex items-center gap-5">
        <Ring value={planned ? done / planned : 0} size={112} stroke={12} color="var(--on-hero)" track="var(--hero-track)" dot="var(--hero-dot)">
          <span className="font-display text-[36px] leading-none tabular-nums">{done}<span className="text-[18px] text-hero-muted">/{planned}</span></span>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[26px] leading-none">This week</p>
          <p className="text-[14px] leading-snug text-hero-muted mt-1.5">{line}</p>
          <span className="flex flex-wrap gap-2 mt-3">
            <button onClick={() => onOpenTab('calendar')} className="h-9 px-4 rounded-full bg-hero-chip text-[13px] font-bold hover:opacity-90">Calendar</button>
            <button onClick={() => onOpenTab('training')} className="h-9 px-4 rounded-full bg-hero-chip text-[13px] font-bold hover:opacity-90">Training</button>
          </span>
        </div>
      </Hero>
      )}
    </div>
  )
}


export function Weight({ weightLogs, onLogWeight }) {
  const [period, setPeriod] = useState('30')
  const [adding, setAdding] = useState(false)
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)

  // Same series as the client's Progress tab: one weigh-in per day, 7-day rolling average.
  const from = addDays(toLocalDateStr(), -parseInt(period))
  const series = weightSeries(weightLogs)
  const shown = series.filter((p) => p.date >= from)
  const last = series[series.length - 1] ?? null
  const shownAvg = shown.map((p) => p.avg)
  const latestAvg = shownAvg[shownAvg.length - 1]
  const change = shownAvg.length > 1 ? Math.round((shownAvg[shownAvg.length - 1] - shownAvg[0]) * 10) / 10 : null

  async function save() {
    setSaving(true)
    const ok = await onLogWeight(value)
    setSaving(false)
    if (ok) { setValue(''); setAdding(false) }
  }

  return (
    <Panel
      title="Weight"
      icon={Scale}
      action={!adding && <Button variant="soft" size="sm" onClick={() => setAdding(true)}><Plus size={16} /> Log</Button>}
    >
      {adding && (
        <div className="flex items-center gap-2 mb-4">
          <UnitInput unit="kg" step="0.1" min="20" max="500" placeholder="78.5" value={value} onChange={(e) => setValue(e.target.value)} className="flex-1" autoFocus />
          <Button onClick={save} disabled={saving || !value}>{saving ? 'Saving' : 'Save'}</Button>
          <Button variant="ghost" onClick={() => { setAdding(false); setValue('') }}>Cancel</Button>
        </div>
      )}
      {shown.length === 0 ? (
        last ? (
          <div className="py-2">
            <p className="font-display text-[32px] leading-none text-ink tabular-nums">{last.weight}<span className="font-sans text-sm font-semibold text-muted ml-1">kg</span></p>
            <p className="text-[13px] text-muted mt-1">Last weighed {formatDate(last.date, { day: 'numeric', month: 'short', year: 'numeric' })}. Nothing in this period.</p>
          </div>
        ) : (
          <p className="text-[15px] text-muted py-4">No weigh-ins yet.</p>
        )
      ) : (
        <>
          <div className="flex items-end justify-between gap-3 mb-3">
            <div>
              <p className="font-display text-[32px] leading-none text-ink tabular-nums">{latestAvg}<span className="font-sans text-sm font-semibold text-muted ml-1">kg</span></p>
              <p className="text-[13px] text-muted mt-1">7-day average{change !== null && change !== 0 ? ` · ${change < 0 ? 'down' : 'up'} ${Math.abs(change)} kg` : ''}</p>
            </div>
            <p className="text-[13px] text-muted text-right">Last weigh-in<br /><span className="text-ink font-semibold">{shown[shown.length - 1].weight} kg</span> · {formatDate(shown[shown.length - 1].date, { day: 'numeric', month: 'short' })}</p>
          </div>
          <LineChart
            height={110}
            series={[
              { values: shown.map((p) => p.weight), color: 'var(--faint)', dots: true, dotsOnly: true, dotSize: 5, dotOpacity: 0.7 },
              { values: shownAvg, color: 'var(--accent)', width: 3 },
            ]}
            labels={[formatDate(shown[0].date, { day: 'numeric', month: 'short' }), formatDate(shown[shown.length - 1].date, { day: 'numeric', month: 'short' })]}
          />
        </>
      )}
      <Segmented className="mt-4" value={period} onChange={setPeriod} options={PERIODS} />
    </Panel>
  )
}

function FoodToday({ foodLogs, waterLogs, targets, onOpenTab }) {
  const t = dayNutrition(foodLogs, waterLogs)
  const nothing = t.food.length === 0 && t.waterMl === 0
  const rows = [
    { label: 'Protein', v: t.protein, target: targets.protein, color: 'var(--protein)' },
    { label: 'Carbs', v: t.carbs, target: targets.carbs, color: 'var(--carbs)' },
    { label: 'Fats', v: t.fats, target: targets.fats, color: 'var(--fats)' },
  ]
  return (
    <Panel title="Food today" icon={Utensils} action={<Button variant="ghost" size="sm" onClick={() => onOpenTab('nutrition')}>Details</Button>}>
      {nothing ? (
        <p className="text-[15px] text-muted py-2">Nothing logged yet today.</p>
      ) : (
        <div className="flex items-center gap-4">
          <Ring value={targets.calories ? t.calories / targets.calories : 0} size={84} stroke={8} color="var(--kcal)">
            <span className="font-display text-xl leading-none text-ink tabular-nums">{t.calories}</span>
            <span className="text-[11px] text-muted">{targets.calories ? `of ${targets.calories}` : 'kcal'}</span>
          </Ring>
          <div className="flex-1 min-w-0 space-y-2.5">
            {rows.map((r) => (
              <div key={r.label}>
                <div className="flex justify-between text-[13px] mb-1">
                  <span className="text-muted">{r.label}</span>
                  <span className="text-ink font-semibold tabular-nums">{r.v}{r.target ? <span className="text-muted font-normal"> / {r.target} g</span> : ' g'}</span>
                </div>
                <Bar value={r.target ? r.v / r.target : 0} color={r.color} />
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex justify-between text-[13px] mt-4 pt-3 border-t border-line">
        <span className="text-muted">Water</span>
        <span className="text-ink font-semibold">{formatMl(t.waterMl)}<span className="text-muted font-normal"> / {formatMl(targets.water)}</span></span>
      </div>
    </Panel>
  )
}

// Last 7 days of daily check-ins: energy, sleep and soreness, plus the latest note.
export function Feeling({ dailyCheckins = [], client, onOpenDaily, compact = false }) {
  const today = toLocalDateStr()
  const days = lastDays(7, today)
  const byDay = Object.fromEntries(dailyCheckins.map((d) => [d.checkin_date, d]))
  const inWeek = days.filter((d) => byDay[d]).length
  const latestNote = dailyCheckins.find((d) => d.note?.trim())
  const flag = feelingFlag(dailyCheckins, today)
  const first = firstName(client.full_name)

  return (
    <Panel
      title={compact ? 'Daily check-ins' : "How they've been feeling"}
      icon={Activity}
      action={dailyCheckins.length > 0 && <Button variant="ghost" size="sm" onClick={onOpenDaily}>{compact ? 'See them' : 'All'}</Button>}
    >
      {dailyCheckins.length === 0 ? (
        <EmptyState
          title="No daily check-ins yet"
          body={client.user_id ? `${first} can log energy, sleep and soreness each day in the app.` : `${first} can check in daily once they set up their account.`}
        />
      ) : (
        <>
          {!compact && <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] gap-y-1.5 items-center" role="table" aria-label="Daily check-ins, last 7 days">
            <span role="columnheader" />
            {days.map((d) => (
              <span key={d} role="columnheader" className={`text-center text-[11px] font-bold ${d === today ? 'text-accent' : 'text-muted'}`}>
                {d === today ? 'Today' : formatDate(d, { weekday: 'short' }).slice(0, 2)}
              </span>
            ))}
            {DAILY_SCORES.map((s) => (
              <Fragment key={s.key}>
                <span role="rowheader" className="text-[13px] text-muted">{s.label}</span>
                {days.map((d) => {
                  const v = byDay[d]?.[s.key]
                  return (
                    <span key={d} role="cell" className="flex justify-center">
                      {v != null ? (
                        <span className={`w-8 h-8 rounded-full inline-flex items-center justify-center text-[13px] font-bold tabular-nums ${scoreTone(v, s.invert)}`} title={`${s.label} ${v}/5, ${formatDate(d, { weekday: 'long' })}`}>
                          {v}
                        </span>
                      ) : (
                        <span className="w-8 h-8 inline-flex items-center justify-center" aria-label="No check-in">
                          <span className="w-1.5 h-1.5 rounded-full bg-line-strong" />
                        </span>
                      )}
                    </span>
                  )
                })}
              </Fragment>
            ))}
          </div>}
          <p className={`text-[13px] text-muted ${compact ? '' : 'mt-2.5'}`}>
            {inWeek > 0 ? `Checked in ${inWeek} of the last 7 days` : `Last daily check-in ${relativeDay(dailyCheckins[0].checkin_date).toLowerCase()}`}{compact ? '' : ' · 1 low, 5 high'}
          </p>
          {flag && (
            <div className="mt-3 flex gap-2.5 rounded-[14px] bg-warn-soft px-3.5 py-3">
              <AlertCircle size={18} className="text-warn shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-warn">{flag}</p>
                <p className="text-[13px] text-ink">2 or lower on 3 of the last 4 days. Worth asking {first} how things are going.</p>
              </div>
            </div>
          )}
          {latestNote && (
            <div className="mt-3">
              <p className="text-xs font-bold text-muted mb-1">Latest note · {relativeDay(latestNote.checkin_date)}</p>
              <p className="text-[15px] text-ink leading-relaxed bg-surface-2 rounded-[14px] px-4 py-3 whitespace-pre-wrap">{latestNote.note}</p>
            </div>
          )}
        </>
      )}
    </Panel>
  )
}

// Everything they have done, newest first (the Timeline). It has no tab of its own, so the
// tab row fits a phone; this opens it.
function HistoryLink({ client, onOpenTab }) {
  return (
    <Card padded={false}>
      <button onClick={() => onOpenTab('timeline')} className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-surface-2 rounded-[inherit]">
        <span className="w-10 h-10 rounded-full bg-surface-2 text-ink flex items-center justify-center shrink-0"><History size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold text-ink">Full history</span>
          <span className="block text-[13px] text-muted">Every session, check-in, message and weigh-in from {firstName(client.full_name)}</span>
        </span>
        <ChevronRight size={18} className="text-muted shrink-0" />
      </button>
    </Card>
  )
}

// A client with nothing logged yet: one card saying what will show up, instead of a stack
// of empty panels (check-ins, daily check-ins, weight, food).
function WaitingCard({ client }) {
  const first = firstName(client.full_name)
  return (
    <Card>
      <p className="text-[15px] font-bold text-ink">Waiting on {first}</p>
      <p className="text-[14px] text-muted mt-1">
        {client.user_id
          ? `Weekly and daily check-ins, weigh-ins, food and finished sessions show here as ${first} logs them in the app.`
          : `Once ${first} is on the app, their check-ins, weigh-ins and food show here. Sessions you log for them show straight away.`}
      </p>
    </Card>
  )
}

/* How the client is today, from this morning's daily check-in: the same Ready score and
   tip they see, the three scores, sore spots and their note. Only on a day they checked in. */
function ReadyToday({ dailyCheckins, client }) {
  const today = toLocalDateStr()
  const d = dailyCheckinFor(dailyCheckins, today)
  const ready = readiness(d)
  if (!ready) return null
  return (
    <Hero className="space-y-3.5">
      <div className="flex items-center gap-4">
        <Ring value={ready.score / 100} size={84} stroke={9} color="var(--on-hero)" track="var(--hero-track)" dot="var(--hero-dot)">
          <span className="font-display text-[28px] leading-none tabular-nums">{ready.score}</span>
        </Ring>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-hero-muted">{firstName(client.full_name)} today</p>
          <p className="font-display text-[22px] leading-[1.1] mt-0.5">{ready.title}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {DAILY_SCALES.map((sc) => (
          <span key={sc.key} className="inline-flex items-center h-8 px-3 rounded-full text-[13px] font-semibold" style={{ backgroundColor: 'var(--hero-chip)' }}>{sc.label} {d[sc.key]} of 5</span>
        ))}
        {d.sore_spots?.map((sp) => (
          <span key={sp} className="inline-flex items-center h-8 px-3 rounded-full text-[13px] font-bold bg-tan text-on-tan">Sore: {sp.toLowerCase()}</span>
        ))}
      </div>
      {d.note?.trim() && <p className="text-[14px] text-hero-muted">"{d.note.trim()}"</p>}
    </Hero>
  )
}

export default function OverviewTab(props) {
  const fresh = !props.checkins?.length && !props.dailyCheckins?.length && !props.weightLogs?.length && !props.foodLogs?.length && !props.workoutLogs?.some((l) => l.completed)
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-3 lg:gap-4 items-start">
      <div className="space-y-3 lg:space-y-4 min-w-0">
        <ReadyToday dailyCheckins={props.dailyCheckins} client={props.client} />
        {fresh ? <WaitingCard client={props.client} /> : <LatestCheckin {...props} />}
        <ThisWeek {...props} />
        <HabitsPanel {...props} />
        <CoachNotes {...props} />
        <PhotosPanel {...props} />
        <HistoryLink {...props} />
      </div>
      <div className="space-y-3 lg:space-y-4 min-w-0">
        <InjuriesPanel {...props} />
        <StartingAnswers clientId={props.client.id} />
        <CheckinTasks client={props.client} coachId={props.client.pt_id} />
        {!fresh && (props.client.user_id || props.dailyCheckins?.length > 0) && <Feeling {...props} compact />}
        <Weight {...props} />
        <Measurements clientId={props.client.id} variant="coach" name={firstName(props.client.full_name)} />
        {!fresh && (props.client.user_id || props.foodLogs?.length > 0) && <FoodToday {...props} />}
      </div>
    </div>
  )
}

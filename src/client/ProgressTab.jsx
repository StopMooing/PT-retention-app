// Progress, in three tabs: Body (weight, measurements, photos), Strength (milestones, best
// lifts) and History (sessions, weekly check-ins). Above them, the week recap on Sunday and
// Monday, and a milestone earned in the last week (both moved here from Home).
// Everything comes from data the app already saves. Empty sections are hidden.
import { useState, useRef } from 'react'
import { ChevronDown, ChevronRight, X, Camera, MessageCircle, Trash2, Columns2 } from 'lucide-react'
import PhotoCompare from '../lib/PhotoCompare'
import { supabase } from '../supabase'
import { Card, Button, SectionLabel, PhotoViewer, Hero, Segmented, Ring } from '../ui'
import { photoPath, usePhotoUrls, PHOTO_BUCKET } from '../lib/photos'
import { toLocalDateStr, addDays, formatShortDate, parseDay } from './dates'
import {
  weightOverview, WEIGHT_RANGE_DAYS, weightForDay, plural, liftBests, liftShown, fmtKg, milestones, recentMilestone, weekRecap, nextSession,
  readiness, dailyCheckinFor, weekLoad, sessionsThisWeek,
} from './metrics'
import DailyCheckinSheet from './DailyCheckinSheet'
import { MilestonesRow, MilestoneCard, WeekRecapCard } from './Milestones'
import LiftChartSheet from './LiftChart'
import WeightChart from './WeightChart'
import SessionsList from './SessionsList'
import Measurements from '../lib/Measurements'
import { answersOf } from '../lib/checkinQuestions'

function WeightCard({ client, weightLogs, setWeightLogs }) {
  const [period, setPeriod] = useState(String(WEIGHT_RANGE_DAYS))
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [error, setError] = useState(null)
  const today = toLocalDateStr()
  // Weigh-ins can be logged for an earlier day (forgot yesterday), up to 30 days back.
  const [logDate, setLogDate] = useState(today)
  const [pickDay, setPickDay] = useState(false)

  const wo = weightOverview(weightLogs, today, period === 'all' ? null : parseInt(period, 10))
  const all = wo?.all ?? []
  const series = wo?.series ?? []
  const current = wo ? wo.latest.weight : null
  const avg = wo?.avg ?? null
  const todayEntry = weightForDay(weightLogs, today)

  // One weigh-in a day: if the client already logged today, update that row instead of
  // adding a second one. A row the coach logged is left alone (a new row wins as latest).
  async function handleLogWeight() {
    const w = parseFloat(input)
    if (!w || w <= 0 || w > 500) { setError('Enter your weight in kg, for example 72.5.'); return }
    setSaving(true)
    setError(null)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const mine = weightLogs
        .filter((x) => x.logged_date === logDate && x.logged_by === user.id)
        .sort((a, b) => (String(a.created_at ?? '') < String(b.created_at ?? '') ? 1 : -1))[0]
      const cols = 'id, weight_kg, logged_date, logged_by, created_at'
      const { data, error: err } = mine
        ? await supabase.from('body_weight_logs').update({ weight_kg: w }).eq('id', mine.id).select(cols).single()
        : await supabase.from('body_weight_logs').insert({ client_id: client.id, logged_by: user.id, weight_kg: w, logged_date: logDate }).select(cols).single()
      if (err) throw err
      setWeightLogs((prev) => (mine ? prev.map((x) => (x.id === mine.id ? { ...x, ...data } : x)) : [data, ...prev]).sort((a, b) => (a.logged_date < b.logged_date ? 1 : -1)))
      setInput('')
      setUpdating(false)
      setLogDate(today)
      setPickDay(false)
    } catch (e) {
      console.error('Log weight error:', e)
      setError("Couldn't save your weight. Try again.")
    } finally { setSaving(false) }
  }

  async function handleDeleteWeight(id) {
    if (!window.confirm("Delete this weigh-in? You can't undo this.")) return
    setError(null)
    try {
      const { data, error: err } = await supabase.from('body_weight_logs').delete().eq('id', id).select('id')
      if (err || !data?.length) throw err ?? new Error('no row deleted')
      setWeightLogs((prev) => prev.filter((w) => w.id !== id))
    } catch (e) {
      console.error('Delete weight error:', e)
      setError("Couldn't delete that weigh-in. Try again.")
    }
  }

  const first = series[0]
  const change = wo?.change ?? 0
  const PERIODS = [{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: 'all', label: 'All' }]

  return (
    <section className="space-y-3">
      {current !== null && (
        <Hero>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-hero-muted">{avg !== null ? 'Body weight, 7 day average' : 'Body weight'}</p>
              <p className="font-display text-[48px] leading-none tabular-nums mt-1">{fmtKg(avg ?? current)}<span className="text-[20px]"> kg</span></p>
              {wo && (() => {
                const d = wo.latest.date
                const when = d === today ? 'today' : d === addDays(today, -1) ? 'yesterday' : formatShortDate(d)
                return <p className="text-[13px] text-hero-muted mt-1.5 tabular-nums">{avg !== null ? `Latest ${fmtKg(wo.latest.weight)} kg, ${when}` : `Weighed in ${when}`}</p>
              })()}
            </div>
            {change !== 0 && (
              <p className="text-[13px] font-semibold text-right text-hero-muted mb-1.5">
                {change < 0 ? 'Down' : 'Up'} {fmtKg(Math.abs(change))} kg<br />since {formatShortDate(first.date)}
              </p>
            )}
          </div>
          {all.length >= 2 && (
            <>
              <div className="flex gap-1.5 mt-3" role="radiogroup" aria-label="Range">
                {PERIODS.map((o) => (
                  <button key={o.value} role="radio" aria-checked={period === o.value} onClick={() => setPeriod(o.value)} className={`h-8 px-3 rounded-full text-[13px] font-semibold ${period === o.value ? 'bg-on-hero text-hero' : 'bg-hero-chip'}`}>{o.label}</button>
                ))}
              </div>
              <div className="mt-2">
                {series.length >= 2 ? <WeightChart series={series} onHero /> : <p className="text-[13px] text-hero-muted py-3">Only one weigh-in here. Try a longer range.</p>}
              </div>
            </>
          )}
        </Hero>
      )}
      <Card padded={false}>
        <div className="p-4 space-y-3">
          {current === null && <p className="text-[15px] font-semibold text-ink">Body weight</p>}
          {todayEntry && !updating && !pickDay ? (
            <div className="flex items-center gap-2 text-[15px]">
              <span className="text-ink">Logged <b>{todayEntry.weight_kg} kg</b> today.</span>
              <button onClick={() => { setInput(String(todayEntry.weight_kg)); setUpdating(true) }} className="text-ink underline underline-offset-2 font-semibold ml-auto">Update</button>
            </div>
          ) : (
            <>
            {pickDay && (
              <label className="flex items-center gap-2 text-[15px] text-ink">
                <span className="font-semibold">Day</span>
                <input
                  type="date" value={logDate} min={addDays(today, -30)} max={today}
                  onChange={(e) => { const d = e.target.value; if (d && d <= today && d >= addDays(today, -30)) { setLogDate(d); const had = weightForDay(weightLogs, d); setInput(had ? String(had.weight_kg) : '') } }}
                  className="h-10 px-3 rounded-[12px] border border-line-strong bg-surface text-ink outline-none focus:border-accent"
                />
              </label>
            )}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text" inputMode="decimal" placeholder={logDate === today ? "Today's weight" : `Weight on ${formatShortDate(logDate)}`}
                  value={input} onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleLogWeight() }}
                  className="w-full h-12 pl-4 pr-10 rounded-[14px] border border-line-strong bg-surface text-ink placeholder:text-faint outline-none focus:border-accent tabular-nums"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted text-sm">kg</span>
              </div>
              <Button onClick={handleLogWeight} disabled={saving || !input}>{saving ? 'Saving' : weightForDay(weightLogs, logDate) ? 'Update' : 'Log'}</Button>
            </div>
            </>
          )}
          {!pickDay ? (
            <button onClick={() => { setPickDay(true); setLogDate(addDays(today, -1)); const had = weightForDay(weightLogs, addDays(today, -1)); setInput(had ? String(had.weight_kg) : '') }} className="text-[13px] font-semibold text-muted underline underline-offset-2">
              Missed a day? Log an earlier weigh-in
            </button>
          ) : (
            <button onClick={() => { setPickDay(false); setLogDate(today); setInput('') }} className="text-[13px] font-semibold text-muted underline underline-offset-2">Back to today</button>
          )}
          {error && <p role="alert" className="text-[13px] font-semibold text-bad">{error}</p>}
        </div>

        {weightLogs.length > 0 && (
          <div className="border-t border-line">
            <button onClick={() => setShowHistory((v) => !v)} className="w-full flex items-center justify-between px-4 py-3 text-[15px] font-bold text-ink">
              <span>All weigh-ins <span className="text-muted font-semibold">({weightLogs.length})</span></span>
              <ChevronDown size={18} className={`text-muted transition-transform ${showHistory ? 'rotate-180' : ''}`} />
            </button>
            {showHistory && (
              <div className="divide-y divide-line max-h-80 overflow-y-auto border-t border-line">
                {weightLogs.map((w) => (
                  <div key={w.id} className="flex items-center gap-3 pl-4 pr-2 py-2">
                    <span className="flex-1 text-[15px] text-muted">{parseDay(w.logged_date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    <span className="text-[15px] font-bold text-ink tabular-nums">{w.weight_kg} kg</span>
                    {/* The client can remove their own weigh-ins; ones the coach logged stay. */}
                    {w.logged_by === client.user_id ? (
                      <button onClick={() => handleDeleteWeight(w.id)} aria-label="Delete weigh-in" className="w-10 h-10 rounded-full flex items-center justify-center text-faint hover:text-bad hover:bg-surface-2">
                        <X size={16} />
                      </button>
                    ) : (
                      <span className="w-10 text-center text-[11px] font-bold text-muted">Coach</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
    </section>
  )
}

const photoDate = (p, opts) => (p.taken_date ? parseDay(p.taken_date).toLocaleDateString('en-AU', opts) : '')

function PhotosCard({ client, progressPhotos, setProgressPhotos }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(null) // the photo row being viewed
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [viewError, setViewError] = useState(null)
  const [comparing, setComparing] = useState(false)
  const urls = usePhotoUrls(progressPhotos)

  // Stores the bare storage path, never a public link: the bucket is private.
  async function handleUpload(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !client) return
    setUploading(true)
    setError(null)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
      const path = `${user.id}/progress/${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, { upsert: false })
      if (uploadError) throw uploadError
      const { data, error: rowError } = await supabase.from('progress_photos').insert({ client_id: client.id, photo_url: path, taken_date: toLocalDateStr() }).select().single()
      if (rowError) {
        await supabase.storage.from(PHOTO_BUCKET).remove([path])
        throw rowError
      }
      setProgressPhotos((prev) => [data, ...prev])
    } catch (err) {
      console.error('Photo upload error:', err)
      setError("Couldn't upload that photo. Check your signal and try again.")
    } finally { setUploading(false) }
  }

  function view(p) {
    setOpen(p)
    setConfirmDelete(false)
    setViewError(null)
  }

  // The file first, then the row, so a row never points at a file that has gone.
  async function handleDelete() {
    if (!open) return
    setDeleting(true)
    setViewError(null)
    try {
      const path = photoPath(open.photo_url)
      if (path) {
        const { error: rmError } = await supabase.storage.from(PHOTO_BUCKET).remove([path])
        if (rmError) throw rmError
      }
      const { error: rowError } = await supabase.from('progress_photos').delete().eq('id', open.id)
      if (rowError) throw rowError
      setProgressPhotos((prev) => prev.filter((p) => p.id !== open.id))
      setOpen(null)
    } catch (err) {
      console.error('Photo delete error:', err)
      setViewError("Couldn't delete that photo. Try again.")
    } finally { setDeleting(false) }
  }

  return (
    <section>
      <SectionLabel action={
        <span className="flex gap-2">
          {progressPhotos.length > 1 && <Button variant="ghost" size="sm" onClick={() => setComparing(true)}><Columns2 size={16} /> Compare</Button>}
          <Button variant="soft" size="sm" onClick={() => inputRef.current?.click()} disabled={uploading}><Camera size={16} /> {uploading ? 'Uploading' : 'Add'}</Button>
        </span>
      }>
        Progress photos
      </SectionLabel>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
      {error && <p role="alert" className="text-[13px] font-semibold text-bad px-1 mb-2.5">{error}</p>}
      {progressPhotos.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5">
          {progressPhotos.map((p) => (
            <button key={p.id} onClick={() => view(p)} aria-label={`View photo from ${photoDate(p, { day: 'numeric', month: 'long' })}`} className="relative aspect-[3/4] rounded-[14px] overflow-hidden bg-surface-2">
              {urls[p.id] && <img src={urls[p.id]} alt="" className="w-full h-full object-cover" />}
              {p.taken_date && (
                <span className="absolute bottom-1.5 left-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.45)', color: 'rgba(255,255,255,0.95)' }}>
                  {photoDate(p, { day: 'numeric', month: 'short' })}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {comparing && <PhotoCompare photos={progressPhotos} urls={urls} onClose={() => setComparing(false)} />}
      {open && (
        <PhotoViewer
          src={urls[open.id]}
          caption={photoDate(open, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
          onClose={() => setOpen(null)}
          footer={
            <div className="space-y-2.5">
              {viewError && <p role="alert" className="text-[13px] font-semibold text-center text-bad bg-bad-soft rounded-full px-4 py-2">{viewError}</p>}
              {confirmDelete ? (
                <>
                  <p className="text-[15px] text-center">Delete this photo? You can't undo this.</p>
                  <div className="flex gap-2.5">
                    <Button variant="secondary" size="lg" className="flex-1" onClick={() => setConfirmDelete(false)} disabled={deleting}>Keep it</Button>
                    <Button variant="danger" size="lg" className="flex-1" onClick={handleDelete} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete'}</Button>
                  </div>
                </>
              ) : (
                <Button variant="secondary" size="lg" block onClick={() => setConfirmDelete(true)}><Trash2 size={18} /> Delete photo</Button>
              )}
            </div>
          }
        />
      )}
    </section>
  )
}

/* Today, from the daily check-in: the Ready score with its tip, the three scores and kilos
   moved this week, and any sore spots. Until today's check-in is done: the check-in. */
function BodyToday({ daily, ready, weekKg, week, onCheckIn }) {
  if (!ready) {
    return (
      <Card className="flex items-center gap-3">
        <span className="flex-1 min-w-0">
          <span className="block text-[17px] font-bold text-ink">How are you today?</span>
          <span className="block text-[13px] text-muted mt-0.5">Three quick taps for today's Ready score.</span>
        </span>
        <Button size="sm" onClick={onCheckIn}>Check in</Button>
      </Card>
    )
  }
  const word = (v, low) => (low ? (v <= 2 ? 'Light' : v <= 3 ? 'Some' : 'Sore') : v <= 2 ? 'Low' : v <= 3 ? 'Okay' : 'Good')
  const tiles = [
    { k: 'Sleep', v: daily.sleep, of: 'of 5', note: word(daily.sleep) },
    { k: 'Energy', v: daily.energy, of: 'of 5', note: word(daily.energy) },
    { k: 'Soreness', v: daily.soreness, of: 'of 5', note: word(daily.soreness, true) },
    // Sessions read exactly as on Home ("1 of 3 done"); kilos moved are in Training load below.
    week.scheduled > 0
      ? { k: 'Sessions', v: Math.min(week.done, week.scheduled), of: `of ${week.scheduled} done`, note: 'This week' }
      : { k: 'This week', v: weekKg.toLocaleString('en-AU'), of: 'kg moved', note: '' },
  ]
  return (
    <Card className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-muted">
            Ready to train <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-tan text-on-tan text-[12px] font-bold">{ready.title.replace(/\.$/, '').split('.')[0]}</span>
          </p>
          <p className="mt-1.5 leading-none"><span className="font-display text-[64px] text-ink tabular-nums">{ready.score}</span><span className="text-[16px] text-muted"> / 100</span></p>
        </div>
        <span className="max-sm:hidden"><Ring value={ready.score / 100} size={84} stroke={9}><span className="font-display text-[24px] text-ink">{ready.score}</span></Ring></span>
      </div>
      <p className="text-[15px] text-muted">{ready.tip}</p>
      <div className="grid grid-cols-2 gap-2.5">
        {tiles.map((t) => (
          <div key={t.k} className="rounded-[16px] bg-surface-2 px-3.5 py-3">
            <p className="flex items-baseline justify-between gap-2 text-[13px] text-muted"><span>{t.k}</span><span className="text-[12px] text-faint">{t.note}</span></p>
            <p className="mt-1 leading-none"><span className="font-display text-[28px] text-ink tabular-nums">{t.v}</span><span className="text-[13px] text-muted"> {t.of}</span></p>
          </div>
        ))}
      </div>
      <button type="button" onClick={onCheckIn} className="w-full flex flex-wrap items-center gap-1.5 rounded-[16px] bg-surface-2 px-3.5 py-3 text-left hover:brightness-95 transition">
        <span className="text-[13px] font-bold text-ink mr-1">Anything sore?</span>
        {daily.sore_spots?.length
          ? daily.sore_spots.map((sp) => <span key={sp} className="inline-flex items-center h-7 px-2.5 rounded-full bg-warn-soft text-warn text-[12px] font-bold">{sp}</span>)
          : <span className="inline-flex items-center h-7 px-2.5 rounded-full bg-accent text-on-accent text-[12px] font-bold">All clear</span>}
        <span className="ml-auto text-[12px] text-muted">Change</span>
      </button>
    </Card>
  )
}

/* Kilos moved each day this week, against last week. Before the week's first session (a
   Monday, say) there is nothing to chart yet: last week's total and a line about the new
   week, never an empty chart or a big 0. */
function LoadCard({ load, today }) {
  if (load.total === 0 && load.lastTotal === 0) return null
  if (load.total === 0) {
    return (
      <Hero>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[15px] font-bold">Training load</p>
          <p className="text-[13px] text-hero-muted">Last week</p>
        </div>
        <p className="mt-2 leading-none"><span className="font-display text-[44px] tabular-nums">{load.lastTotal.toLocaleString('en-AU')}</span><span className="text-[14px] text-hero-muted"> kg over {plural(load.lastSessions, 'session')}</span></p>
        <p className="text-[14px] text-hero-muted mt-2">A new week. Your first session starts this week's count.</p>
      </Hero>
    )
  }
  const max = Math.max(1, ...load.days.map((d) => d.kg))
  const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`)
  return (
    <Hero>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-bold">Training load</p>
        <p className="text-[13px] text-hero-muted">This week</p>
      </div>
      <p className="mt-2 leading-none"><span className="font-display text-[44px] tabular-nums">{load.total.toLocaleString('en-AU')}</span><span className="text-[14px] text-hero-muted"> kg</span></p>
      {load.lastTotal > 0 && <p className="text-[13px] text-hero-muted mt-1.5">Last week {load.lastTotal.toLocaleString('en-AU')} kg over {plural(load.lastSessions, 'session')}.</p>}
      <div className="mt-4 grid grid-cols-7 gap-1.5 items-end h-[120px]" role="img" aria-label={load.days.map((d, i) => `${letters[i]} ${d.kg} kg`).join(', ')}>
        {load.days.map((d, i) => (
          <div key={d.date} className="flex flex-col items-center justify-end h-full gap-1">
            {d.kg > 0 && <span className="text-[10px] font-semibold tabular-nums">{fmt(d.kg)}</span>}
            <span className="w-full rounded-[6px]" style={{ height: d.kg > 0 ? `${Math.max(8, (d.kg / max) * 80)}px` : '4px', backgroundColor: d.kg > 0 ? 'var(--tan)' : 'var(--hero-track)' }} />
            <span className={`text-[11px] ${d.date === today ? 'font-bold text-on-hero' : 'text-hero-muted'}`}>{letters[i]}</span>
          </div>
        ))}
      </div>
    </Hero>
  )
}

const VIEWS = [{ value: 'body', label: 'Body' }, { value: 'strength', label: 'Strength' }, { value: 'history', label: 'History' }]

export default function ProgressTab({ client, weightLogs, setWeightLogs, workoutLogs, checkins, strength, progressPhotos, setProgressPhotos, scheduledWorkouts, completedIds, dailyCheckins = [], setDailyCheckins, foodLogs = [], showToast }) {
  const [view, setView] = useState('body')
  const [dailyOpen, setDailyOpen] = useState(false)
  const [showAllLifts, setShowAllLifts] = useState(false)
  const [chartLift, setChartLift] = useState(null)
  const [showAllCheckins, setShowAllCheckins] = useState(false)
  const lifts = liftBests(strength.heavySets, strength.personalBests)
  const shownLifts = showAllLifts ? lifts : lifts.slice(0, 6)
  const shownCheckins = showAllCheckins ? checkins : checkins.slice(0, 4)
  const today = toLocalDateStr()
  const ms = milestones({ workoutLogs, checkins, today })
  const newMilestone = recentMilestone(ms, 7, today)
  const recap = weekRecap({ workoutLogs, personalBests: strength.personalBests, dailyCheckins, foodLogs, today })
  const next = nextSession(scheduledWorkouts, completedIds, today)
  const todaysDaily = dailyCheckinFor(dailyCheckins, today)
  const ready = readiness(todaysDaily)
  const load = weekLoad(workoutLogs, today)
  // Same count and wording as Home's This week card.
  const week = sessionsThisWeek(scheduledWorkouts, completedIds, today)

  return (
    <div className="px-4 md:px-8 pt-[max(env(safe-area-inset-top),24px)] md:pt-10 space-y-5">
      <h1 className="font-display text-[40px] md:text-[48px] leading-none text-ink px-1">Progress</h1>

      {/* Phones: one column in this order. Desktop: today and the views on the left; load,
          the week recap and milestones on the right. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start">
      <div className="contents lg:flex lg:flex-col lg:gap-5 lg:col-span-8 min-w-0">
      <div className="order-1 lg:order-none">
        <BodyToday daily={todaysDaily} ready={ready} weekKg={load.total} week={week} onCheckIn={() => setDailyOpen(true)} />
      </div>

      <div className="order-5 lg:order-none space-y-5">
      <Segmented value={view} onChange={setView} options={VIEWS} />

      {view === 'body' && (
        <>
          <WeightCard client={client} weightLogs={weightLogs} setWeightLogs={setWeightLogs} />
          <Measurements clientId={client.id} variant="client" />
          <PhotosCard client={client} progressPhotos={progressPhotos} setProgressPhotos={setProgressPhotos} />
        </>
      )}

      {view === 'strength' && <MilestonesRow ms={ms} />}
      {view === 'strength' && !newMilestone && <MilestoneCard ms={ms} />}

      {view === 'strength' && lifts.length === 0 && (
        <Card><p className="text-[15px] text-muted">Your best lifts show here after your first logged session with weights.</p></Card>
      )}

      {view === 'strength' && lifts.length > 0 && (
        <section>
          <Card padded={false} className="px-4 py-1.5">
            <p className="text-[13px] font-semibold text-muted pt-2.5 pb-1">Best lifts</p>
            {shownLifts.map((l) => {
              const { kg: top, est } = liftShown(l)
              return (
                <button key={l.exerciseId} onClick={() => setChartLift(l)} className="w-full text-left flex items-center gap-2.5 py-2.5 border-t border-line">
                  <span className="flex-1 min-w-0 text-[15px] font-semibold text-ink truncate">{l.name}</span>
                  <span className="text-right shrink-0">
                    <span className="block font-display text-[22px] leading-none text-ink tabular-nums">{top > 0 ? fmtKg(top) : ''}<span className="text-[13px]"> kg</span></span>
                    <span className="block text-[11px] font-semibold text-muted mt-0.5">{est ? 'est. max' : 'heaviest'}</span>
                  </span>
                  <ChevronRight size={16} className="text-faint shrink-0" />
                </button>
              )
            })}
            {lifts.some((l) => l.e1rm > 0) && <p className="text-[12px] text-faint pb-2.5">Est. max: the most you could lift once, worked out from your sets. Tap a lift to see it over time.</p>}
          </Card>
          {lifts.length > 6 && (
            <button onClick={() => setShowAllLifts((v) => !v)} className="w-full text-center text-[13px] font-semibold text-ink underline underline-offset-2 pt-2.5">
              {showAllLifts ? 'Show fewer' : `Show all ${plural(lifts.length, 'lift')}`}
            </button>
          )}
        </section>
      )}

      <LiftChartSheet clientId={client.id} lift={chartLift} onClose={() => setChartLift(null)} />

      {view === 'history' && <SessionsList client={client} />}

      {view === 'history' && checkins.length > 0 && (
        <section>
          <SectionLabel>Weekly check-ins</SectionLabel>
          <div className="space-y-3">
            {shownCheckins.map((c) => (
              <Card key={c.id} className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[15px] font-bold text-ink">{formatShortDate(toLocalDateStr(new Date(c.submitted_at)))}</p>
                  <p className="text-[13px] text-muted tabular-nums">Training {c.training_score}/5 · Energy {c.energy_score}/5</p>
                </div>
                {(c.blocker || c.notes) && <p className="text-[15px] text-muted whitespace-pre-wrap">{c.blocker || c.notes}</p>}
                {answersOf(c).map((x, i) => (
                  <p key={i} className="text-[14px] text-muted"><span className="font-semibold text-ink">{x.q}</span> {x.kind === 'scale' ? `${x.a}/5` : x.a}</p>
                ))}
                {c.coach_reply && (
                  <div className="rounded-[16px] bg-accent-soft px-3.5 py-3 flex gap-2.5">
                    <MessageCircle size={17} className="text-accent shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-accent">Your coach</p>
                      <p className="text-[15px] text-ink whitespace-pre-wrap leading-relaxed">{c.coach_reply}</p>
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>
          {checkins.length > 4 && (
            <button onClick={() => setShowAllCheckins((v) => !v)} className="w-full text-center text-[13px] font-bold text-accent pt-2.5">
              {showAllCheckins ? 'Show fewer' : `Show all ${plural(checkins.length, 'weekly check-in')}`}
            </button>
          )}
        </section>
      )}
      </div>
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-5 lg:col-span-4 min-w-0">
        <div className="order-2 lg:order-none empty:hidden"><LoadCard load={load} today={today} /></div>
        <div className="order-3 lg:order-none empty:hidden"><WeekRecapCard recap={recap} next={next} /></div>
        {newMilestone && <div className="order-4 lg:order-none"><MilestoneCard ms={ms} recent={newMilestone} /></div>}
      </div>
      </div>

      <DailyCheckinSheet
        open={dailyOpen}
        onClose={() => setDailyOpen(false)}
        client={client}
        existing={todaysDaily}
        onSaved={(row) => {
          setDailyCheckins?.((prev) => [row, ...prev.filter((d) => d.checkin_date !== row.checkin_date)])
          setDailyOpen(false)
          showToast?.(todaysDaily ? 'Updated for today' : 'Nice one. Logged for today.')
        }}
      />
    </div>
  )
}

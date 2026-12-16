// Strength over time for one lift: the best estimated one rep max on each day it was
// trained (strengthSeries in metrics.js), as a line. Tap a point for that day's best set.
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { Sheet } from '../ui'
import { parseDay, formatShortDate } from './dates'
import { strengthSeries, fmtKg, fmtEstMax, estMaxKg, liftShown, plural } from './metrics'

const W = 340
const H = 170
const PAD = { top: 14, right: 40, bottom: 24, left: 6 }

function Chart({ series }) {
  const [picked, setPicked] = useState(null)
  const t0 = parseDay(series[0].date).getTime()
  const span = Math.max(1, parseDay(series[series.length - 1].date).getTime() - t0)
  const vals = series.map((p) => p.e1rm)
  const lo = Math.floor(Math.min(...vals) * 0.95)
  const hi = Math.ceil(Math.max(...vals) * 1.03)
  const x = (d) => PAD.left + ((parseDay(d).getTime() - t0) / span) * (W - PAD.left - PAD.right)
  const y = (v) => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.top - PAD.bottom)
  const line = series.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.e1rm).toFixed(1)}`).join(' ')
  const label = (d) => parseDay(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
  const sel = picked !== null ? series[picked] : null
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Estimated one rep max over time">
        {[hi, (hi + lo) / 2, lo].map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={W - PAD.right + 6} y={y(t) + 4} fontSize="11" fill="var(--muted)">{Math.round(t)}</text>
          </g>
        ))}
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {series.map((p, i) => (
          <circle key={p.date} cx={x(p.date)} cy={y(p.e1rm)} r={picked === i ? 5 : 3.5} fill={picked === i ? 'var(--ink)' : 'var(--accent)'} />
        ))}
        {series.map((p, i) => (
          <circle key={`hit${p.date}`} cx={x(p.date)} cy={y(p.e1rm)} r="12" fill="transparent" onClick={() => setPicked(picked === i ? null : i)} style={{ cursor: 'pointer' }} />
        ))}
        <text x={PAD.left} y={H - 6} fontSize="11" fill="var(--muted)">{label(series[0].date)}</text>
        <text x={W - PAD.right} y={H - 6} fontSize="11" fill="var(--muted)" textAnchor="end">{label(series[series.length - 1].date)}</text>
      </svg>
      <p className="text-[13px] text-muted mt-1 min-h-[20px]">
        {sel
          ? <><span className="font-bold text-ink">{formatShortDate(sel.date)}:</span> {fmtKg(sel.weight)} kg for {plural(sel.reps, 'rep')}, about {fmtEstMax(sel.e1rm)} kg for one</>
          : 'Tap a point to see that day’s best set.'}
      </p>
    </div>
  )
}

function Body({ clientId, lift }) {
  const [series, setSeries] = useState(null)
  useEffect(() => {
    let live = true
    supabase.from('workout_set_logs')
      .select('weight_kg, reps_completed, logged_at')
      .eq('client_id', clientId).eq('exercise_id', lift.exerciseId).gt('weight_kg', 0)
      .order('logged_at', { ascending: true }).limit(1000)
      .then(({ data, error }) => {
        if (!live) return
        if (error) console.error('Lift history load error:', error)
        setSeries(strengthSeries(data ?? []))
      })
    return () => { live = false }
  }, [clientId, lift.exerciseId])

  if (series === null) return <div className="h-[200px]" />
  if (series.length < 2) {
    return <p className="text-[15px] text-muted py-2">Log this lift on another day and your progress line starts here.</p>
  }
  const first = series[0]
  const last = series[series.length - 1]
  // The headline is the number on the Best lifts list (liftShown), so the two always agree.
  const shown = liftShown(lift)
  // "Since" only when this chart's own best is the same number, so the two can't contradict.
  const chartBest = Math.max(...series.map((p) => estMaxKg(p.e1rm)))
  const up = shown.est && chartBest === shown.kg ? shown.kg - estMaxKg(first.e1rm) : 0
  return (
    <div className="space-y-4">
      <div className="flex gap-6">
        <div>
          <p className="text-[13px] font-semibold text-muted">{shown.est ? 'Best, est. max' : 'Heaviest'}</p>
          <p className="font-display text-[30px] leading-none text-ink tabular-nums">{fmtKg(shown.kg)}<span className="font-sans text-[13px] font-bold"> kg</span></p>
        </div>
        {up > 0 && (
          <div>
            <p className="text-[13px] font-semibold text-muted">Since {formatShortDate(first.date)}</p>
            <p className="font-display text-[30px] leading-none text-accent tabular-nums">+{fmtKg(up)}<span className="font-sans text-[13px] font-bold"> kg</span></p>
          </div>
        )}
      </div>
      <Chart series={series} />
      <p className="text-[12px] text-faint">Estimated one rep max from your best set each day. {plural(series.length, 'session')} logged, last on {formatShortDate(last.date)}.</p>
    </div>
  )
}

// lift: a Best lifts row ({ exerciseId, name, e1rm, bestKg }) or null.
export default function LiftChartSheet({ clientId, lift, onClose }) {
  return (
    <Sheet open={!!lift} onClose={onClose} title={lift?.name || ''}>
      {lift && <Body key={lift.exerciseId} clientId={clientId} lift={lift} />}
    </Sheet>
  )
}

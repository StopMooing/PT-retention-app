// Warm-up sets and plate maths for one exercise, opened from the logging screen. The
// working weight starts as the set's weight (typed, planned or last time) and can be
// changed here. Plates only show for bar lifts. Numbers come from src/lib/plates.js.
import { useState } from 'react'
import { Sheet, Segmented } from '../ui'
import { platesFor, warmupSets, usesPlates, BAR_OPTIONS } from '../lib/plates'
import { fmtKg } from './metrics'

const BAR_KEY = 'unfnshd-bar-kg'
function readBar() {
  try { return BAR_OPTIONS.includes(Number(localStorage.getItem(BAR_KEY))) ? Number(localStorage.getItem(BAR_KEY)) : 20 } catch { return 20 }
}

// Heavier plates draw taller, like on a real bar.
const PLATE_H = { 25: 64, 20: 60, 15: 54, 10: 46, 5: 38, 2.5: 30, 1.25: 26 }

function PlateRow({ perSide }) {
  if (!perSide.length) return <p className="text-[14px] text-muted">Just the bar.</p>
  return (
    <div className="flex items-center gap-1" aria-label={`Each side: ${perSide.join(', ')} kg`}>
      <span className="w-8 h-2.5 rounded-l-full bg-line-strong shrink-0" aria-hidden="true" />
      {perSide.map((p, i) => (
        <span
          key={i}
          className="w-[34px] rounded-[6px] bg-accent text-on-accent text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0"
          style={{ height: PLATE_H[p] ?? 30 }}
        >
          {p}
        </span>
      ))}
      <span className="w-2.5 h-2.5 rounded-r-full bg-line-strong shrink-0" aria-hidden="true" />
    </div>
  )
}

function Helper({ exercise, startKg, onClose }) {
  const [input, setInput] = useState(startKg > 0 ? String(startKg) : '')
  const [bar, setBar] = useState(readBar)
  const plates = usesPlates(exercise)
  const work = Math.min(500, Math.max(0, parseFloat(input) || 0))
  // On a bar, warm-ups go in 5 kg steps so each side is whole plates (no 1.25s).
  const warmups = warmupSets(work, plates ? { bar, step: 5 } : {})
  const load = plates && work > 0 ? platesFor(work, bar) : null
  const pickBar = (kg) => {
    setBar(kg)
    try { localStorage.setItem(BAR_KEY, String(kg)) } catch { /* storage unavailable */ }
  }

  return (
    <Sheet open onClose={onClose} title={plates ? 'Warm-up and plates' : 'Warm-up sets'}>
      <div className="space-y-5">
        <div>
          <p className="text-[15px] font-bold text-ink">{exercise?.name}</p>
          <label className="flex items-center gap-3 mt-3">
            <span className="text-[14px] font-semibold text-muted flex-1">Working weight</span>
            <input
              type="text" inputMode="decimal" value={input} placeholder="kg" aria-label="Working weight in kg"
              onChange={(e) => { const v = e.target.value; if (v === '' || /^\d{0,3}(\.\d{0,2})?$/.test(v)) setInput(v) }}
              className="w-24 h-12 px-3 rounded-[14px] border border-line-strong bg-surface text-ink text-[18px] font-bold text-center tabular-nums outline-none focus:border-accent"
            />
            <span className="text-[14px] font-semibold text-muted">kg</span>
          </label>
          {plates && (
            <div className="mt-3">
              <p className="text-[13px] font-semibold text-muted mb-1.5">Bar</p>
              <Segmented options={BAR_OPTIONS.map((kg) => ({ value: kg, label: `${kg} kg bar` }))} value={bar} onChange={pickBar} />
            </div>
          )}
        </div>

        {load && (
          <section>
            <p className="text-[13px] font-semibold text-muted mb-2">Each side of the bar</p>
            <PlateRow perSide={load.perSide} />
            {!load.exact && <p className="text-[13px] text-muted mt-2">Closest you can load with standard plates: {fmtKg(load.loaded)} kg.</p>}
          </section>
        )}

        {work > 0 && (
          <section>
            <p className="text-[13px] font-semibold text-muted mb-2">Warm-up sets</p>
            {warmups.length > 0 ? (
              <div className="rounded-[16px] border border-line divide-y divide-line">
                {warmups.map((w, i) => {
                  const side = plates && !w.emptyBar ? platesFor(w.kg, bar).perSide : []
                  return (
                    <div key={i} className="flex items-center gap-3 px-4 py-3">
                      <span className="w-7 h-7 rounded-full bg-surface-2 text-[13px] font-bold text-muted flex items-center justify-center shrink-0">{i + 1}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] font-bold text-ink tabular-nums">{w.emptyBar ? `Empty bar, ${fmtKg(w.kg)} kg` : `${fmtKg(w.kg)} kg`} for {w.reps}</span>
                        {side.length > 0 && <span className="block text-[12px] text-muted tabular-nums">Each side: {side.join(' + ')}</span>}
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-[14px] text-muted">This weight is light enough to start with. A few easy reps first is plenty.</p>
            )}
            <p className="text-[12px] text-faint mt-2">Easy sets to get moving before your first working set. They don't count towards your sets, so no need to log them.</p>
          </section>
        )}
      </div>
    </Sheet>
  )
}

// for: { exercise, kg } or null. Remounts per exercise so the weight starts fresh.
export default function LoadHelperSheet({ target, onClose }) {
  if (!target) return null
  return <Helper key={`${target.exercise?.id}-${target.kg}`} exercise={target.exercise} startKg={target.kg} onClose={onClose} />
}

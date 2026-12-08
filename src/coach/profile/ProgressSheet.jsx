// Training tab: one session's progress across the block. Exercises down the side, one column
// per week. Each cell is that week's sets; changing week 3 changes only week 3. A week
// nobody has changed uses the session's usual sets. "Copy to the next weeks" and "+2.5 kg
// each week" fill the weeks after the one picked. Saved in one go (save_week_sets), into
// workout_exercise_week_sets, which the client's app reads for that week (forWeek).
import { useState } from 'react'
import { Plus, X, Copy, TrendingUp, RotateCcw } from 'lucide-react'
import { Button, Sheet } from '../../ui'
import { supabase } from '../../supabase'
import { plannedSets, forWeek, setLabels } from '../../lib/setTargets.js'
import { fmtKg } from '../../client/metrics'

const STEP_KG = 2.5
const keyOf = (weId, w) => `${weId}:${w}`
const kgOf = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const hasWeek = (ex, w) => (ex.workout_exercise_week_sets ?? []).some((r) => r.week_number === w)

// "3 × 10 · 60 kg", "4 × 8/8/6/6 · 60-70 kg". Warm-ups left out.
function cellText(rows) {
  const work = rows.filter((r) => r.type !== 'warmup')
  const main = work.length ? work : rows
  const reps = main.map((r) => r.reps || '-')
  const repText = reps.every((r) => r === reps[0]) ? reps[0] : reps.join('/')
  const kg = main.map((r) => kgOf(r.weight_kg)).filter((v) => v != null)
  const lo = Math.min(...kg), hi = Math.max(...kg)
  const kgText = kg.length ? (lo === hi ? `${fmtKg(lo)} kg` : `${fmtKg(lo)}-${fmtKg(hi)} kg`) : ''
  return [`${main.length} × ${repText}`, kgText].filter(Boolean).join(' · ')
}

export default function ProgressSheet({ open, onClose, session, sessionName, exercises, weeks, currentWeek, onSaved, runsIn = () => true }) {
  // Only the weeks this session runs (a rotation's session runs every third week, say).
  const weekList = Array.from({ length: weeks }, (_, i) => i + 1).filter(runsIn)
  const list = [...(exercises ?? [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
  const [edits, setEdits] = useState({}) // { 'weId:week': rows | null (back to usual) }
  const [sel, setSel] = useState(() => (list[0] ? { weId: list[0].id, w: weekList.find((w) => w >= (currentWeek || 1)) ?? weekList[0] ?? 1 } : null))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const usual = (ex) => plannedSets(ex)
  const rowsFor = (ex, w) => {
    const k = keyOf(ex.id, w)
    if (k in edits) return edits[k] ?? usual(ex)
    return plannedSets(forWeek(ex, w))
  }
  const changed = (ex, w) => {
    const k = keyOf(ex.id, w)
    return k in edits ? edits[k] !== null : hasWeek(ex, w)
  }
  const put = (patch) => setEdits((e) => ({ ...e, ...patch }))

  const selEx = sel ? list.find((ex) => ex.id === sel.weId) : null
  const selRows = selEx ? rowsFor(selEx, sel.w) : []
  const setSelRows = (rows) => put({ [keyOf(sel.weId, sel.w)]: rows })
  const editRow = (i, field, value) => setSelRows(selRows.map((r, j) => (j === i ? { ...r, [field]: value } : r)))
  const later = sel ? weekList.filter((w) => w > sel.w) : []
  const hasKg = selRows.some((r) => r.type !== 'warmup' && kgOf(r.weight_kg) != null)

  function copyOn() {
    put(Object.fromEntries(later.map((w) => [keyOf(sel.weId, w), selRows.map((r) => ({ ...r }))])))
  }
  function stepOn() {
    // One step each time the session comes round (every week, or every third week in a rotation).
    put(Object.fromEntries(later.map((w, i) => [
      keyOf(sel.weId, w),
      selRows.map((r) => (r.type === 'warmup' || kgOf(r.weight_kg) == null ? { ...r } : { ...r, weight_kg: Math.round((kgOf(r.weight_kg) + STEP_KG * (i + 1)) * 100) / 100 })),
    ])))
  }

  async function save() {
    const items = Object.entries(edits).map(([k, rows]) => {
      const [weId, w] = k.split(':')
      return {
        workout_exercise_id: weId,
        week: Number(w),
        rows: (rows ?? []).map((r) => ({ set_type: r.type, reps: String(r.reps ?? '').trim().slice(0, 30), weight_kg: kgOf(r.weight_kg) == null ? '' : Math.min(kgOf(r.weight_kg), 1000), rpe: r.rpe ?? '', rest_seconds: r.rest_seconds ?? '' })),
      }
    })
    if (!items.length) { onClose(); return }
    setSaving(true)
    setError(null)
    const { error: err } = await supabase.rpc('save_week_sets', { p_day: session.id, p_items: items })
    setSaving(false)
    if (err) {
      console.error('Save week sets error:', err)
      setError("Couldn't save the weeks. Try again.")
      return
    }
    await onSaved?.()
    onClose()
  }

  const dirty = Object.keys(edits).length > 0
  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={`Progress ${sessionName}`}
      footer={<Button block size="lg" disabled={saving} onClick={save}>{saving ? 'Saving' : dirty ? 'Save weeks' : 'Done'}</Button>}
    >
      <p className="text-[14px] text-muted -mt-1 mb-3">Tap a week to change its sets. Changing one week leaves the others as they are.</p>
      {list.length === 0 ? (
        <p className="text-[15px] text-muted py-6 text-center">Add exercises to {sessionName} first, with Edit.</p>
      ) : (
        <>
          <div className="-mx-5 px-5 overflow-x-auto">
            <table className="border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-surface text-left font-semibold text-muted pr-3 pb-2 min-w-[140px]">Exercise</th>
                  {weekList.map((w) => (
                    <th key={w} className={`px-1 pb-2 font-semibold min-w-[112px] text-left ${w === currentWeek ? 'text-ink' : 'text-muted'}`}>
                      Week {w}{w === currentWeek ? ', now' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((ex) => (
                  <tr key={ex.id}>
                    <th scope="row" className="sticky left-0 z-10 bg-surface text-left font-semibold text-ink pr-3 py-1 align-middle max-w-[180px]">
                      <span className="block truncate">{ex.exercises?.name || 'Exercise'}</span>
                    </th>
                    {weekList.map((w) => {
                      const on = sel?.weId === ex.id && sel?.w === w
                      const mine = changed(ex, w)
                      return (
                        <td key={w} className="px-1 py-1">
                          <button
                            type="button"
                            onClick={() => setSel({ weId: ex.id, w })}
                            aria-pressed={on}
                            aria-label={`${ex.exercises?.name || 'Exercise'}, week ${w}: ${cellText(rowsFor(ex, w))}`}
                            className={`w-full min-h-[44px] rounded-[12px] px-2.5 py-1.5 text-left tabular-nums transition-colors ${
                              on ? 'bg-accent text-on-accent' : mine ? 'bg-accent-soft text-ink font-semibold' : 'border border-line text-muted hover:text-ink'
                            }`}
                          >
                            {cellText(rowsFor(ex, w))}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[12px] text-muted mt-2">Filled weeks have their own sets. The rest use the usual sets.</p>

          {selEx && (
            <div className="mt-4 rounded-[16px] border border-line p-4">
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <p className="text-[15px] font-bold text-ink truncate">{selEx.exercises?.name || 'Exercise'}, week {sel.w}</p>
                {changed(selEx, sel.w) && (
                  <button onClick={() => put({ [keyOf(sel.weId, sel.w)]: null })} className="shrink-0 inline-flex items-center gap-1 text-[13px] font-semibold text-muted hover:text-ink">
                    <RotateCcw size={14} /> Usual sets
                  </button>
                )}
              </div>
              <div className="grid grid-cols-[52px_1fr_1fr_36px] gap-2 items-center text-[12px] font-semibold text-muted mb-1">
                <span>Set</span><span>Reps</span><span>kg</span><span />
              </div>
              <div className="space-y-2">
                {selRows.map((r, i) => (
                  <div key={i} className="grid grid-cols-[52px_1fr_1fr_36px] gap-2 items-center">
                    <span className="text-[14px] font-bold text-ink tabular-nums">{setLabels(selRows)[i]}</span>
                    <input
                      value={r.reps ?? ''} maxLength={30} aria-label={`Set ${i + 1} reps`} inputMode="text"
                      onChange={(e) => editRow(i, 'reps', e.target.value)}
                      className="h-11 w-full px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] tabular-nums outline-none focus:border-accent"
                    />
                    <input
                      value={r.weight_kg ?? ''} aria-label={`Set ${i + 1} kg`} inputMode="decimal"
                      onChange={(e) => { const v = e.target.value.replace(',', '.'); if (/^\d{0,4}(\.\d{0,2})?$/.test(v)) editRow(i, 'weight_kg', v) }}
                      className="h-11 w-full px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] tabular-nums outline-none focus:border-accent"
                    />
                    <button
                      type="button" disabled={selRows.length <= 1} onClick={() => setSelRows(selRows.filter((_, j) => j !== i))}
                      aria-label={`Remove set ${i + 1}`} className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 disabled:opacity-30"
                    ><X size={16} /></button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <Button variant="ghost" size="sm" disabled={selRows.length >= 50} onClick={() => setSelRows([...selRows, { ...(selRows[selRows.length - 1] ?? { type: 'normal', reps: '', weight_kg: null, rpe: null, rest_seconds: null }), type: 'normal' }])}>
                  <Plus size={16} /> Add set
                </Button>
                {later.length > 0 && (
                  <>
                    <Button variant="secondary" size="sm" onClick={copyOn}><Copy size={16} /> Copy to the next weeks</Button>
                    <Button variant="secondary" size="sm" disabled={!hasKg} onClick={stepOn}><TrendingUp size={16} /> +{STEP_KG} kg {weekList.length === weeks ? 'each week' : 'each time'}</Button>
                  </>
                )}
              </div>
              {later.length > 0 && !hasKg && <p className="text-[12px] text-muted mt-2">Add a weight to use +{STEP_KG} kg each week.</p>}
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="text-[13px] font-semibold text-bad mt-3">{error}</p>}
    </Sheet>
  )
}

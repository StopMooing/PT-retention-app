// Snap a meal: the client takes or picks a photo, the AI lists what it sees with amounts
// (api/chat.js, mode food_photo, checked against the food database), the client fixes
// anything that's off, then logs it as one meal with its ingredients (logMeals). Nothing
// is logged until they tap Log it.
import { useRef, useState } from 'react'
import { Camera, X, RotateCcw } from 'lucide-react'
import { supabase } from '../supabase'
import { Sheet, Button } from '../ui'
import { logMeals, itemsTotals, rescaleItem } from '../lib/meals'
import { parseAiJson, MEAL_ORDER, capitalise } from './foods'

const cx = (...c) => c.filter(Boolean).join(' ')

// About 1024 px on the long side as a JPEG: plenty to see the food, small to send.
async function photoForAi(file) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL('image/jpeg', 0.8)
  return { preview: url, data: url.split(',')[1] }
}

export default function FoodPhotoSheet({ onClose, client, date, defaultMeal, onAdded }) {
  const inputRef = useRef(null)
  const [stage, setStage] = useState('pick') // pick | thinking | review
  const [preview, setPreview] = useState(null)
  const [meal, setMeal] = useState(null) // { name, meal_type, ingredients, note }
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  async function onFile(file) {
    if (!file) return
    setError(null)
    let img
    try { img = await photoForAi(file) } catch { setError("Couldn't read that photo. Try another one."); return }
    setPreview(img.preview)
    setStage('thinking')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('Not signed in')
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ mode: 'food_photo', image: { media_type: 'image/jpeg', data: img.data } }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw Object.assign(new Error(body.error || 'failed'), { shown: res.status === 400 || res.status === 429 ? body.error : null })
      const parsed = parseAiJson(body.text || '')
      const m = parsed?.meals?.[0]
      const ingredients = (m?.ingredients ?? []).filter((i) => i && (i.label || i.name) && Number(i.grams) > 0)
      if (!m || ingredients.length === 0) {
        setStage('pick')
        setError(parsed?.note || "Couldn't make out the food in that photo. Try one from straight above, in good light.")
        return
      }
      setMeal({
        name: String(m.name || parsed.title || 'Meal').slice(0, 80),
        meal_type: MEAL_ORDER.includes(defaultMeal) ? defaultMeal : MEAL_ORDER.includes(m.meal_type) ? m.meal_type : 'snack',
        ingredients: ingredients.map((i) => { const it = { ...i, label: String(i.label || i.name), grams: Number(i.grams) }; return { ...it, grams: Math.round(it.grams), base: it } }),
        note: parsed.note || '',
      })
      setStage('review')
    } catch (e) {
      console.error('Food photo error:', e)
      setStage('pick')
      setError(e.shown || "That didn't come through. Check your signal and try again.")
    }
  }

  // Amounts always scale from what the AI first said (base), so typing never drifts.
  const setGrams = (n, value) => setMeal((m) => {
    const g = Math.max(0, Math.min(2000, parseInt(value, 10) || 0))
    return { ...m, ingredients: m.ingredients.map((it, i) => (i === n ? (g > 0 ? { ...rescaleItem(it.base, g), base: it.base } : { ...it, gramsInput: value }) : it)) }
  })
  const remove = (n) => setMeal((m) => ({ ...m, ingredients: m.ingredients.filter((_, i) => i !== n) }))

  async function logIt() {
    setSaving(true)
    setError(null)
    const { added, error: e } = await logMeals({ clientId: client.id, date, meals: [{ name: meal.name, meal_type: meal.meal_type, ingredients: meal.ingredients }] })
    setSaving(false)
    if (e || !added[0]) { setError("Couldn't log it. Check your signal and try again."); return }
    onAdded(added[0])
    onClose()
  }

  const totals = meal ? itemsTotals(meal.ingredients) : null

  return (
    <Sheet
      open onClose={onClose} title="Snap a meal"
      footer={stage === 'review' && (
        <div>
          {error && <p role="alert" className="text-[13px] font-semibold text-bad mb-2">{error}</p>}
          <Button block size="lg" onClick={logIt} disabled={saving || meal.ingredients.length === 0}>{saving ? 'Logging...' : `Log it, ${totals.calories.toLocaleString('en-AU')} kcal`}</Button>
        </div>
      )}
    >
      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; onFile(f) }} />

      {stage === 'pick' && (
        <div className="space-y-4">
          <p className="text-[15px] text-muted">Take a photo of your meal and we'll estimate what's in it. You check the amounts before anything is logged.</p>
          {error && <p role="alert" className="text-[14px] font-semibold text-bad">{error}</p>}
          <Button block size="lg" onClick={() => inputRef.current?.click()}><Camera size={19} /> Take or choose a photo</Button>
          <p className="text-[13px] text-faint">Best from straight above, in good light, with the whole plate in shot.</p>
        </div>
      )}

      {stage === 'thinking' && (
        <div className="space-y-4">
          {preview && <img src={preview} alt="" className="w-full max-h-[260px] object-cover rounded-[18px]" />}
          <p className="text-[15px] font-semibold text-ink text-center animate-pulse">Looking at your meal...</p>
        </div>
      )}

      {stage === 'review' && meal && (
        <div className="space-y-4">
          <div className="flex gap-3 items-start">
            {preview && <img src={preview} alt="" className="w-20 h-20 object-cover rounded-[14px] shrink-0" />}
            <div className="min-w-0 flex-1">
              <input
                value={meal.name} maxLength={80} aria-label="Meal name"
                onChange={(e) => setMeal((m) => ({ ...m, name: e.target.value }))}
                className="w-full text-[17px] font-bold text-ink bg-transparent border-b border-line focus:border-accent outline-none py-1"
              />
              <p className="text-[13px] text-muted mt-1.5 tabular-nums">P {Math.round(totals.protein_g)} g · C {Math.round(totals.carbs_g)} g · F {Math.round(totals.fats_g)} g</p>
            </div>
          </div>
          {meal.note && <p className="text-[13px] text-muted bg-surface-2 rounded-[14px] px-3.5 py-2.5">{meal.note}</p>}

          <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1">
            {MEAL_ORDER.filter((t) => t !== 'other').map((t) => (
              <button
                key={t} onClick={() => setMeal((m) => ({ ...m, meal_type: t }))} aria-pressed={meal.meal_type === t}
                className={cx('h-9 px-3.5 rounded-full text-[13px] font-bold shrink-0', meal.meal_type === t ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted')}
              >{capitalise(t)}</button>
            ))}
          </div>

          <div>
            <p className="text-[13px] font-semibold text-muted mb-2">Check the amounts</p>
            <div className="rounded-[16px] border border-line divide-y divide-line">
              {meal.ingredients.map((it, n) => (
                <div key={n} className="flex items-center gap-2.5 px-3.5 py-2.5">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold text-ink truncate">{it.label}</span>
                    <span className="block text-[12px] text-muted tabular-nums">{Math.round(it.calories)} kcal{it.estimated ? ', estimate' : ''}</span>
                  </span>
                  <input
                    type="text" inputMode="numeric" aria-label={`${it.label} grams`}
                    value={it.gramsInput ?? it.grams}
                    onChange={(e) => setGrams(n, e.target.value)}
                    className="w-16 h-10 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] font-bold text-center tabular-nums outline-none focus:border-accent"
                  />
                  <span className="text-[13px] text-muted">g</span>
                  <button onClick={() => remove(n)} aria-label={`Remove ${it.label}`} className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 shrink-0"><X size={17} /></button>
                </div>
              ))}
            </div>
          </div>
          <button onClick={() => { setMeal(null); setStage('pick'); setError(null) }} className="text-[13px] font-semibold text-muted inline-flex items-center gap-1.5"><RotateCcw size={14} /> Try another photo</button>
        </div>
      )}
    </Sheet>
  )
}

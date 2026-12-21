// Snap a meal: the client takes or picks a photo, the AI lists what it sees with amounts
// (api/chat.js, mode food_photo, checked against the food database), the client fixes
// anything that's off in MealReview (amounts, or a change in words through food_text),
// then logs it as one meal with its ingredients (logMeals). Nothing is logged until they
// tap Log it.
import { useRef, useState } from 'react'
import { Camera, RotateCcw } from 'lucide-react'
import { Sheet, Button } from '../ui'
import { logMeals, itemsTotals } from '../lib/meals'
import { MEAL_ORDER, mealForNow } from './foods'
import { askFoodAi, toReviewMeals, photoReplyToMeals } from './foodAi'
import MealReview from './MealReview'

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
  // Opened from a meal: that meal. Otherwise the AI's guess from the food, then the time of day.
  const opened = MEAL_ORDER.includes(defaultMeal) && defaultMeal !== 'other' ? defaultMeal : null
  const fallback = opened || mealForNow()
  const inputRef = useRef(null)
  const [stage, setStage] = useState('pick') // pick | thinking | review
  const [preview, setPreview] = useState(null)
  const [meals, setMeals] = useState([]) // one meal: { name, meal_type, ingredients }
  const [note, setNote] = useState('')
  const [error, setError] = useState(null)
  const [changing, setChanging] = useState(false)
  const [saving, setSaving] = useState(false)

  async function onFile(file) {
    if (!file) return
    setError(null)
    let img
    try { img = await photoForAi(file) } catch { setError("Couldn't read that photo. Try another one."); return }
    setPreview(img.preview)
    setStage('thinking')
    try {
      const reply = await askFoodAi({ mode: 'food_photo', image: { media_type: 'image/jpeg', data: img.data } })
      const { meals: found, note: said } = photoReplyToMeals(reply.text)
      // A photo is one meal.
      const ready = toReviewMeals(found.slice(0, 1), fallback).map((m) => (opened ? { ...m, meal_type: opened } : m))
      if (ready.length === 0) {
        setStage('pick')
        setError(said || "Couldn't make out the food in that photo. Try one from straight above, in good light.")
        return
      }
      setMeals(ready)
      setNote(said)
      setStage('review')
    } catch (e) {
      console.error('Food photo error:', e)
      setStage('pick')
      setError(e.shown || "That didn't come through. Check your signal and try again.")
    }
  }

  async function changeInWords(change) {
    setChanging(true)
    setError(null)
    try {
      const reply = await askFoodAi({ mode: 'food_text', previous: meals, change })
      const ready = toReviewMeals(reply.meals, fallback)
      if (ready.length === 0) { setError(reply.note || "Couldn't make that change. Try saying it another way."); return false }
      setMeals(ready.slice(0, 1).map((m) => ({ ...m, meal_type: meals[0]?.meal_type ?? m.meal_type })))
      setNote(reply.note || '')
      return true
    } catch (e) {
      setError(e.shown || "That didn't come through. Check your signal and try again.")
      return false
    } finally {
      setChanging(false)
    }
  }

  async function logIt() {
    setSaving(true)
    setError(null)
    const meal = meals[0]
    const { added, error: e } = await logMeals({ clientId: client.id, date, meals: [{ name: meal.name.trim() || 'Meal', meal_type: meal.meal_type, ingredients: meal.ingredients }] })
    setSaving(false)
    if (e || !added[0]) { setError("Couldn't log it. Check your signal and try again."); return }
    onAdded(added[0])
    onClose()
  }

  const total = itemsTotals(meals.flatMap((m) => m.ingredients)).calories

  return (
    <Sheet
      open onClose={onClose} title="Snap a meal"
      footer={stage === 'review' && (
        <div>
          {error && <p role="alert" className="text-[13px] font-semibold text-bad mb-2">{error}</p>}
          <Button block size="lg" onClick={logIt} disabled={saving || changing || meals.length === 0}>{saving ? 'Logging...' : `Log it, ${total.toLocaleString('en-AU')} kcal`}</Button>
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

      {stage === 'review' && meals.length > 0 && (
        <div className="space-y-4">
          <MealReview meals={meals} setMeals={setMeals} note={note} onChangeInWords={changeInWords} changing={changing} photo={preview} />
          <button type="button" onClick={() => { setMeals([]); setStage('pick'); setError(null) }} className="text-[13px] font-semibold text-muted inline-flex items-center gap-1.5"><RotateCcw size={14} /> Try another photo</button>
        </div>
      )}
    </Sheet>
  )
}

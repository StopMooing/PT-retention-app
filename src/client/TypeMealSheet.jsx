// Type what you ate: the client writes a meal the way they'd say it, the AI works out the
// foods and amounts (api/_foodText.js: their usual foods, then brands, then the food
// database, then an estimate), they check it in MealReview and tap Log it. Nothing is
// logged before that tap. One sentence can hold several meals ("breakfast was oats,
// lunch a chicken wrap"); a meal not named goes to the one they opened this from.
import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Sheet, Button } from '../ui'
import { logMeals, itemsTotals } from '../lib/meals'
import { mealForNow } from './foods'
import { askFoodAi, toReviewMeals } from './foodAi'
import MealReview from './MealReview'

const EXAMPLES = [
  '2 eggs on sourdough with half an avo and a large flat white',
  'Chicken, a cup of rice and broccoli',
  'A tub of Chobani Fit vanilla and a banana',
]

export default function TypeMealSheet({ onClose, client, date, defaultMeal, onAdded }) {
  const fallback = defaultMeal && defaultMeal !== 'other' ? defaultMeal : mealForNow()
  const [stage, setStage] = useState('write') // write | thinking | review
  const [text, setText] = useState('')
  const [meals, setMeals] = useState([])
  const [note, setNote] = useState('')
  const [error, setError] = useState(null)
  const [changing, setChanging] = useState(false)
  const [saving, setSaving] = useState(false)

  async function workItOut() {
    const words = text.trim()
    if (!words) { setError('Write what you ate first, like 2 eggs on toast and a coffee.'); return }
    setError(null)
    setStage('thinking')
    try {
      const reply = await askFoodAi({ mode: 'food_text', text: words })
      const ready = toReviewMeals(reply.meals, fallback)
      if (ready.length === 0) {
        setStage('write')
        setError(reply.note || "I couldn't pick out any food in that. Try something like 2 eggs on toast and a coffee.")
        return
      }
      setMeals(ready)
      setNote(reply.note || '')
      setStage('review')
    } catch (e) {
      console.error('Type a meal error:', e)
      setStage('write')
      setError(e.shown || "That didn't come through. Check your signal and try again.")
    }
  }

  // "Make the rice 200 g": the meals as they stand now, with the change, come back whole.
  async function changeInWords(change) {
    setChanging(true)
    setError(null)
    try {
      const reply = await askFoodAi({ mode: 'food_text', previous: meals, change })
      const ready = toReviewMeals(reply.meals, fallback)
      if (ready.length === 0) { setError(reply.note || "Couldn't make that change. Try saying it another way."); return false }
      // Keep the meal they picked for each meal, if the AI didn't name a new one.
      setMeals(ready.map((m, i) => (reply.meals[i]?.meal_type ? m : { ...m, meal_type: meals[i]?.meal_type ?? m.meal_type })))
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
    const { added, error: e } = await logMeals({ clientId: client.id, date, meals: meals.map((m) => ({ name: m.name.trim() || 'Meal', meal_type: m.meal_type, ingredients: m.ingredients })) })
    setSaving(false)
    // Some meals may have saved before a failure: show those, and keep the rest to retry.
    added.forEach((row, i) => onAdded(row, i < added.length - 1 || e ? { quiet: true } : { label: added.length > 1 ? `Added ${added.length} meals` : undefined }))
    if (e || added.length < meals.length) {
      setMeals((all) => all.slice(added.length))
      setError("Couldn't log it. Check your signal and try again.")
      return
    }
    onClose()
  }

  const total = itemsTotals(meals.flatMap((m) => m.ingredients)).calories

  return (
    <Sheet
      open onClose={onClose} title="Type what you ate"
      footer={stage === 'review' ? (
        <div>
          {error && <p role="alert" className="text-[13px] font-semibold text-bad mb-2">{error}</p>}
          <Button block size="lg" onClick={logIt} disabled={saving || changing || meals.length === 0}>
            {saving ? 'Logging...' : `Log ${meals.length > 1 ? `${meals.length} meals` : 'it'}, ${total.toLocaleString('en-AU')} kcal`}
          </Button>
        </div>
      ) : stage === 'write' ? (
        <Button block size="lg" onClick={workItOut} disabled={!text.trim()}>Work it out</Button>
      ) : null}
    >
      {stage === 'write' && (
        <div className="space-y-4">
          <p className="text-[15px] text-muted">Write it how you'd say it. Amounts and brands help. You check everything before it's logged.</p>
          <textarea
            value={text} maxLength={600} rows={4} autoFocus aria-label="What you ate"
            onChange={(e) => { setText(e.target.value); setError(null) }}
            placeholder={EXAMPLES[0]}
            className="w-full px-3.5 py-3 rounded-[14px] border border-line-strong bg-surface text-ink text-[16px] leading-relaxed placeholder:text-faint outline-none focus:border-accent resize-none"
          />
          {error && <p role="alert" className="text-[14px] font-semibold text-bad">{error}</p>}
          <div>
            <p className="text-[13px] font-semibold text-muted mb-2">Try one</p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.slice(1).map((ex) => (
                <button key={ex} type="button" onClick={() => { setText(ex); setError(null) }} className="text-left text-[13px] font-semibold text-ink bg-surface-2 rounded-[12px] px-3 py-2 hover:brightness-95">{ex}</button>
              ))}
            </div>
          </div>
          <p className="text-[13px] text-faint">Several meals at once works too: "breakfast was oats and a banana, lunch a chicken wrap".</p>
        </div>
      )}

      {stage === 'thinking' && (
        <div className="space-y-4 py-6">
          <p className="text-[15px] text-muted text-center line-clamp-3">"{text.trim()}"</p>
          <p className="text-[15px] font-semibold text-ink text-center animate-pulse">Working it out...</p>
        </div>
      )}

      {stage === 'review' && (
        <div className="space-y-4">
          <MealReview meals={meals} setMeals={setMeals} note={note} onChangeInWords={changeInWords} changing={changing} />
          <button type="button" onClick={() => { setStage('write'); setError(null) }} className="text-[13px] font-semibold text-muted inline-flex items-center gap-1.5"><RotateCcw size={14} /> Start again</button>
        </div>
      )}
    </Sheet>
  )
}

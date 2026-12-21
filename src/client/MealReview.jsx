// Check a meal before it's logged: the foods the AI worked out, from a photo
// (FoodPhotoSheet) or typed words (TypeMealSheet). Rename it, pick the meal, change any
// amount, remove a food, or ask for a change in words ("make the rice 200 g"). Each line
// says where its numbers came from: a brand's product, their usual, or an estimate.
import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '../ui'
import { itemsTotals, rescaleItem } from '../lib/meals'
import { MEAL_ORDER, capitalise } from './foods'

const cx = (...c) => c.filter(Boolean).join(' ')

function sourceLine(it) {
  const bits = [`${Math.round(it.calories)} kcal`]
  if (it.usual) bits.push('your usual')
  else if (it.brand && it.food_id && !it.estimated) bits.push(`from the ${it.brand} label`)
  if (it.estimated) bits.push('estimate')
  return bits.join(', ')
}

export default function MealReview({ meals, setMeals, note, onChangeInWords, changing, photo }) {
  const [change, setChange] = useState('')

  const update = (m, fn) => setMeals((all) => all.map((meal, i) => (i === m ? fn(meal) : meal)))
  // Amounts always scale from what the AI first said (base), so typing never drifts.
  const setGrams = (m, n, value) => update(m, (meal) => {
    const g = Math.max(0, Math.min(3000, parseInt(value, 10) || 0))
    return { ...meal, ingredients: meal.ingredients.map((it, i) => (i === n ? (g > 0 ? { ...rescaleItem(it.base, g), base: it.base } : { ...it, gramsInput: value }) : it)) }
  })
  const remove = (m, n) => setMeals((all) => all
    .map((meal, i) => (i === m ? { ...meal, ingredients: meal.ingredients.filter((_, j) => j !== n) } : meal))
    .filter((meal) => meal.ingredients.length > 0))

  async function ask() {
    const text = change.trim()
    if (!text || changing) return
    if (await onChangeInWords(text)) setChange('')
  }

  return (
    <div className="space-y-5">
      {note && <p className="text-[13px] text-muted bg-surface-2 rounded-[14px] px-3.5 py-2.5">{note}</p>}

      {meals.map((meal, m) => {
        const t = itemsTotals(meal.ingredients)
        return (
          <section key={m} className="space-y-3">
            <div className="flex gap-3 items-start">
              {photo && m === 0 && <img src={photo} alt="" className="w-20 h-20 object-cover rounded-[14px] shrink-0" />}
              <div className="min-w-0 flex-1">
                <input
                  value={meal.name} maxLength={80} aria-label="Meal name"
                  onChange={(e) => update(m, (x) => ({ ...x, name: e.target.value }))}
                  className="w-full text-[17px] font-bold text-ink bg-transparent border-b border-line focus:border-accent outline-none py-1"
                />
                <p className="text-[13px] text-muted mt-1.5 tabular-nums">{t.calories.toLocaleString('en-AU')} kcal · P {Math.round(t.protein_g)} g · C {Math.round(t.carbs_g)} g · F {Math.round(t.fats_g)} g</p>
              </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1" role="group" aria-label={`Which meal is ${meal.name}`}>
              {MEAL_ORDER.filter((x) => x !== 'other').map((x) => (
                <button
                  key={x} type="button" onClick={() => update(m, (y) => ({ ...y, meal_type: x }))} aria-pressed={meal.meal_type === x}
                  className={cx('h-9 px-3.5 rounded-full text-[13px] font-bold shrink-0', meal.meal_type === x ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted')}
                >{capitalise(x)}</button>
              ))}
            </div>

            <div className="rounded-[16px] border border-line divide-y divide-line">
              {meal.ingredients.map((it, n) => (
                <div key={`${n}-${it.label}`} className="flex items-center gap-2.5 px-3.5 py-2.5">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold text-ink truncate">{it.label}</span>
                    <span className="block text-[12px] text-muted tabular-nums truncate">{sourceLine(it)}</span>
                  </span>
                  <input
                    type="text" inputMode="numeric" aria-label={`${it.label} grams`}
                    value={it.gramsInput ?? it.grams}
                    onChange={(e) => setGrams(m, n, e.target.value)}
                    className="w-16 h-10 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] font-bold text-center tabular-nums outline-none focus:border-accent"
                  />
                  <span className="text-[13px] text-muted">g</span>
                  <button type="button" onClick={() => remove(m, n)} aria-label={`Remove ${it.label}`} className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 shrink-0"><X size={17} /></button>
                </div>
              ))}
            </div>
          </section>
        )
      })}

      {onChangeInWords && (
        <form onSubmit={(e) => { e.preventDefault(); ask() }} className="space-y-2">
          <label htmlFor="meal-change" className="block text-[13px] font-semibold text-muted">Something off? Say what to change</label>
          <div className="flex gap-2">
            <input
              id="meal-change" value={change} maxLength={300} disabled={changing}
              onChange={(e) => setChange(e.target.value)}
              placeholder="e.g. it was 200 g of rice"
              className="flex-1 min-w-0 h-11 px-3.5 rounded-[14px] border border-line-strong bg-surface text-ink text-[15px] placeholder:text-faint outline-none focus:border-accent"
            />
            <Button type="submit" variant="secondary" disabled={changing || !change.trim()}>{changing ? 'Changing...' : 'Change'}</Button>
          </div>
        </form>
      )}
    </div>
  )
}

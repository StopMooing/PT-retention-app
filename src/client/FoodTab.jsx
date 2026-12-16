// Food: pick a day, see calories and macros against targets, meals grouped by type, add
// food in a sheet, saved meals from the AI helper, and the calorie calculator tucked away.
// Plans and Recipes hold the on-demand meal plans and every recipe in them; a chosen plan
// puts the day's meals on the food log, ready to tick off.
// A meal with ingredients (from the AI or a saved meal) opens to show them; each amount
// can be changed or the ingredient removed, and the meal's totals follow.
import { useState, useEffect } from 'react'
import { Plus, X, Sparkles, Calculator, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Button, Segmented, Sheet, Field, Hero, Mark } from '../ui'
import { toLocalDateStr, formatDateLabel, formatShortDate, addDays } from './dates'
import { logsForDate, foodTotals, nutritionTargetsFor } from './metrics'
import { MEAL_ORDER, capitalise, parseSavedMealContent } from './foods'
import AddFoodSheet from './AddFoodSheet'
import { mealItems, logMeals, updateMealItem, restoreMeal } from '../lib/meals'
import MealPlanCard from './MealPlanCard'
import WaterCard from './WaterCard'
import TdeeSheet from './TdeeSheet'
import RecipeSheet from './RecipeSheet'
import RecipesView from './RecipesView'
import PlansView from './PlansView'
import TodaysPlan from './TodaysPlan'
import { recipeAsMeal, planDayType } from '../lib/recipes'
import { fetchRecipes, fetchPlans, fetchPlanItems, fetchClientPlan, startPlan, stopPlan, planDay, closestPlan, planStartDay } from '../lib/mealLibrary'
import { RecipeThumb } from '../lib/RecipePhoto'

const macroLine = (f) => `P ${Math.round(f.protein_g || 0)} · C ${Math.round(f.carbs_g || 0)} · F ${Math.round(f.fats_g || 0)}`
const amount = (i) => (Number(i.grams) > 0 ? `${Math.round(i.grams)} g` : null)

// One ingredient: amount, name, calories. "Estimate" when the food database had no
// good match and the number is the AI's.
function IngredientLine({ item, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`w-full flex items-center gap-3 py-2 text-left ${onClick ? 'hover:bg-surface-2 rounded-[10px] -mx-2 px-2' : ''}`}>
      <span className="w-14 shrink-0 text-[13px] font-bold text-muted tabular-nums">{amount(item) ?? ''}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] text-ink truncate">{item.name || item.label}</span>
        {(item.estimated || !item.food_id) && <span className="block text-[12px] text-faint">Estimate</span>}
      </span>
      <span className="text-[13px] text-muted tabular-nums shrink-0">{Math.round(item.calories || 0)} kcal</span>
    </Tag>
  )
}

// A row in the food log. Meals with ingredients open and close.
function FoodRow({ food, onDelete, onEditItem }) {
  const items = mealItems(food)
  const [open, setOpen] = useState(false)
  const head = (
    <>
      <p className="text-[15px] font-bold text-ink truncate">{food.food_name}</p>
      <p className="text-[13px] text-muted tabular-nums">
        {Math.round(food.calories || 0)} kcal · {macroLine(food)}{items.length > 0 && ` · ${items.length} ${items.length === 1 ? 'ingredient' : 'ingredients'}`}
      </p>
    </>
  )
  return (
    <div>
      <div className="flex items-center gap-2 pl-4 pr-2 py-3 min-h-[56px]">
        {items.length > 0 ? (
          <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-2 text-left">
            <span className="flex-1 min-w-0">{head}</span>
            <ChevronDown size={18} className={`text-faint shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        ) : (
          <div className="flex-1 min-w-0">{head}</div>
        )}
        <button onClick={() => onDelete(food)} aria-label={`Remove ${food.food_name}`} className="w-10 h-10 rounded-full flex items-center justify-center text-faint hover:text-bad hover:bg-surface-2 shrink-0">
          <X size={18} />
        </button>
      </div>
      {open && items.length > 0 && (
        <div className="px-4 pb-3 -mt-1">
          <div className="rounded-[14px] bg-bg px-3 py-1 divide-y divide-line">
            {items.map((i) => <IngredientLine key={i.id} item={i} onClick={() => onEditItem(food, i)} />)}
          </div>
        </div>
      )}
    </div>
  )
}

// Change an ingredient's amount, or remove it.
function EditIngredientSheet({ target, onClose, onSave, onRemove, busy }) {
  const item = target?.item
  // Keyed by the ingredient, so this starts fresh for each one.
  const [grams, setGrams] = useState(() => (item?.grams ? String(Math.round(item.grams)) : ''))
  const g = parseFloat(grams)
  const valid = g > 0 && g <= 5000
  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      title={item?.name || 'Ingredient'}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" size="lg" className="flex-1" disabled={busy} onClick={onRemove}>Remove</Button>
          <Button size="lg" className="flex-1" disabled={busy || !valid || !item?.grams} onClick={() => onSave(g)}>{busy ? 'Saving...' : 'Save'}</Button>
        </div>
      }
    >
      {item?.grams ? (
        <Field label="Amount (grams)" type="text" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value.replace(/[^0-9.]/g, ''))} hint={valid ? `${Math.round((item.calories || 0) * g / item.grams)} kcal` : 'Enter grams'} />
      ) : (
        <p className="text-[15px] text-muted">This ingredient has no amount, so it can only be removed.</p>
      )}
    </Sheet>
  )
}

function SavedMeals({ savedMeals, onAddItems, onDelete }) {
  const [expandedId, setExpandedId] = useState(null)
  return (
    <div className="space-y-3">
      {savedMeals.map((meal) => {
        const parsed = parseSavedMealContent(meal)
        const open = expandedId === meal.id
        return (
          <Card key={meal.id} padded={false}>
            <div className="flex items-center gap-2 pl-4 pr-2 py-3">
              <button onClick={() => setExpandedId(open ? null : meal.id)} className="flex-1 min-w-0 text-left">
                <p className="text-[15px] font-bold text-ink truncate">{meal.name || meal.title}</p>
                <p className="text-[13px] text-muted tabular-nums">{Math.round(meal.calories || 0)} kcal · {macroLine(meal)} · {open ? 'Hide' : 'View'}</p>
              </button>
              <Button variant="soft" size="sm" onClick={() => onAddItems(parsed ? parsed.meals : [{ name: meal.name, meal_type: 'other', calories: meal.calories, protein_g: meal.protein_g, carbs_g: meal.carbs_g, fats_g: meal.fats_g }])}>
                <Plus size={15} /> {parsed && parsed.meals.length > 1 ? 'Add all' : 'Add'}
              </Button>
              <button onClick={() => onDelete(meal.id)} aria-label="Delete saved meal" className="w-10 h-10 rounded-full flex items-center justify-center text-faint hover:text-bad hover:bg-surface-2 shrink-0">
                <X size={18} />
              </button>
            </div>
            {open && (
              <div className="border-t border-line">
                {parsed ? (
                  <div className="divide-y divide-line">
                    {parsed.meals.map((m, i) => (
                      <div key={i} className="flex items-center gap-3 px-4 py-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-bold text-muted">{capitalise(m.meal_type)}</p>
                          <p className="text-[15px] font-bold text-ink">{m.name}</p>
                          {m.description && <p className="text-[13px] text-muted">{m.description}</p>}
                          <p className="text-[13px] text-muted tabular-nums">{Math.round(m.calories || 0)} kcal · {macroLine(m)}</p>
                          {Array.isArray(m.ingredients) && m.ingredients.length > 0 && (
                            <div className="mt-1.5 rounded-[14px] bg-bg px-3 py-1 divide-y divide-line">
                              {m.ingredients.map((ing, n) => <IngredientLine key={n} item={{ ...ing, name: ing.label || ing.name }} />)}
                            </div>
                          )}
                        </div>
                        <Button variant="secondary" size="sm" onClick={() => onAddItems([m])}>Add</Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <pre className="px-4 py-3 text-[13px] text-muted leading-relaxed whitespace-pre-wrap font-sans">{meal.content}</pre>
                )}
              </div>
            )}
          </Card>
        )
      })}
    </div>
  )
}

// The big block at the top: calories to go (or eaten, with no target) and the three macros.
function NutritionHero({ totals, targets, onWorkOut }) {
  const has = targets.kcal > 0
  const left = targets.kcal - totals.kcal
  const n = (v) => Math.round(v).toLocaleString('en-AU')
  const macros = [
    { name: 'Protein', v: totals.protein, t: targets.protein },
    { name: 'Carbs', v: totals.carbs, t: targets.carbs },
    { name: 'Fats', v: totals.fats, t: targets.fats },
  ]
  const most = Math.max(1, ...macros.map((m) => m.v))
  return (
    <Hero>
      <p className="font-display text-[clamp(36px,11vw,44px)] leading-[0.95] tabular-nums">
        {!has ? `${n(totals.kcal)} kcal eaten` : left >= 0 ? `${n(left)} kcal to go` : `${n(-left)} kcal over`}
      </p>
      {has ? (
        <p className="text-[14px] text-hero-muted mt-1 tabular-nums">{n(totals.kcal)} of {n(targets.kcal)} kcal eaten</p>
      ) : (
        <p className="text-[14px] text-hero-muted mt-1">
          No daily target yet. Your coach can set one, or{' '}
          <button onClick={onWorkOut} className="font-semibold text-on-hero underline underline-offset-2">work yours out</button>.
        </p>
      )}
      <div className="mt-3.5 space-y-2.5">
        {macros.map((m) => {
          const pct = m.t > 0 ? Math.min(1, m.v / m.t) : m.v / most
          return (
            <div key={m.name}>
              <div className="flex justify-between text-[13px] font-semibold">
                <span>{m.name}</span>
                <span className="text-hero-muted tabular-nums">{m.t > 0 ? `${n(m.v)} of ${n(m.t)} g` : `${n(m.v)} g`}</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-hero-track overflow-hidden">
                <div className="h-full rounded-full bg-on-hero transition-all" style={{ width: `${pct * 100}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </Hero>
  )
}

/* The plate: one slice per macro, sized by its share of the day's target calories, filled
   (by area) with what's been eaten so far. The open ring around it is calories. Needs all
   three macro targets; NutritionHero covers the rest. */
function Plate({ totals, targets, size }) {
  const c = 170
  const parts = [
    { key: 'protein', kcal: targets.protein * 4, frac: totals.protein / targets.protein, color: 'var(--protein)' },
    { key: 'carbs', kcal: targets.carbs * 4, frac: totals.carbs / targets.carbs, color: 'var(--carbs)' },
    { key: 'fats', kcal: targets.fats * 9, frac: totals.fats / targets.fats, color: 'var(--fats)' },
  ]
  const total = parts.reduce((t, p) => t + p.kcal, 0)
  const wedge = (r, a0, a1) => {
    const rad = (a) => ((a - 90) * Math.PI) / 180
    const [x0, y0] = [c + r * Math.cos(rad(a0)), c + r * Math.sin(rad(a0))]
    const [x1, y1] = [c + r * Math.cos(rad(a1)), c + r * Math.sin(rad(a1))]
    return `M${c},${c} L${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)},${y1.toFixed(1)} Z`
  }
  let a = 0
  const slices = parts.map((p) => {
    const span = (p.kcal / total) * 360
    const out = { ...p, a0: a + 1.5, a1: a + span - 1.5 }
    a += span
    return out
  })
  const R = 150
  const circ = 2 * Math.PI * R
  const arc = (circ * 320) / 360
  const kcalFrac = Math.max(0, Math.min(1, totals.kcal / targets.kcal))
  const dot = (-45 * Math.PI) / 180
  return (
    <svg width={size} height={size} viewBox="0 0 340 340" role="img" aria-label={`${Math.round(totals.kcal)} of ${targets.kcal} kcal eaten`} className="shrink-0 max-w-full h-auto">
      <g transform={`rotate(-25 ${c} ${c})`}>
        <circle cx={c} cy={c} r={R} fill="none" stroke="var(--surface-2)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${arc} ${circ}`} />
        {kcalFrac > 0 && <circle cx={c} cy={c} r={R} fill="none" stroke="var(--ink)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${arc * kcalFrac} ${circ}`} />}
      </g>
      <circle cx={c + R * Math.cos(dot)} cy={c + R * Math.sin(dot)} r="8" fill="var(--dot)" />
      <circle cx={c} cy={c} r="124" fill="var(--surface)" stroke="var(--line)" strokeWidth="2" />
      <circle cx={c} cy={c} r="112" fill="var(--bg)" />
      {slices.map((sl) => (
        <g key={sl.key}>
          <path d={wedge(104, sl.a0, sl.a1)} fill={sl.color} fillOpacity="0.22" />
          {sl.frac > 0 && <path d={wedge(104 * Math.sqrt(Math.min(1, sl.frac)), sl.a0, sl.a1)} fill={sl.color} />}
        </g>
      ))}
    </svg>
  )
}

function PlateCard({ totals, targets }) {
  const n = (v) => Math.round(v).toLocaleString('en-AU')
  const left = targets.kcal - totals.kcal
  const pct = Math.round((totals.kcal / targets.kcal) * 100)
  const macros = [
    { name: 'Protein', v: totals.protein, t: targets.protein, color: 'var(--protein)' },
    { name: 'Carbs', v: totals.carbs, t: targets.carbs, color: 'var(--carbs)' },
    { name: 'Fats', v: totals.fats, t: targets.fats, color: 'var(--fats)' },
  ]
  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <p className="leading-none">
          <span className="font-display text-[56px] md:text-[64px] text-ink tabular-nums">{n(totals.kcal)}</span>
          <span className="text-[16px] text-muted tabular-nums"> / {n(targets.kcal)} kcal</span>
        </p>
        <span className="inline-flex items-center h-8 px-3 rounded-full bg-tan text-on-tan text-[13px] font-bold tabular-nums mb-1.5">
          {left >= 0 ? `${n(left)} kcal left · ${pct}% eaten` : `${n(-left)} kcal over`}
        </span>
      </div>
      <div className="mt-4 flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
        <Plate totals={totals} targets={targets} size={260} />
        <div className="w-full flex-1 min-w-0 grid grid-cols-3 sm:grid-cols-1 gap-2.5">
          {macros.map((m) => (
            <div key={m.name} className="rounded-[16px] bg-surface-2 px-3 py-2.5 sm:px-4 sm:py-3">
              <p className="flex items-center gap-1.5 text-[12px] sm:text-[13px] font-semibold text-muted">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />{m.name}
              </p>
              <p className="mt-1 leading-none">
                <span className="font-display text-[22px] sm:text-[28px] text-ink tabular-nums">{n(m.v)}g</span>
                <span className="max-sm:block max-sm:mt-1 text-[12px] text-muted tabular-nums"><span className="sm:hidden">of </span><span className="max-sm:hidden"> / </span>{n(m.t)}g</span>
              </p>
              <p className="text-[12px] text-muted mt-1 tabular-nums">{m.v >= m.t ? 'Target hit' : `${n(m.t - m.v)}g left`}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="text-[12px] text-faint mt-3">Each slice is a target. The solid part is what you've eaten.</p>
    </Card>
  )
}

export default function FoodTab({
  client, setClient, showToast, foodLogs, setFoodLogs, refreshFoodLogs, savedMeals, setSavedMeals,
  nutritionTargets, setNutritionTargets, coachPlan, view, setView, addOpen, setAddOpen, onOpenAI,
  waterByDate, setWaterFor, loadWater,
}) {
  const today = toLocalDateStr()
  const [date, setDate] = useState(today)
  const [addMeal, setAddMeal] = useState(null)
  const [tdeeOpen, setTdeeOpen] = useState(false)
  const [editTarget, setEditTarget] = useState(null) // { food, item }
  const [editBusy, setEditBusy] = useState(false)

  // Meal plans and recipes. choice is the client's plan ({ plan_id, started_at }) or null;
  // undefined until it has loaded.
  const [library, setLibrary] = useState(null) // { recipes, plans }
  const [libraryFailed, setLibraryFailed] = useState(false)
  const [choice, setChoice] = useState(undefined)
  const [planItems, setPlanItems] = useState(null)
  const [planBusy, setPlanBusy] = useState(false)
  const [recipeOpen, setRecipeOpen] = useState(null) // { recipe, servings, meal, planItemId }
  const [recipeBusy, setRecipeBusy] = useState(false)
  const [tickBusyId, setTickBusyId] = useState(null)
  const [libraryTry, setLibraryTry] = useState(0)

  // Which plan the client is on. The library itself loads only when it is needed.
  useEffect(() => {
    let live = true
    fetchClientPlan(client.id)
      .then((c) => live && setChoice(c))
      .catch((e) => { console.error('Meal plan choice load error:', e); if (live) setChoice(null) })
    return () => { live = false }
  }, [client.id])

  // Recipes the coach put on a day of this client's log (client_recipe_days), last 60 days on.
  const [coachRecipes, setCoachRecipes] = useState([])
  useEffect(() => {
    let live = true
    supabase.from('client_recipe_days').select('id, recipe_id, day, meal_type').eq('client_id', client.id).gte('day', addDays(today, -60)).order('created_at')
      .then(({ data, error }) => { if (error) console.error('Coach recipes load error:', error); else if (live) setCoachRecipes(data ?? []) })
    return () => { live = false }
  }, [client.id, today])
  const dayCoachRecipes = coachRecipes.filter((r) => r.day === date)

  const needLibrary = (!!choice && !coachPlan) || view === 'plans' || view === 'recipes' || dayCoachRecipes.length > 0
  useEffect(() => {
    if (!needLibrary || library) return
    let live = true
    Promise.all([fetchRecipes(), fetchPlans()])
      .then(([recipes, plans]) => live && setLibrary({ recipes, plans }))
      .catch((e) => { console.error('Meal library load error:', e); if (live) setLibraryFailed(true) })
    return () => { live = false }
  }, [needLibrary, library, libraryTry])

  useEffect(() => {
    if (!choice?.plan_id) return
    let live = true
    fetchPlanItems(choice.plan_id).then((d) => live && setPlanItems(d)).catch((e) => console.error('Plan meals load error:', e))
    return () => { live = false }
  }, [choice?.plan_id])

  // Fresh food logs whenever the tab opens or the day changes.
  useEffect(() => { refreshFoodLogs(date) }, [date, refreshFoodLogs])

  const dayLogs = logsForDate(foodLogs, date)
  const totals = foodTotals(dayLogs)
  const targets = nutritionTargetsFor(client, nutritionTargets)
  // One plan at a time: a plan from the coach wins over a library plan the client started.
  const myPlan = !coachPlan && choice && library ? library.plans.find((p) => p.id === choice.plan_id) : null
  const dayType = planDayType(date)
  // A plan the coach set to start later shows from its start day.
  const planStart = planStartDay(choice)
  const planOn = !!myPlan && (!planStart || planStart <= date)
  const myDay = planOn && planItems && planItems[0]?.plan_id === myPlan.id ? planDay(planItems, library.recipes, dayType) : null
  const meals = MEAL_ORDER.map((type) => ({ type, items: dayLogs.filter((f) => (MEAL_ORDER.includes(f.meal_type?.toLowerCase()) ? f.meal_type.toLowerCase() : 'other') === type) })).filter((m) => m.items.length > 0)

  // One tap removes it; the toast offers Undo for a few seconds, which puts the same
  // values back as a new row.
  async function handleDeleteFood(food) {
    // Deleting the meal also removes its ingredients (on delete cascade).
    const { error } = await supabase.from('food_logs').delete().eq('id', food.id)
    if (error) {
      console.error('Delete food error:', error)
      showToast("Couldn't remove that. Try again.")
      return
    }
    setFoodLogs((prev) => prev.filter((f) => f.id !== food.id))
    showToast(`Removed ${food.food_name}`, { action: { label: 'Undo', onClick: () => undoDelete(food) } })
  }

  async function undoDelete(food) {
    const { log, error } = await restoreMeal(food)
    if (error) {
      console.error('Undo delete food error:', error)
      showToast("Couldn't put that back. Try adding it again.")
      return
    }
    setFoodLogs((prev) => [log, ...prev])
  }

  async function saveIngredient(grams) {
    if (!editTarget) return
    setEditBusy(true)
    const meal = editTarget.food
    const { log, removed, error } = await updateMealItem(meal, editTarget.item, grams)
    setEditBusy(false)
    if (error) {
      console.error('Update ingredient error:', error)
      showToast("Couldn't save that. Try again.")
      return
    }
    setEditTarget(null)
    if (removed) {
      setFoodLogs((prev) => prev.filter((f) => f.id !== meal.id))
      showToast(`Removed ${meal.food_name}`, { action: { label: 'Undo', onClick: () => undoDelete(meal) } })
      return
    }
    setFoodLogs((prev) => prev.map((f) => (f.id === log.id ? log : f)))
  }

  // Add a saved meal (or one dish from it) to the selected day, with its ingredients.
  async function handleAddMealItemsToLog(items) {
    try {
      const { added, error } = await logMeals({ clientId: client.id, date, meals: items })
      if (added.length > 0) setFoodLogs((prev) => [...added, ...prev])
      if (error) {
        console.error('Add meal error:', error)
        showToast("Couldn't add that to your log. Try again.")
        return
      }
      refreshFoodLogs(date)
      setView('log')
      showToast(`Added to ${date === today ? 'today' : formatDateLabel(date)}`)
    } catch (e) {
      console.error('Add meal exception:', e)
      showToast("Couldn't add that to your log. Try again.")
    }
  }

  async function handleDeleteSavedMeal(id) {
    if (!window.confirm("Delete this saved meal? You can't undo this.")) return
    try {
      const { error } = await supabase.from('saved_meals').delete().eq('id', id)
      if (error) throw error
      setSavedMeals((prev) => prev.filter((m) => m.id !== id))
    } catch (e) {
      console.error('Delete saved meal error:', e)
      showToast("Couldn't delete that meal. Try again.")
    }
  }

  // Log a recipe (from Recipes, a plan, or today's plan) with all its ingredients.
  async function logRecipe(recipe, servings, mealType, planItemId) {
    const { added, error } = await logMeals({ clientId: client.id, date, meals: [recipeAsMeal(recipe, recipe.recipe_ingredients, servings, mealType, planItemId)] })
    if (added.length > 0) setFoodLogs((prev) => [...added, ...prev])
    if (error) {
      console.error('Log recipe error:', error)
      showToast("Couldn't add that to your log. Try again.")
      return false
    }
    refreshFoodLogs(date)
    return true
  }

  // Only a meal from the client's own plan counts as ticking it off.
  const planItemFor = (m) => (m?.item && m.item.plan_id === choice?.plan_id ? m.item.id : null)

  async function addFromRecipeSheet({ servings, meal }) {
    const { recipe, planItemId } = recipeOpen
    setRecipeBusy(true)
    const ok = await logRecipe(recipe, servings, meal, planItemId)
    setRecipeBusy(false)
    if (!ok) return
    setRecipeOpen(null)
    setView('log')
    showToast(`Added to ${meal} ${date === today ? 'today' : `on ${formatDateLabel(date)}`}`)
  }

  async function tickMeal(m) {
    setTickBusyId(m.item.id)
    const ok = await logRecipe(m.recipe, m.servings, m.item.meal_type, m.item.id)
    setTickBusyId(null)
    if (ok) showToast(`${capitalise(m.item.meal_type)} ticked off`)
  }

  function openPlanMeal(m) {
    setRecipeOpen({ recipe: m.recipe, servings: m.servings, meal: m.item.meal_type, planItemId: planItemFor(m) })
  }

  // Starting a plan with no daily target yet makes the plan's daily average the target, so
  // ticking off every meal lands on it.
  async function handleStartPlan(plan) {
    setPlanBusy(true)
    const { choice: next, error } = await startPlan(client.id, plan.id)
    if (error) {
      setPlanBusy(false)
      console.error('Start plan error:', error)
      showToast("Couldn't start that plan. Try again.")
      return false
    }
    let setTargets = false
    if (!client.calorie_target) {
      const t = { calories: plan.avg_calories, protein: plan.avg_protein_g, carbs: plan.avg_carbs_g, fats: plan.avg_fats_g }
      const { error: tErr } = await supabase.from('clients')
        .update({ calorie_target: t.calories, protein_target_g: t.protein, carbs_target_g: t.carbs, fats_target_g: t.fats })
        .eq('id', client.id)
      if (tErr) console.error('Plan targets error:', tErr)
      else {
        setTargets = true
        setNutritionTargets(t)
        setClient((prev) => ({ ...prev, calorie_target: t.calories, protein_target_g: t.protein, carbs_target_g: t.carbs, fats_target_g: t.fats }))
      }
    }
    setPlanBusy(false)
    setPlanItems(null)
    setChoice(next)
    setView('log')
    setDate(today)
    showToast(setTargets ? "Plan started. Your daily targets now match it." : "Plan started. Today's meals are on your food log.")
    return true
  }

  async function handleStopPlan() {
    const was = myPlan
    setPlanBusy(true)
    const { error } = await stopPlan(client.id)
    setPlanBusy(false)
    if (error) {
      console.error('Stop plan error:', error)
      showToast("Couldn't stop that plan. Try again.")
      return false
    }
    setChoice(null)
    setPlanItems(null)
    showToast('Plan stopped', was ? { action: { label: 'Undo', onClick: () => handleStartPlan(was) } } : undefined)
    return true
  }

  function openAdd(meal) {
    setAddMeal(meal)
    setAddOpen(true)
  }

  return (
    <div className="px-4 md:px-8 pt-[max(env(safe-area-inset-top),24px)] md:pt-10 space-y-5">
      <div className="flex items-center justify-between gap-3 px-1">
        <h1 className="font-display text-[40px] md:text-[48px] leading-none text-ink">Nutrition</h1>
        <div className="flex items-center gap-1">
          <button onClick={() => setDate(addDays(date, -1))} aria-label="Previous day" className="w-9 h-9 rounded-full flex items-center justify-center text-ink hover:bg-surface-2"><ChevronLeft size={20} /></button>
          <span className="text-[15px] font-bold text-ink min-w-[64px] text-center">{date === today ? 'Today' : formatShortDate(date)}</span>
          <button onClick={() => { const n = addDays(date, 1); if (n <= today) setDate(n) }} disabled={date >= today} aria-label="Next day" className="w-9 h-9 rounded-full flex items-center justify-center text-ink hover:bg-surface-2 disabled:opacity-30"><ChevronRight size={20} /></button>
        </div>
      </div>

      <Segmented
        value={view}
        onChange={setView}
        className="[&>button]:px-2 md:max-w-[480px]"
        options={[
          { value: 'log', label: 'Food log' },
          { value: 'plans', label: 'Plans' },
          { value: 'recipes', label: 'Recipes' },
          ...(savedMeals.length > 0 ? [{ value: 'saved', label: 'Saved' }] : []),
        ]}
      />

      {(view === 'plans' || view === 'recipes') && !library ? (
        libraryFailed ? (
          <div className="text-center py-8 space-y-3">
            <p className="text-[15px] text-muted">Couldn't load the {view === 'plans' ? 'meal plans' : 'recipes'}.</p>
            <Button variant="secondary" onClick={() => { setLibraryFailed(false); setLibraryTry((n) => n + 1) }}>Try again</Button>
          </div>
        ) : (
          <div className="flex justify-center py-12"><Mark size={36} className="animate-pulse" /></div>
        )
      ) : view === 'plans' ? (
        <div className="space-y-3 max-w-[720px]">
          {coachPlan && <MealPlanCard plan={coachPlan} />}
          <PlansView
            plans={library.plans}
            recipes={library.recipes}
            choice={coachPlan ? null : choice}
            startSex={(myPlan || closestPlan(library.plans, targets.kcal))?.sex}
            startGoal={(myPlan || closestPlan(library.plans, targets.kcal))?.goal}
            targetKcal={targets.kcal}
            onWorkOut={coachPlan ? null : () => setTdeeOpen(true)}
            busy={planBusy}
            onStart={coachPlan ? null : handleStartPlan}
            onStop={handleStopPlan}
            onOpenRecipe={openPlanMeal}
            note={coachPlan ? 'Your coach set your meal plan, so these are here for ideas. Any recipe can still go on your food log.' : null}
          />
          {/* Help with what to eat, and (without a coach's plan) working out a daily target. */}
          <div className={`grid gap-2 ${coachPlan ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <Button variant="secondary" size="lg" onClick={onOpenAI} className="!bg-transparent !px-2 whitespace-nowrap"><Sparkles size={18} /> AI meal ideas</Button>
            {!coachPlan && <Button variant="secondary" size="lg" onClick={() => setTdeeOpen(true)} className="!bg-transparent !px-2 whitespace-nowrap"><Calculator size={18} /> Calories</Button>}
          </div>
        </div>
      ) : view === 'recipes' ? (
        <div className="max-w-[720px]"><RecipesView recipes={library.recipes} onOpen={(r) => setRecipeOpen({ recipe: r, servings: 1, meal: r.meal_type, planItemId: null })} /></div>
      ) : view === 'saved' && savedMeals.length > 0 ? (
        <div className="max-w-[720px]"><SavedMeals savedMeals={savedMeals} onAddItems={handleAddMealItemsToLog} onDelete={handleDeleteSavedMeal} /></div>
      ) : (
        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
          <div className="flex flex-col gap-3 lg:gap-5 lg:col-span-8">
          {targets.kcal > 0 && targets.protein > 0 && targets.carbs > 0 && targets.fats > 0
            ? <PlateCard totals={totals} targets={targets} />
            : <NutritionHero totals={totals} targets={targets} onWorkOut={() => setTdeeOpen(true)} />}

          <div className="lg:hidden"><Button size="lg" block onClick={() => openAdd(null)}><Plus size={20} /> Log food</Button></div>

          {library && dayCoachRecipes.length > 0 && (
            <Card padded={false} className="overflow-hidden">
              <p className="px-4 pt-3.5 pb-2 text-[13px] font-semibold text-muted">From your coach for {date === today ? 'today' : 'this day'}</p>
              <ul className="divide-y divide-line border-t border-line">
                {dayCoachRecipes.map((row) => {
                  const recipe = library.recipes.find((r) => r.id === row.recipe_id)
                  if (!recipe) return null
                  return (
                    <li key={row.id}>
                      <button onClick={() => setRecipeOpen({ recipe, servings: 1, meal: row.meal_type, planItemId: null })} className="w-full flex items-center gap-3 px-4 py-3 text-left">
                        <RecipeThumb recipe={recipe} size={48} />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[13px] font-semibold text-muted">{capitalise(row.meal_type)}</span>
                          <span className="block text-[15px] font-bold text-ink truncate">{recipe.name}</span>
                          <span className="block text-[13px] text-muted tabular-nums">{Math.round(recipe.calories || 0).toLocaleString('en-AU')} kcal · P {Math.round(Number(recipe.protein_g) || 0)}g</span>
                        </span>
                        <ChevronRight size={16} className="text-faint shrink-0" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}

          <TodaysPlan
            plan={planOn ? myPlan : null}
            day={myDay}
            dayType={dayType}
            isToday={date === today}
            dayLogs={dayLogs}
            busyId={tickBusyId}
            onTick={tickMeal}
            onUntick={handleDeleteFood}
            onOpen={openPlanMeal}
          />

          {meals.length > 0 && (
            <Card padded={false} className="divide-y divide-line overflow-hidden">
              {meals.map(({ type, items }) => {
                const t = foodTotals(items)
                return (
                  <div key={type} className="divide-y divide-line">
                    <div className="flex items-center gap-2 pl-4 pr-2 pt-3 pb-1.5">
                      <p className="flex-1 text-[13px] font-semibold text-muted">{capitalise(type)}</p>
                      <span className="text-[13px] font-bold text-ink tabular-nums">{t.kcal.toLocaleString('en-AU')} kcal</span>
                      <button onClick={() => openAdd(type)} aria-label={`Add to ${type}`} className="w-8 h-8 rounded-full flex items-center justify-center text-ink hover:bg-surface-2"><Plus size={18} /></button>
                    </div>
                    {items.map((f) => (
                      <FoodRow key={f.id} food={f} onDelete={handleDeleteFood} onEditItem={(food, item) => setEditTarget({ food, item })} />
                    ))}
                  </div>
                )
              })}
            </Card>
          )}

          </div>

          {/* Phones: water and plan notes after the meals. Desktop: a column on the right. */}
          <div className="flex flex-col gap-3 lg:gap-5 lg:col-span-4">
            <div className="max-lg:hidden"><Button size="lg" block onClick={() => openAdd(null)}><Plus size={20} /> Log food</Button></div>
            <WaterCard client={client} date={date} showToast={showToast} logs={waterByDate[date]} setLogs={(update) => setWaterFor(date, update)} onLoad={loadWater} />
            {coachPlan && <MealPlanCard plan={coachPlan} />}
            {myPlan && !planOn && planStart > today && (
              <Card className="text-[15px] text-ink">Your meal plan, <span className="font-bold">{myPlan.name}</span>, starts {formatShortDate(planStart)}.</Card>
            )}
          </div>
        </div>
      )}

      {addOpen && (
        <AddFoodSheet
          onClose={() => setAddOpen(false)}
          date={date}
          defaultMeal={addMeal}
          client={client}
          onAdded={(row, opts = {}) => {
            if (row) setFoodLogs((prev) => [row, ...prev])
            if (opts.quiet) return
            refreshFoodLogs(date)
            showToast(opts.copied ? `Copied ${opts.copied} ${opts.copied === 1 ? 'item' : 'items'} to ${opts.meal === 'other' ? 'your log' : opts.meal}` : `Added ${row.food_name}`)
          }}
        />
      )}
      {recipeOpen && (
        <RecipeSheet
          key={`${recipeOpen.recipe.id}:${recipeOpen.planItemId ?? ''}`}
          open
          recipe={recipeOpen.recipe}
          servings={recipeOpen.servings}
          meal={recipeOpen.meal}
          busy={recipeBusy}
          onClose={() => setRecipeOpen(null)}
          onAdd={addFromRecipeSheet}
          addLabel={recipeOpen.planItemId ? 'Tick off and log' : undefined}
        />
      )}
      <EditIngredientSheet
        key={editTarget?.item?.id ?? 'none'}
        target={editTarget}
        onClose={() => setEditTarget(null)}
        busy={editBusy}
        onSave={saveIngredient}
        onRemove={() => saveIngredient(null)}
      />
      <TdeeSheet
        open={tdeeOpen}
        onClose={() => setTdeeOpen(false)}
        client={client}
        currentKcal={targets.kcal}
        onSaved={(t) => {
          setNutritionTargets(t)
          setClient((prev) => ({ ...prev, calorie_target: t.calories, protein_target_g: t.protein, carbs_target_g: t.carbs, fats_target_g: t.fats }))
          showToast('New targets saved')
        }}
      />
    </div>
  )
}

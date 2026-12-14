// Calendar: what the coach can add on a day. The chooser (a session, a meal plan from that
// day, a recipe on that day, daily targets, a habit from that day) and the recipe and habit
// sheets. Sessions use the Calendar's own sheet; meal plans use MealPlanPicker.
import { useEffect, useState } from 'react'
import { Dumbbell, BookOpen, Utensils, Target, Repeat, ChevronRight, Search, Check } from 'lucide-react'
import { Sheet, Button, Field } from '../../ui'
import { supabase } from '../../supabase'
import { formatShortDate } from '../../client/dates.js'
import { fetchRecipes } from '../../lib/mealLibrary'
import { MEAL_TYPES } from '../../lib/recipes'
import { RecipeThumb } from '../../lib/RecipePhoto'
import { capitalise } from '../../client/foods'
import { isWaterHabit, clientsWithHabit, WATER_NOTE } from '../../lib/habitRules'

function Option({ icon: Icon, title, hint, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-3 py-3 rounded-[14px] text-left hover:bg-surface-2 transition-colors">
      <span className="w-10 h-10 rounded-[12px] bg-accent-soft text-accent flex items-center justify-center shrink-0"><Icon size={18} /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-bold text-ink">{title}</span>
        <span className="block text-[13px] text-muted">{hint}</span>
      </span>
      <ChevronRight size={18} className="text-faint shrink-0" />
    </button>
  )
}

export function AddChooser({ open, date, clientFirst, onClose, onPick }) {
  if (!date) return null
  const day = formatShortDate(date)
  return (
    <Sheet open={open} onClose={onClose} title={`Add on ${day}`}>
      <p className="px-3 pt-1 pb-1 text-[13px] font-semibold text-muted">Training</p>
      <Option icon={Dumbbell} title="A session" hint={`From ${clientFirst}'s block or any of your programs`} onClick={() => onPick('session')} />
      <p className="px-3 pt-3 pb-1 text-[13px] font-semibold text-muted">Nutrition</p>
      <Option icon={BookOpen} title="A meal plan" hint={`Starts on ${day}`} onClick={() => onPick('plan')} />
      <Option icon={Utensils} title="A recipe" hint={`On ${clientFirst}'s food log for ${day}`} onClick={() => onPick('recipe')} />
      <Option icon={Target} title="Daily targets" hint="Calories and macros, on the Nutrition tab" onClick={() => onPick('targets')} />
      <p className="px-3 pt-3 pb-1 text-[13px] font-semibold text-muted">Habits</p>
      <Option icon={Repeat} title="A habit" hint={`Shows in ${clientFirst}'s app from ${day}`} onClick={() => onPick('habit')} />
    </Sheet>
  )
}

// One recipe on one day of the client's food log. They open it there and can log it.
export function RecipeDaySheet({ open, date, clientId, clientFirst, onClose, onAdded }) {
  const [recipes, setRecipes] = useState(null)
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState(null)
  const [meal, setMeal] = useState('lunch')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => {
    if (!open) return
    let live = true
    fetchRecipes().then((r) => live && setRecipes(r)).catch((e) => { console.error('Recipes load error:', e); if (live) setRecipes([]) })
    return () => { live = false }
  }, [open])
  const q = search.trim().toLowerCase()
  const list = (recipes ?? []).filter((r) => !q || r.name.toLowerCase().includes(q)).slice(0, 60)
  async function save() {
    setSaving(true)
    setError(null)
    const { data, error: err } = await supabase.from('client_recipe_days').insert({ client_id: clientId, recipe_id: picked.id, day: date, meal_type: meal }).select('id, recipe_id, day, meal_type').single()
    setSaving(false)
    if (err) { console.error('Add recipe day error:', err); setError("Couldn't add it. Try again."); return }
    onAdded(data)
    onClose()
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`A recipe for ${formatShortDate(date)}`}
      footer={<Button block size="lg" disabled={!picked || saving} onClick={save}>{saving ? 'Adding' : picked ? `Add ${picked.name}` : 'Pick a recipe'}</Button>}
    >
      <p className="text-[14px] text-muted -mt-1 mb-3">It shows on {clientFirst}'s food log for that day, ready to open and log.</p>
      <label className="relative block mb-3">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search recipes" className="w-full h-11 pl-11 pr-4 rounded-full border border-line-strong bg-surface text-ink placeholder:text-faint outline-none focus:border-accent" />
      </label>
      {picked && (
        <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Meal">
          {MEAL_TYPES.map((m) => (
            <button key={m} type="button" aria-pressed={meal === m} onClick={() => setMeal(m)} className={`h-9 px-3.5 rounded-full text-sm font-bold transition-colors ${meal === m ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted hover:text-ink'}`}>{capitalise(m)}</button>
          ))}
        </div>
      )}
      {!recipes ? (
        <div className="h-32 rounded-[16px] bg-surface-2 animate-pulse" />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted text-center py-6">No recipes match.</p>
      ) : (
        <ul className="space-y-1">
          {list.map((r) => {
            const on = picked?.id === r.id
            return (
              <li key={r.id}>
                <button type="button" onClick={() => { setPicked(r); setMeal(r.meal_type || 'lunch') }} aria-pressed={on} className={`w-full flex items-center gap-3 px-2 py-2 rounded-[14px] text-left transition-colors ${on ? 'bg-accent-soft' : 'hover:bg-surface-2'}`}>
                  <RecipeThumb recipe={r} size={44} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold text-ink truncate">{r.name}</span>
                    <span className="block text-[13px] text-muted tabular-nums">{capitalise(r.meal_type)} · {Math.round(r.calories || 0).toLocaleString('en-AU')} kcal</span>
                  </span>
                  {on && <Check size={18} className="text-accent shrink-0" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {error && <p role="alert" className="text-[13px] font-semibold text-bad mt-3">{error}</p>}
    </Sheet>
  )
}

const ICONS = ['✅', '💧', '🏃', '💪', '🥗', '😴', '🧘', '📚', '🚫', '🎯', '⚡', '🌅']
const FREQUENCIES = [
  { label: 'Daily', value: 'Daily', target: 7 },
  { label: '5 times a week', value: '5x per week', target: 5 },
  { label: '4 times a week', value: '4x per week', target: 4 },
  { label: '3 times a week', value: '3x per week', target: 3 },
  { label: 'Weekdays', value: 'Weekdays only', target: 5 },
]
const STARTERS = [
  { name: '10k steps', icon: '🏃' },
  { name: '8 hours of sleep', icon: '😴' },
  { name: 'Protein at every meal', icon: '🥗' },
  { name: 'Stretch for 10 minutes', icon: '🧘' },
]

// A habit for this client that shows in their app from the day picked (habits.starts_on).
export function HabitSheet({ open, date, clientId, clientFirst, coachId, onClose, onAdded }) {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('✅')
  const [freq, setFreq] = useState('Daily')
  const [startsOn, setStartsOn] = useState(date)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    const f = FREQUENCIES.find((x) => x.value === freq) ?? FREQUENCIES[0]
    if (isWaterHabit(name)) { setError(WATER_NOTE); return }
    setSaving(true)
    setError(null)
    if ((await clientsWithHabit([clientId], name)).size) { setSaving(false); setError('They already have this habit.'); return }
    const { data, error: err } = await supabase.from('habits')
      .insert({ name: name.trim(), description: '', icon, frequency: f.value, target_per_week: f.target, client_id: clientId, created_by: coachId, is_active: true, starts_on: startsOn })
      .select('*').single()
    setSaving(false)
    if (err) { console.error('Add habit error:', err); setError("Couldn't add the habit. Try again."); return }
    onAdded(data)
    onClose()
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`A habit for ${clientFirst}`}
      footer={<Button block size="lg" disabled={!name.trim() || !startsOn || saving} onClick={save}>{saving ? 'Adding' : `Add from ${formatShortDate(startsOn)}`}</Button>}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button key={s.name} type="button" onClick={() => { setName(s.name); setIcon(s.icon) }} className="h-9 px-3.5 rounded-full text-[13px] font-bold bg-surface-2 text-ink hover:brightness-95">{s.icon} {s.name}</button>
          ))}
        </div>
        <Field label="Habit" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. 10k steps" />
        <div>
          <p className="text-sm font-semibold text-ink mb-2">Icon</p>
          <div className="flex flex-wrap gap-1.5">
            {ICONS.map((i) => (
              <button key={i} type="button" aria-pressed={icon === i} onClick={() => setIcon(i)} className={`w-11 h-11 rounded-full text-[18px] flex items-center justify-center ${icon === i ? 'bg-accent-soft ring-2 ring-accent' : 'bg-surface-2'}`}>{i}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink mb-2">How often</p>
          <div className="flex flex-wrap gap-2">
            {FREQUENCIES.map((f) => (
              <button key={f.value} type="button" aria-pressed={freq === f.value} onClick={() => setFreq(f.value)} className={`h-9 px-3.5 rounded-full text-sm font-bold transition-colors ${freq === f.value ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted hover:text-ink'}`}>{f.label}</button>
            ))}
          </div>
        </div>
        <Field label="Starts" type="date" value={startsOn} onChange={(e) => e.target.value && setStartsOn(e.target.value)} />
        {error && <p role="alert" className="text-[13px] font-semibold text-bad">{error}</p>}
      </div>
    </Sheet>
  )
}

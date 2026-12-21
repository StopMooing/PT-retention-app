// Asking the AI about food: a photo (mode food_photo) or words (mode food_text, api/_foodText.js).
// Returns the parsed reply, or throws an Error whose `shown` is safe to show the client.
import { supabase } from '../supabase'
import { parseAiJson, MEAL_ORDER } from './foods'

export async function askFoodAi(body) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw Object.assign(new Error('Not signed in'), { shown: 'Sign in again to use this.' })
  let res
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    })
  } catch {
    throw Object.assign(new Error('offline'), { shown: "That didn't come through. Check your signal and try again." })
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw Object.assign(new Error(data.error || 'failed'), {
      shown: res.status === 400 || res.status === 429 ? data.error : "That didn't come through. Check your signal and try again.",
    })
  }
  return data
}

// Meals from the AI ready to review: every ingredient keeps the numbers it arrived with
// (base), so changing the grams always scales from them and never drifts.
export function toReviewMeals(meals, fallbackMeal) {
  return (meals || []).map((m) => ({
    name: String(m.name || 'Meal').slice(0, 80),
    meal_type: MEAL_ORDER.includes(m.meal_type) && m.meal_type !== 'other' ? m.meal_type : fallbackMeal,
    ingredients: (m.ingredients || [])
      .filter((i) => i && (i.label || i.name) && Number(i.grams) > 0)
      .map((i) => {
        const it = { ...i, label: String(i.label || i.name), grams: Math.round(Number(i.grams)) }
        return { ...it, base: it }
      }),
  })).filter((m) => m.ingredients.length > 0)
}

// A photo reply is one meal as JSON text, already checked against the food database.
export function photoReplyToMeals(text) {
  const parsed = parseAiJson(text || '')
  return { meals: parsed?.meals ?? [], note: parsed?.note || '' }
}

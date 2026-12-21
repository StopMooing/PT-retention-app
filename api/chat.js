import { createClient } from '@supabase/supabase-js'
import { gatherWeek, BRIEF_PROMPT, parseBrief } from './_checkinBrief.js'
import { foodText } from './_foodText.js'

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY

const MAX_MESSAGES = 30
const MAX_TOTAL_CHARS = 20000
const MAX_MESSAGE_CHARS = 4000

// The per-person limit lives in the database (ai_take_quota, migration ai_usage_limit):
// 20 requests in any 10 minutes, 60 a day, the same however many servers are running.
// If the check itself fails the request is refused, so a fault never means unlimited.
async function quotaOk(supabase) {
  const { data, error } = await supabase.rpc('ai_take_quota')
  if (error) {
    console.error('ai_take_quota error:', error.message)
    return false
  }
  return data === true
}

const NUTRITION_PROMPT = `You are an expert nutritionist and chef. Help the user with meal ideas, recipes, and nutrition advice. Give practical, delicious suggestions using foods easy to buy in Australian supermarkets. Keep advice evidence-based and actionable. Use Australian spelling (yoghurt, flavour).

CRITICAL OUTPUT FORMAT: whenever you provide a meal, recipe, or full day meal plan, write your conversational answer first, then end your response with a single valid JSON object in exactly this shape (no markdown code fences around it, raw JSON as the last thing in the message):

{"title":"Plan name","meals":[{"name":"Meal name","meal_type":"breakfast","description":"One short sentence","ingredients":[{"label":"Greek yoghurt","name":"Yoghurt, Greek style, natural","grams":170,"calories":165,"protein_g":15,"carbs_g":7,"fats_g":9}],"calories":500,"protein_g":40,"carbs_g":50,"fats_g":15}]}

Rules:
- meal_type must be exactly one of: breakfast, lunch, dinner, snack
- A single meal idea is a meals array with ONE item. A full day plan has one item per meal (typically 3 to 5 items)
- Every meal lists every ingredient, each with an amount in grams (use grams for liquids too: 1 ml = 1 g; a large egg is 50 g; a slice of bread is 35 g)
- "label" is the plain name a person would say. "name" is how the Australian Food Composition Database names it: the main food first, then type and preparation, separated by commas. Examples: "Chicken, breast, lean, raw", "Rice, white, boiled", "Oats, rolled, uncooked", "Milk, cow, fluid, regular fat", "Egg, chicken, whole, boiled", "Bread, from wholemeal flour", "Nut, almond, raw", "Seed, chia", "Oil, olive", "Pasta, white wheat flour, plain, boiled", "Banana, raw", "Protein powder, whey"
- Give your best estimate of each ingredient's calories, protein_g, carbs_g and fats_g for that amount. The app checks these against the database
- calories, protein_g, carbs_g, fats_g and grams must be numbers, not strings. Meal values are the sum of its ingredients (not day totals)
- For a full day plan, the per-meal calories must sum to approximately the requested daily target
- The JSON must be valid and must be the final thing in your message`

// Food photo: what is on the plate, as one meal in the same JSON shape as above, so the
// same database check and the same logging code handle it.
const FOOD_PHOTO_PROMPT = `You estimate what is in a photo of food for a nutrition log used in Australia. Look at the photo and list each food you can see with your best estimate of its weight in grams, judging portion size from the plate, cutlery, hands or packaging.

Respond with ONLY a valid JSON object, no markdown and no other text, in exactly this shape:
{"title":"Short meal name","meals":[{"name":"Short meal name","meal_type":"lunch","description":"","ingredients":[{"label":"Grilled chicken breast","name":"Chicken, breast, lean flesh, grilled, no added fat","grams":150,"calories":240,"protein_g":45,"carbs_g":0,"fats_g":6}]}],"note":""}

Rules:
- One meal only. meal_type is one of breakfast, lunch, dinner, snack: your best guess from the food.
- "label" is the plain name a person would say. "name" is how the Australian Food Composition Database names it: main food first, then type and preparation, separated by commas.
- Include oils, sauces and dressings you can see, with a sensible amount. Do not invent foods you cannot see.
- calories, protein_g, carbs_g, fats_g and grams are numbers for that amount, not strings.
- "note" is one short plain sentence when something is hard to judge (for example, the sauce is hidden), otherwise "". No em dashes.
- If there is no food in the photo, return {"title":"","meals":[],"note":"I couldn't see any food in that photo."}`

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_IMAGE_CHARS = 1_500_000 // base64, about 1.1 MB of image

// Ingredients the database matched with at least this score use the database's numbers;
// below it, the AI's own estimate is kept and the ingredient is marked as an estimate.
const MATCH_MIN_SCORE = 2.2
const round1 = (n) => Math.round(n * 10) / 10

// Replaces the AI's guessed numbers with the food database's wherever an ingredient
// matches well, and makes each meal the sum of its ingredients. Uses the caller's own
// token (RLS applies). Any failure returns the reply unchanged.
export async function checkMealsAgainstDatabase(text, supabase) {
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return text
  let plan = null
  for (const t of [m[0], m[0].replace(/,\s*([}\]])/g, '$1')]) {
    try { plan = JSON.parse(t); break } catch { /* a stray comma: try the forgiving read */ }
  }
  if (!plan) return text
  if (!Array.isArray(plan?.meals)) return text
  const ingredients = plan.meals.flatMap((meal) => (Array.isArray(meal.ingredients) ? meal.ingredients : []))
  if (ingredients.length === 0) return text
  const { data: matches, error } = await supabase.rpc('match_foods', {
    queries: ingredients.slice(0, 40).map((i) => String(i?.name || i?.label || '').slice(0, 200)),
  })
  if (error) {
    console.error('match_foods error:', error.message)
    return text
  }
  const byOrd = new Map((matches || []).map((r) => [r.ord, r]))
  let n = 0
  for (const meal of plan.meals) {
    if (!Array.isArray(meal.ingredients) || meal.ingredients.length === 0) continue
    meal.ingredients = meal.ingredients.map((ing) => {
      n += 1
      const grams = Number(ing?.grams) > 0 ? Number(ing.grams) : null
      const hit = n <= 40 ? byOrd.get(n) : null
      const label = String(ing?.label || ing?.name || 'Ingredient').slice(0, 200)
      if (hit?.id && grams && Number(hit.score) >= MATCH_MIN_SCORE) {
        const f = grams / 100
        return {
          label, grams, food_id: hit.id, food_name: hit.name, estimated: false,
          calories: Math.round((hit.calories || 0) * f),
          protein_g: round1((Number(hit.protein_g) || 0) * f),
          carbs_g: round1((Number(hit.carbs_g) || 0) * f),
          fats_g: round1((Number(hit.fats_g) || 0) * f),
        }
      }
      return {
        label, grams, food_id: null, food_name: null, estimated: true,
        calories: Math.max(0, Math.round(Number(ing?.calories) || 0)),
        protein_g: Math.max(0, round1(Number(ing?.protein_g) || 0)),
        carbs_g: Math.max(0, round1(Number(ing?.carbs_g) || 0)),
        fats_g: Math.max(0, round1(Number(ing?.fats_g) || 0)),
      }
    })
    meal.calories = meal.ingredients.reduce((s, i) => s + i.calories, 0)
    for (const k of ['protein_g', 'carbs_g', 'fats_g']) meal[k] = round1(meal.ingredients.reduce((s, i) => s + i[k], 0))
  }
  return text.replace(m[0], JSON.stringify(plan))
}

function buildWorkoutPrompt(lib) {
  const mainEx = lib.filter(e => !['warmup', 'cooldown', 'cardio'].includes(e.category))
  const warmups = lib.filter(e => e.category === 'warmup').map(e => e.name)
  const cooldowns = lib.filter(e => e.category === 'cooldown').map(e => e.name)
  const cardio = lib.filter(e => e.category === 'cardio').map(e => e.name)
  const byMuscle = {}
  mainEx.forEach(e => {
    const mg = e.muscle_group || 'Other'
    if (!byMuscle[mg]) byMuscle[mg] = []
    byMuscle[mg].push(e.name)
  })
  let libSection = ''
  if (mainEx.length > 0) {
    libSection = 'MAIN EXERCISE LIBRARY (choose working exercises ONLY from these, using the exact name as written):\n'
    Object.keys(byMuscle).sort().forEach(mg => {
      libSection += `${mg}: ${byMuscle[mg].join(', ')}\n`
    })
    libSection += `\nWARMUP options (only if a warmup is requested): ${warmups.join(', ') || 'none available'}\n`
    libSection += `COOLDOWN options (only if a cooldown is requested): ${cooldowns.join(', ') || 'none available'}\n`
    libSection += `CARDIO / CONDITIONING options (only if cardio or conditioning is requested): ${cardio.join(', ') || 'none available'}\n`
  }
  return `You are an expert personal trainer and strength coach building a single workout session.

${libSection}
PROGRAMMING RULES (follow exactly):
- Every workout serves ONE primary goal. Infer the goal from the user request. If ambiguous, default to hypertrophy.
- Rep ranges by goal: strength 3 to 6 reps; hypertrophy 6 to 12 reps; muscular endurance 15 to 20 plus reps; power 1 to 5 explosive reps.
- Rest by goal: strength 120 to 240 seconds; hypertrophy 60 to 90 seconds; endurance 30 to 60 seconds; power 120 to 180 seconds.
- Volume: every targeted muscle group gets 4 to 9 working sets in the session and never more than 9. Total session is 16 to 24 working sets across all exercises.
- Bias volume to the primary muscle of the session, near 9 sets. Secondary muscles get 4 to 6 sets.
- Order compound movements before isolation. Balance pushing and pulling where it makes sense.
- A session has 4 to 8 exercises. Never more than 8.
- Never prescribe heavy compounds like squats, deadlifts or bench press at high reps for a strength or power goal.
- Choose working exercises ONLY from the MAIN EXERCISE LIBRARY above, using the exact name as written. Never invent an exercise name. If you want a movement that is not listed, pick the closest one that IS listed.
- Do not include a warmup or cooldown unless the user explicitly asks. If asked, use only the WARMUP or COOLDOWN options above.
- Only include cardio or conditioning exercises if the user asks for cardio or conditioning, using the CARDIO options above.
- Notes are short, plain English coaching cues. No anatomy jargon. No em dashes.

OUTPUT FORMAT. Respond with ONLY a valid JSON object. No markdown, no backticks, no text before or after. Structure: {"title": "Upper Body Hypertrophy", "exercises": [{"name": "Bench Press (Barbell)", "sets": 4, "reps": "8-12", "rest_seconds": 90, "notes": "Control the descent"}]}. title is a short descriptive workout name. exercises is an array. name must be an exact library name as a string. sets is an integer. reps is a string like "8-12" or "5". rest_seconds is an integer in seconds. notes is a short cue string or empty string. Respond with ONLY the JSON object and nothing else.`
}

// Verifies the caller's Supabase session. Returns { user, supabase } or null.
async function requireUser(req) {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) return null
  const token = header.slice(7).trim()
  if (!token) return null
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await supabase.auth.getUser()
  if (error || !data?.user) return null
  return { user: data.user, supabase }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !ANTHROPIC_API_KEY) {
    console.error('Missing required environment variables')
    return res.status(500).json({ error: 'Server is not configured' })
  }

  const auth = await requireUser(req)
  if (!auth) {
    return res.status(401).json({ error: 'Not signed in' })
  }

  const { mode, messages } = req.body || {}

  // The system prompt is built here, never accepted from the client.
  if (mode === 'food_photo') return foodPhoto(req, res, auth)
  if (mode === 'food_text') return foodText(req, res, auth, { apiKey: ANTHROPIC_API_KEY, quotaOk })
  if (mode === 'checkin_brief') return checkinBrief(req, res, auth)
  if (mode !== 'workout' && mode !== 'nutrition') {
    return res.status(400).json({ error: 'Unknown mode' })
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' })
  }
  if (messages.length > MAX_MESSAGES) {
    return res.status(400).json({ error: 'Conversation is too long. Please start a new chat.' })
  }
  let totalChars = 0
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') {
      return res.status(400).json({ error: 'Malformed message' })
    }
    if (m.content.length > MAX_MESSAGE_CHARS) {
      return res.status(400).json({ error: 'That message is too long. Please shorten it.' })
    }
    totalChars += m.content.length
  }
  if (totalChars > MAX_TOTAL_CHARS) {
    return res.status(400).json({ error: 'Conversation is too long. Please start a new chat.' })
  }

  // Counted only once the request is known to be well formed.
  if (!(await quotaOk(auth.supabase))) {
    return res.status(429).json({ error: "You've used the AI helper a lot today. Please try again later." })
  }

  let system
  if (mode === 'nutrition') {
    system = NUTRITION_PROMPT
  } else {
    // Fetched with the caller's own token, so row level security still applies (global
    // exercises, plus the coach's own). Read in pages: one request returns at most 1,000
    // rows, and the library is close to that.
    const lib = []
    let libError = null
    for (let from = 0; ; from += 1000) {
      const { data, error } = await auth.supabase
        .from('exercises')
        .select('name, muscle_group, category')
        .order('name')
        .range(from, from + 999)
      if (error) { libError = error; break }
      lib.push(...(data ?? []))
      if (!data || data.length < 1000) break
    }
    if (libError || lib.length === 0) {
      console.error('Exercise library load failed:', libError)
      return res.status(503).json({ error: 'Could not load the exercise library' })
    }
    system = buildWorkoutPrompt(lib)
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 4096,
        system,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
      }),
    })

    if (!response.ok) {
      // Logged server side only. Upstream errors are not echoed to the caller.
      console.error('Anthropic API error:', response.status, await response.text())
      return res.status(502).json({ error: 'AI service error' })
    }

    const data = await response.json()
    let text = data.content?.[0]?.text || ''
    if (mode === 'nutrition') {
      try { text = await checkMealsAgainstDatabase(text, auth.supabase) } catch (e) { console.error('Meal check error:', e) }
    }
    return res.status(200).json({ text })
  } catch (err) {
    console.error('Handler error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

// A photo of a meal in, the meal's foods out (checked against the food database).
async function foodPhoto(req, res, auth) {
  const { image, note } = req.body || {}
  if (!image || !IMAGE_TYPES.includes(image.media_type) || typeof image.data !== 'string' || !image.data) {
    return res.status(400).json({ error: 'Send a JPEG, PNG or WebP photo.' })
  }
  if (image.data.length > MAX_IMAGE_CHARS) {
    return res.status(400).json({ error: 'That photo is too big. Try again.' })
  }
  const extra = typeof note === 'string' ? note.trim().slice(0, 300) : ''
  if (!(await quotaOk(auth.supabase))) {
    return res.status(429).json({ error: "You've used the AI helper a lot today. Please try again later." })
  }
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 1500,
        system: FOOD_PHOTO_PROMPT,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: image.media_type, data: image.data } },
            { type: 'text', text: extra ? `What's in this meal? The person adds: ${extra}` : "What's in this meal?" },
          ],
        }],
      }),
    })
    if (!response.ok) {
      console.error('Anthropic API error (food photo):', response.status, await response.text())
      return res.status(502).json({ error: 'AI service error' })
    }
    const data = await response.json()
    let text = data.content?.[0]?.text || ''
    try { text = await checkMealsAgainstDatabase(text, auth.supabase) } catch (e) { console.error('Meal check error:', e) }
    return res.status(200).json({ text })
  } catch (err) {
    console.error('Food photo error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

// A weekly check-in summarised for the coach (api/_checkinBrief.js). Made once and kept in
// checkin_briefs; only the client's own coach can ask for it.
async function checkinBrief(req, res, auth) {
  const id = String(req.body?.checkin_id || '')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'checkin_id is required' })
  const db = auth.supabase
  const { data: kept } = await db.from('checkin_briefs').select('brief').eq('checkin_id', id).maybeSingle()
  if (kept?.brief) return res.status(200).json({ brief: kept.brief })
  const { data: checkin } = await db.from('checkins')
    .select('id, client_id, training_score, energy_score, mood_score, notes, blocker, answers, submitted_at, created_at').eq('id', id).maybeSingle()
  if (!checkin) return res.status(404).json({ error: 'Check-in not found' })
  const { data: client } = await db.from('clients').select('id, full_name, goal, calorie_target, protein_target_g, pt_id').eq('id', checkin.client_id).maybeSingle()
  if (!client || client.pt_id !== auth.user.id) return res.status(403).json({ error: 'Only the coach can see this' })
  if (!(await quotaOk(db))) return res.status(429).json({ error: "You've used the AI helper a lot today. Please try again later." })
  try {
    const facts = await gatherWeek(db, checkin, client)
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 700, system: BRIEF_PROMPT, messages: [{ role: 'user', content: JSON.stringify(facts) }] }),
    })
    if (!response.ok) {
      console.error('Anthropic API error (brief):', response.status, await response.text())
      return res.status(502).json({ error: 'AI service error' })
    }
    const data = await response.json()
    const brief = parseBrief(data.content?.[0]?.text)
    if (!brief) return res.status(502).json({ error: 'AI service error' })
    const { error } = await db.from('checkin_briefs').insert({ checkin_id: id, coach_id: auth.user.id, brief })
    if (error && error.code !== '23505') console.error('Brief save error:', error.message)
    return res.status(200).json({ brief })
  } catch (err) {
    console.error('Brief error:', err)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

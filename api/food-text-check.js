// TEMPORARY accuracy check for typed food logging. Preview builds only, behind a one-off
// key, and removed before release. Returns the AI's reading of test sentences.
import { FOOD_TEXT_PROMPT, askClaude, parsePlan } from './_foodText.js'

const CASES = [
  "2 eggs on sourdough with half an avo and a large flat white",
  "200g chicken breast, a cup of white rice and a cup of broccoli",
  "bowl of rolled oats made with milk and a banana",
  "Maccas cheeseburger meal with medium fries and a coke no sugar",
  "a tub of Chobani Fit vanilla and a banana",
  "2 Tim Tams",
  "protein shake with 1 scoop whey and 300ml almond milk",
  "a Big Mac",
  "spag bol, a normal bowl",
  "Greek yoghurt 170g with 30g granola and some blueberries",
  "a schnitty and chips at the pub",
  "two slices of vegemite toast with butter",
  "a medium flat white with oat milk",
  "100g salmon, sweet potato 150g and asparagus",
  "handful of almonds",
  "an apple and a cheese stick",
  "beef burrito bowl with rice, beans, cheese and guac",
  "4 weetbix with 250ml light milk",
  "a kebab",
  "breakfast was 2 eggs and toast, lunch a chicken wrap",
  "250g lean beef mince with 100g dry pasta",
  "an Up&Go",
  "Bega peanut butter on 2 rice cakes",
  "a can of tuna in springwater and a cup of rice",
  "chicken parma with chips and salad",
  "a sausage sizzle",
  "2 scrambled eggs with a splash of milk and 10g butter",
  "Farmers Union iced coffee 500ml",
  "a ham and cheese toastie",
  "8 pieces of salmon avocado sushi roll",
  "my usual protein shake",
  "a cup of cooked quinoa with 100g tofu",
  "a slice of banana bread with butter",
  "a Mars bar",
  "chicken pad thai from the thai place",
  "3 Weet-Bix, 200ml full cream milk and a tablespoon of honey",
  "bacon and egg roll with bbq sauce",
  "a 45g packet of Smith's chips",
  "a meat pie",
  "a glass of red wine and some cheese and crackers",
  "lunch: chicken salad sandwich on wholemeal",
  "4 squares of Cadbury Dairy Milk",
  "brown rice 150g cooked, 120g grilled chicken thigh and steamed veg",
  "half a cup of cottage cheese with strawberries",
  "half a box of Arnott's BBQ Shapes",
  "200ml orange juice",
  "2 Uncle Tobys oat sachets with water",
  "300g porterhouse steak and a jacket potato with sour cream",
  "nothing really, just water",
  "fish and chips",
]

export default async function handler(req, res) {
  const key = process.env.FOOD_TEXT_CHECK_KEY
  if (process.env.VERCEL_ENV !== 'preview' || !key || req.query.key !== key) return res.status(404).end()
  const from = Math.max(0, parseInt(req.query.from, 10) || 0)
  const to = Math.min(CASES.length, from + 10)
  const out = await Promise.all(CASES.slice(from, to).map(async (text, i) => {
    try {
      const { text: reply, model } = await askClaude(process.env.ANTHROPIC_API_KEY, FOOD_TEXT_PROMPT, `What they ate: ${text}`)
      return { n: from + i, text, model, plan: parsePlan(reply), raw: req.query.raw ? reply.slice(0, 1500) : undefined }
    } catch (e) {
      return { n: from + i, text, error: String(e.message).slice(0, 300) }
    }
  }))
  return res.status(200).json(out)
}

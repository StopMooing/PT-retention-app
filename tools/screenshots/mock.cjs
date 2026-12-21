// Wires the in-memory Supabase stand-in (src/demo/mockServer.js, shared with the website
// demo) into Playwright with page.route, so the real app runs locally against
// fixtures.cjs. Nothing leaves this machine.
const fx = require('./fixtures.cjs')
const REF = 'ksataubrattfspjpftlk'

async function install(page, role) {
  const { createMockServer, sessionFor } = await import('../../src/demo/mockServer.js')
  const user = fx.users[role]
  const handle = createMockServer({ tables: fx.tables, user, role, env: process.env })
  await page.addInitScript(([key, sess, theme]) => {
    if (sess) localStorage.setItem(key, JSON.stringify(sess))
    if (theme) localStorage.setItem('unfnshd-theme', theme)
  }, [`sb-${REF}-auth-token`, user ? sessionFor(user) : null, process.env.THEME || null])

  await page.route(`https://${REF}.supabase.co/**`, async (route) => {
    const r = route.request()
    const post = r.postData()
    const req = new Request(r.url(), { method: r.method(), headers: r.headers(), body: ['GET', 'HEAD'].includes(r.method()) ? undefined : post ?? undefined })
    const res = await handle(req)
    const headers = Object.fromEntries(res.headers.entries())
    const buf = Buffer.from(await res.arrayBuffer())
    return route.fulfill({ status: res.status, headers, body: buf })
  })
  // A sample check-in summary for mode checkin_brief; a sample reply for the rest.
  const SAMPLE_BRIEF = { changed: ['2 of 3 sessions done, squat up 2.5 kg', 'Sleep dipped to 2 of 5 midweek', 'Food logged 5 of 7 days, protein near target'], praise: 'Showed up for a heavy squat day after a short night.', ask: 'How did the lower back feel after Wednesday?', reply_start: 'Great work getting two big sessions in this week, Jane.' }
  // A typed meal (food_text): eggs on sourdough, one line from a brand, one estimate.
  const egg = { label: 'Eggs', grams: 104, brand: '', usual: '', food_id: 'f1', food_name: 'Egg, chicken, whole, poached', estimated: false, calories: 149, protein_g: 12.9, carbs_g: 0.4, fats_g: 10.5 }
  const sourdough = { label: 'Sourdough', grams: 80, brand: '', usual: '', food_id: 'f2', food_name: 'Bread, sourdough, white', estimated: false, calories: 212, protein_g: 7.4, carbs_g: 40.1, fats_g: 1.6 }
  const avo = { label: 'Avocado', grams: 75, brand: '', usual: '', food_id: 'f3', food_name: 'Avocado, raw', estimated: false, calories: 120, protein_g: 1.4, carbs_g: 0.3, fats_g: 12.4 }
  const flatWhite = { label: 'Large flat white', grams: 400, brand: '', usual: '', food_id: null, food_name: null, estimated: true, calories: 190, protein_g: 10.2, carbs_g: 14.8, fats_g: 9.6 }
  const chobani = { label: 'Chobani Fit vanilla', grams: 160, brand: 'Chobani', usual: '', food_id: 'f4', food_name: 'Chobani Fit Vanilla Greek Yoghurt', estimated: false, calories: 93, protein_g: 15.4, carbs_g: 6.2, fats_g: 0.5 }
  const SAMPLE_MEALS = [{ name: 'Eggs on sourdough', meal_type: null, ingredients: [egg, sourdough, avo, flatWhite] }]
  await page.route('**/api/chat', (route) => {
    let mode = null
    let req = {}
    try { req = JSON.parse(route.request().postData() || '{}'); mode = req.mode } catch { /* not JSON */ }
    const body = mode === 'checkin_brief' ? { brief: SAMPLE_BRIEF }
      : mode === 'food_text' && req.change ? { meals: [{ ...SAMPLE_MEALS[0], ingredients: [...SAMPLE_MEALS[0].ingredients, chobani] }], note: '' }
      : mode === 'food_text' && /lunch/i.test(req.text || '') ? { meals: [{ ...SAMPLE_MEALS[0], meal_type: 'breakfast' }, { name: 'Yoghurt', meal_type: 'snack', ingredients: [chobani] }], note: '' }
      : mode === 'food_text' ? { meals: SAMPLE_MEALS, note: 'I went with a 400 ml cup for the large flat white.' }
      : { content: [{ type: 'text', text: 'Sample AI reply.' }] }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }))
  await page.route('https://world.openfoodfacts.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"products":[]}' }))
}

module.exports = { install }

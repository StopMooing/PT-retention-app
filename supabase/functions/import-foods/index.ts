// Imports Australian packaged-food labels from Open Food Facts (openly licensed, ODbL)
// into public.foods. Called by the database (pg_net), page by page, with the import key.
// Every product kept passes checks: a name, energy, protein, fat and carbs per 100 g, values
// within real limits, and energy that matches its macros (Atwater, within 20%).
// POST { q, page, page_size, sort?, probe? } with header x-import-key.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const FIELDS = 'code,product_name,product_name_en,brands,quantity,serving_quantity,stores,stores_tags,categories,categories_tags,nutriments'
const STORES: Record<string, string> = { coles: 'Coles', woolworths: 'Woolworths', aldi: 'Aldi', 'aldi-australia': 'Aldi', iga: 'IGA', foodland: 'Foodland', drakes: 'Drakes', 'drakes-supermarkets': 'Drakes', costco: 'Costco', 'harris-farm': 'Harris Farm', 'harris-farm-markets': 'Harris Farm' }

const num = (v: unknown) => { const n = typeof v === 'string' ? Number(v) : (v as number); return Number.isFinite(n) ? n : null }
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10)
const titleCase = (s: string) => s.replace(/\S+/g, (w) => (w.length > 3 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w))
const clean = (s: string) => s.replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019\u02bc]/g, "'").replace(/\s+/g, ' ').trim()
// 'bakers-oven' -> 'Bakers Oven', 'patak-s' -> "Patak's", 'deep' -> 'Deep'.
const brandName = (b: string) => {
  let s = b
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(s)) s = s.replace(/-s$/, "'s").replace(/-/g, ' ')
  return s.replace(/(^|\s)([a-z])/g, (_m, sp, c) => sp + c.toUpperCase())
}
// Tags come as 'en:coles', 'xx:Coles' or 'Coles': lower case, no language code, dashes.
const tag = (t: unknown) => String(t ?? '').replace(/^[a-z]{2}:/, '').trim().toLowerCase().replace(/\s+/g, '-')
const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [])

function toRow(p: Record<string, any>) {
  const code = String(p.code ?? '').replace(/\D/g, '')
  const rawName = clean(String(p.product_name_en || p.product_name || ''))
  if (!code || code.length < 8 || !rawName || rawName.length < 3) return null
  if (/[^\x20-\x7E]/.test(rawName)) return null // non-English names
  const n = p.nutriments ?? {}
  let kcal = num(n['energy-kcal_100g'])
  const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g'])
  if (kcal == null && kj != null) kcal = kj / 4.184
  const protein = num(n.proteins_100g), fat = num(n.fat_100g), carbs = num(n.carbohydrates_100g)
  if (kcal == null || protein == null || fat == null || carbs == null) return null
  const fibre = num(n.fiber_100g), sugar = num(n.sugars_100g), sat = num(n['saturated-fat_100g'])
  if (kcal < 0 || kcal > 900 || [protein, fat, carbs].some((x) => x < 0 || x > 100)) return null
  if (protein + fat + carbs > 101) return null
  if (sugar != null && sugar > carbs + 0.5) return null
  if (sat != null && sat > fat + 0.5) return null
  const atwater = 4 * protein + 4 * carbs + 9 * fat + 2 * (fibre ?? 0)
  if (kcal > 20 && Math.abs(kcal - atwater) > Math.max(25, kcal * 0.2)) return null
  if (kcal <= 20 && atwater > 40) return null

  const brand = clean(String(list(p.brands)[0] ?? '').replace(/^[a-z]{2}:/, ''))
  const brandNice = brand && !/[^\x20-\x7E]/.test(brand) ? brandName(titleCase(brand)) : ''
  const base = rawName.replace(/^([a-z])/, (c) => c.toUpperCase())
  const name = titleCase(brandNice && !base.toLowerCase().includes(brandNice.toLowerCase()) ? `${brandNice} ${base}` : base).slice(0, 140)
  const g = (k: string, mult: number) => { const v = num(n[`${k}_100g`]); return v == null || v < 0 ? null : r1(v * mult) }
  const sodium = num(n.sodium_100g) ?? (num(n.salt_100g) != null ? num(n.salt_100g)! / 2.5 : null)
  const stores = [...new Set([...list(p.stores), ...list(p.stores_tags)].map((t) => STORES[tag(t)]).filter(Boolean))]
  const cats = [...list(p.categories_tags), ...list(p.categories)].map(String).filter((t) => !/^[a-z]{2}:/.test(t) || t.startsWith('en:'))
  const cat = cats.length ? tag(cats[cats.length - 1]).replace(/-/g, ' ').slice(0, 60) : null
  const serving = num(p.serving_quantity)
  return {
    public_food_key: `OFF-${code}`,
    name,
    brand: brandNice || null,
    barcode: code,
    package_size: p.quantity ? clean(String(p.quantity)).slice(0, 40) : null,
    serving_size_g: serving && serving > 0 && serving < 2000 ? r1(serving) : null,
    stores: stores.length ? stores : null,
    category: cat,
    calories: Math.round(kcal),
    protein_g: r1(protein), fats_g: r1(fat), carbs_g: r1(carbs),
    fibre_g: r1(fibre), sugar_g: r1(sugar), saturated_fat_g: r1(sat),
    sodium_mg: sodium == null ? null : Math.round(sodium * 1000),
    trans_fat_g: g('trans-fat', 1), mono_fat_g: g('monounsaturated-fat', 1), poly_fat_g: g('polyunsaturated-fat', 1),
    cholesterol_mg: g('cholesterol', 1000), potassium_mg: g('potassium', 1000), calcium_mg: g('calcium', 1000),
    iron_mg: g('iron', 1000), magnesium_mg: g('magnesium', 1000), zinc_mg: g('zinc', 1000),
    vitamin_c_mg: g('vitamin-c', 1000), vitamin_d_ug: g('vitamin-d', 1e6), vitamin_b12_ug: g('vitamin-b12', 1e6), folate_ug: g('folates', 1e6),
    source: 'Open Food Facts (product label)',
    source_url: `https://world.openfoodfacts.org/product/${code}`,
    label_checked_at: new Date().toISOString(),
  }
}

Deno.serve(async (req) => {
  // The key's SHA-256 must match public.import_keys ('food-import'), readable only here.
  const given = req.headers.get('x-import-key') ?? ''
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(given))), (b) => b.toString(16).padStart(2, '0')).join('')
  const { data: k } = await db.from('import_keys').select('key_sha256').eq('name', 'food-import').maybeSingle()
  if (!given || !k || k.key_sha256 !== hash) return new Response('forbidden', { status: 403 })
  const body = await req.json().catch(() => ({}))
  const q = String(body.q ?? 'countries:"en:australia"')
  const page = Math.max(1, Number(body.page ?? 1))
  const size = Math.min(100, Math.max(1, Number(body.page_size ?? 100)))
  const sort = body.sort ? `&sort_by=${encodeURIComponent(String(body.sort))}` : ''
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page=${page}&page_size=${size}&fields=${FIELDS}${sort}`
  const res = await fetch(url, { headers: { 'User-Agent': 'UNFNSHD-food-import/1.0 (unfnshd.app)' } })
  if (!res.ok) {
    const why = (await res.text()).slice(0, 400)
    await db.from('food_import_runs').insert({ source: q, page, note: `http ${res.status}: ${why}` })
    return new Response(JSON.stringify({ error: res.status, why }), { status: 502 })
  }
  const data = await res.json()
  const hits = data.hits ?? []
  if (body.probe) return new Response(JSON.stringify({ count: data.count, page_count: data.page_count, sample: hits.slice(0, 2) }), { headers: { 'content-type': 'application/json' } })
  const rows = hits.map(toRow).filter(Boolean)
  // One row per key in a batch (the upsert refuses duplicates).
  const unique = [...new Map(rows.map((r: any) => [r.public_food_key, r])).values()]
  let note = null
  if (unique.length) {
    const { error } = await db.from('foods').upsert(unique, { onConflict: 'public_food_key' })
    if (error) note = error.message.slice(0, 300)
  }
  await db.from('food_import_runs').insert({ source: q, page, fetched: hits.length, kept: note ? 0 : unique.length, note })
  // Queue the next page (search pages stop at 10,000 results: 100 pages of 100).
  if (hits.length === size && page < Math.min(Number(data.page_count ?? 0), 100)) {
    await db.from('food_import_queue').upsert({ q, page: page + 1 }, { onConflict: 'q,page', ignoreDuplicates: true })
  }
  return new Response(JSON.stringify({ count: data.count, page_count: data.page_count, fetched: hits.length, kept: unique.length, note }), { headers: { 'content-type': 'application/json' } })
})

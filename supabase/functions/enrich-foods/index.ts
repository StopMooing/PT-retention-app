// Second pass for imported packaged foods: looks up each product's full Open Food Facts
// record (up to 60 a call, 10 at a time) and fills the micronutrients and fibre printed on
// the label. Called every minute by cron with the import key (same check as import-foods).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const num = (v: unknown) => { const n = typeof v === 'string' ? Number(v) : (v as number); return Number.isFinite(n) && n >= 0 ? n : null }
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10)

async function lookup(code: string) {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=nutriments`, { headers: { 'User-Agent': 'UNFNSHD-food-import/1.0 (unfnshd.app)' } })
  if (!res.ok) return null
  const d = await res.json().catch(() => null)
  return d?.product?.nutriments ?? null
}

Deno.serve(async (req) => {
  const given = req.headers.get('x-import-key') ?? ''
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(given))), (b) => b.toString(16).padStart(2, '0')).join('')
  const { data: k } = await db.from('import_keys').select('key_sha256').eq('name', 'food-import').maybeSingle()
  if (!given || !k || k.key_sha256 !== hash) return new Response('forbidden', { status: 403 })

  const { data: todo } = await db.from('foods').select('id, barcode, fibre_g')
    .eq('source', 'Open Food Facts (product label)').is('micros_checked_at', null).not('barcode', 'is', null).limit(60)
  let filled = 0
  for (let i = 0; i < (todo ?? []).length; i += 10) {
    const batch = todo!.slice(i, i + 10)
    await Promise.all(batch.map(async (f) => {
      const n = await lookup(f.barcode)
      const g = (key: string, mult: number) => { const v = num(n?.[`${key}_100g`]); return v == null ? null : r1(v * mult) }
      const patch: Record<string, unknown> = { micros_checked_at: new Date().toISOString() }
      if (n) {
        const vals = {
          trans_fat_g: g('trans-fat', 1), mono_fat_g: g('monounsaturated-fat', 1), poly_fat_g: g('polyunsaturated-fat', 1),
          cholesterol_mg: g('cholesterol', 1000), potassium_mg: g('potassium', 1000), calcium_mg: g('calcium', 1000),
          iron_mg: g('iron', 1000), magnesium_mg: g('magnesium', 1000), zinc_mg: g('zinc', 1000),
          vitamin_c_mg: g('vitamin-c', 1000), vitamin_d_ug: g('vitamin-d', 1e6), vitamin_b12_ug: g('vitamin-b12', 1e6), folate_ug: g('folates', 1e6),
        }
        // Drop values no real food has (a typo in grams instead of milligrams, say).
        if ((vals.calcium_mg ?? 0) > 3000) vals.calcium_mg = null
        if ((vals.iron_mg ?? 0) > 200) vals.iron_mg = null
        if ((vals.potassium_mg ?? 0) > 6000) vals.potassium_mg = null
        if ((vals.vitamin_c_mg ?? 0) > 3000) vals.vitamin_c_mg = null
        for (const [key, v] of Object.entries(vals)) if (v != null) { patch[key] = v; filled++ }
        if (f.fibre_g == null) { const fb = g('fiber', 1); if (fb != null && fb <= 100) patch.fibre_g = fb }
      }
      await db.from('foods').update(patch).eq('id', f.id)
    }))
  }
  return new Response(JSON.stringify({ checked: (todo ?? []).length, values_filled: filled }), { headers: { 'content-type': 'application/json' } })
})

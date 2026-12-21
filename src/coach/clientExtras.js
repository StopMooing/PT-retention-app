// What the client pop-up (QuickLook) and the Clients views need beyond the shared client
// data, and the helpers that read it. One loader, so the list and every pop-up agree.
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { toLocalDateStr, addDays, programWeekLine } from './lib'
import { fetchAllPages } from '../lib/exerciseLibrary'
import { latestPB, weightChange, weightSeries, logsForDate, foodTotals, nutritionTargetsFor } from '../client/metrics'
import { liftBests } from '../lib/exerciseLoad.js'

// What the views need beyond the shared client data: weigh-ins (60 days), food logged and
// daily check-ins (7 days) and personal bests (30 days). Loaded once when the page opens.
export function useExtras(clientIds) {
  const key = clientIds.join(',')
  const [extras, setExtras] = useState({ key: '', weights: [], food: [], daily: [], pbs: [] })
  useEffect(() => {
    if (!key) return
    const ids = key.split(',')
    const today = toLocalDateStr()
    let live = true
    Promise.all([
      fetchAllPages((a, b) => supabase.from('body_weight_logs').select('client_id, weight_kg, logged_date, created_at').in('client_id', ids).gte('logged_date', addDays(today, -60)).order('logged_date').range(a, b)),
      fetchAllPages((a, b) => supabase.from('food_logs').select('client_id, logged_at, calories, protein_g, carbs_g, fats_g').in('client_id', ids).gte('logged_at', addDays(today, -6)).order('logged_at').range(a, b)),
      fetchAllPages((a, b) => supabase.from('daily_checkins').select('client_id, checkin_date').in('client_id', ids).gte('checkin_date', addDays(today, -6)).order('checkin_date').range(a, b)),
      supabase.from('personal_bests').select('id, client_id, exercise_id, pb_type, value, achieved_at, exercises(name, equipment)').in('client_id', ids).eq('pb_type', '1rm').gte('achieved_at', addDays(today, -30)),
    ]).then(([w, f, d, p]) => {
      if (!live) return
      setExtras({ key, weights: w.data ?? [], food: f.data ?? [], daily: d.data ?? [], pbs: liftBests(p.data) })
    })
    return () => { live = false }
  }, [key])
  return { ...extras, ready: extras.key === key }
}

// Sessions in each of the last 4 weeks (7-day blocks ending today), oldest first.
export function sessionsByWeek(logs, today = toLocalDateStr()) {
  const days = (logs ?? []).filter((l) => l.logged_at).map((l) => toLocalDateStr(new Date(l.logged_at)))
  return [3, 2, 1, 0].map((w) => {
    const to = addDays(today, -7 * w)
    const from = addDays(to, -6)
    return days.filter((d) => d >= from && d <= to).length
  })
}

// Per-client numbers from the extras: food (7 days), body, check-in scores, latest best, program.
export function makeHelpers(extras) {
  const today = toLocalDateStr()
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, -i))
  const per = (rows, id) => rows.filter((r) => r.client_id === id)
  const food = (c) => {
    const logs = per(extras.food, c.id)
    const logged = days7.filter((d) => logsForDate(logs, d).length > 0)
    const totals = logged.map((d) => foodTotals(logsForDate(logs, d)))
    const avg = (k) => (totals.length ? Math.round(totals.reduce((s, t) => s + t[k], 0) / totals.length) : null)
    return { days: logged.length, kcal: avg('kcal'), protein: avg('protein'), targets: nutritionTargetsFor(c, null) }
  }
  const body = (c) => {
    const w = per(extras.weights, c.id)
    // The latest weigh-in counted the client's way (one a day, the newest entry wins).
    const s = weightSeries(w)
    return { change: weightChange(w, 30, today), last: s.length ? { weight_kg: s[s.length - 1].weight, logged_date: s[s.length - 1].date } : null }
  }
  const scores = (c) => {
    const recent = (c.ownCheckins ?? []).slice(0, 4)
    const avg = (k) => {
      const v = recent.map((x) => x[k]).filter((x) => x != null)
      return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null
    }
    return { training: avg('training_score'), energy: avg('energy_score') }
  }
  const best = (c) => latestPB(per(extras.pbs, c.id), 30, today)
  const program = (c) => (c.assignment ? { name: c.assignment.programs?.name || 'Program', line: programWeekLine({ assignment: c.assignment, days: c.assignment.days }) } : null)
  return { food, body, scores, best, program }
}

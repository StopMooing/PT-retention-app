// Synthetic sample data for screenshotting the app. No real people or real data.
const COACH = '00000000-0000-4000-8000-0000000000c0'
const CLIENT_USER = '00000000-0000-4000-8000-0000000000a1'
const CLIENT = '00000000-0000-4000-8000-00000000c1e1'
let n = 1
const lib = require('./meal-library.cjs')
const id = () => `10000000-0000-4000-8000-${String(n++).padStart(12, '0')}`

function day(offset) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const ts = (offset, h = 9) => `${day(offset)}T${String(h).padStart(2, '0')}:15:00+10:30`

const exerciseList = [
  ['Barbell Back Squat', 'Legs', 'barbell'], ['Romanian Deadlift', 'Hamstrings', 'barbell'],
  ['Walking Lunge', 'Legs', 'dumbbell'], ['Leg Press', 'Legs', 'machine'], ['Seated Calf Raise', 'Calves', 'machine'],
  ['Barbell Bench Press', 'Chest', 'barbell'], ['Incline Dumbbell Press', 'Chest', 'dumbbell'],
  ['Lat Pulldown', 'Back', 'cable'], ['Seated Cable Row', 'Back', 'cable'], ['Barbell Overhead Press', 'Shoulders', 'barbell'],
  ['Lateral Raise', 'Shoulders', 'dumbbell'], ['Face Pull (Cable)', 'Shoulders', 'cable'], ['Dumbbell Curl', 'Biceps', 'dumbbell'],
  ['Triceps Pushdown', 'Triceps', 'cable'], ['Hip Thrust', 'Glutes', 'barbell'], ['Plank', 'Core', 'bodyweight'],
  ['Deadlift', 'Back', 'barbell'], ['Pull Up', 'Back', 'bodyweight'],
  ['Front Squat (Barbell)', 'Legs', 'barbell'], ['Goblet Squat (Dumbbell)', 'Legs', 'dumbbell'], ['Hack Squat (Machine)', 'Legs', 'machine'],
  ['Leg Extension (Machine)', 'Legs', 'machine'],
]
const exercises = exerciseList.map(([name, muscle_group, equipment]) => ({
  id: id(), name, muscle_group, equipment, category: 'strength', instructions: null,
  created_by: null, is_global: true, created_at: ts(-200), exercise_aliases: [],
}))
const ex = (name) => exercises.find((e) => e.name === name)

const program = { id: id(), name: 'Strength Foundations', description: '12 week full body build', created_by: COACH, created_at: ts(-40) }
const pw = [
  { name: 'Lower A', day_number: 1, items: [['Barbell Back Squat', 4, '6-8'], ['Romanian Deadlift', 3, '8-10'], ['Walking Lunge', 3, '10 each'], ['Seated Calf Raise', 3, '12-15'], ['Plank', 3, '45s']] },
  { name: 'Upper A', day_number: 2, items: [['Barbell Bench Press', 4, '6-8'], ['Seated Cable Row', 4, '8-10'], ['Barbell Overhead Press', 3, '8-10'], ['Lat Pulldown', 3, '10-12'], ['Triceps Pushdown', 3, '12-15'], ['Dumbbell Curl', 3, '12-15']] },
  { name: 'Full Body', day_number: 3, items: [['Deadlift', 3, '5'], ['Incline Dumbbell Press', 3, '8-10'], ['Hip Thrust', 3, '10-12'], ['Pull Up', 3, 'AMRAP'], ['Lateral Raise', 3, '15'], ['Face Pull (Cable)', 3, '15']] },
]
const program_workouts = []
const workout_exercises = []
for (const w of pw) {
  const row = { id: id(), program_id: program.id, day_number: w.day_number, week_number: 1, name: w.name, created_at: ts(-40) }
  program_workouts.push(row)
  w.items.forEach(([name, sets, reps], i) => workout_exercises.push({
    id: id(), program_workout_id: row.id, exercise_id: ex(name).id, sets, reps, rest_seconds: 90, notes: i === 0 ? 'Control the lowering, 3 seconds down.' : null, order_index: i, created_at: ts(-40),
  }))
}

// Set rows (one per planned set) for Lower A: the squat has a warm-up and its own kg and
// RPE per set; the Romanian deadlift and walking lunge are a superset.
const workout_exercise_sets = []
{
  const lower = program_workouts[0].id
  const rowOf = (name) => workout_exercises.find((we) => we.program_workout_id === lower && we.exercise_id === ex(name).id)
  const squat = rowOf('Barbell Back Squat')
  ;[['warmup', '10', 40, null, 60], ['normal', '8', 80, 7, 150], ['normal', '6', 90, 8, 150], ['normal', '6', 90, 8, 150]].forEach(([set_type, reps, weight_kg, rpe, rest_seconds], i) =>
    workout_exercise_sets.push({ id: id(), workout_exercise_id: squat.id, set_number: i + 1, set_type, reps, weight_kg, rpe, rest_seconds }))
  Object.assign(squat, { sets: 4, reps: '8/6/6', rest_seconds: 150 })
  rowOf('Romanian Deadlift').superset_group = 1
  rowOf('Walking Lunge').superset_group = 1
}

// Monday/Wednesday/Friday schedule from 4 weeks ago to 2 weeks ahead. SESSION_TODAY=1 puts a
// session on today too when today is a rest day (to screenshot logging on any day).
const scheduled_workouts = []
const workout_logs = []
const workout_set_logs = []
const today = new Date()
for (let off = -28; off <= 14; off++) {
  const d = new Date(); d.setDate(today.getDate() + off)
  const dow = d.getDay()
  const idx = dow === 1 ? 0 : dow === 3 ? 1 : dow === 5 ? 2 : off === 0 && process.env.SESSION_TODAY ? 0 : -1
  if (idx < 0) continue
  const s = { id: id(), client_id: CLIENT, program_workout_id: program_workouts[idx].id, custom_workout_id: null, scheduled_date: day(off), created_by: COACH, created_at: ts(-40) }
  scheduled_workouts.push(s)
  if (off < 0 && off !== -5) {
    const log = { id: id(), client_id: CLIENT, program_workout_id: s.program_workout_id, scheduled_workout_id: s.id, logged_at: ts(off, 7), completed_at: ts(off, 8), completed: true, notes: null, total_volume_kg: 0 }
    let vol = 0
    workout_exercises.filter((we) => we.program_workout_id === s.program_workout_id).forEach((we, k) => {
      for (let set = 1; set <= we.sets; set++) {
        const weight = Math.max(0, 20 + k * 5 + Math.round((28 + off) / 4) * 2.5)
        const reps = 8
        vol += weight * reps
        workout_set_logs.push({ id: id(), client_id: CLIENT, scheduled_workout_id: s.id, workout_log_id: log.id, exercise_id: we.exercise_id, set_number: set, reps_completed: reps, weight_kg: weight, logged_at: ts(off, 7) })
      }
    })
    log.total_volume_kg = vol
    workout_logs.push(log)
  }
}

// A program Jane made herself: one day she does at home.
const ownProgram = { id: id(), name: 'Home days', description: null, created_by: CLIENT_USER, is_on_demand: false, kind: 'program', created_at: ts(-3) }
{
  const d = { id: id(), program_id: ownProgram.id, day_number: 1, week_number: 1, name: 'Dumbbells at home', created_at: ts(-3) }
  program_workouts.push(d)
  ;[['Goblet Squat (Dumbbell)', 3, '12'], ['Incline Dumbbell Press', 3, '10'], ['Lateral Raise', 3, '15']].forEach(([name, sets, reps], i) =>
    workout_exercises.push({ id: id(), program_workout_id: d.id, exercise_id: ex(name).id, sets, reps, rest_seconds: 60, notes: null, order_index: i, created_at: ts(-3) }))
}

// The latest Lower A had the squat swapped for the hack squat, that session only.
{
  const lowerLogs = workout_logs.filter((l) => l.program_workout_id === program_workouts[0].id)
  const last = lowerLogs[lowerLogs.length - 1]
  if (last) for (const r of workout_set_logs) {
    if (r.workout_log_id === last.id && r.exercise_id === ex('Barbell Back Squat').id) Object.assign(r, { exercise_id: ex('Hack Squat (Machine)').id, swapped_from_exercise_id: ex('Barbell Back Squat').id })
  }
}

const body_weight_logs = []
for (let off = -56, w = 84.6; off <= 0; off += 3) {
  w = w - 0.18 + (off % 2 ? 0.25 : -0.1)
  body_weight_logs.push({ id: id(), client_id: CLIENT, logged_by: CLIENT_USER, weight_kg: Math.round(w * 10) / 10, logged_date: day(off), created_at: ts(off) })
}

const food = [
  ['breakfast', 'Rolled oats', 60, 225, 7.9, 37.8, 4.4], ['breakfast', 'Greek yoghurt, natural', 170, 165, 15.3, 7.6, 7.7],
  ['lunch', 'Chicken breast, grilled', 150, 248, 46.5, 0, 5.4], ['lunch', 'White rice, cooked', 200, 260, 5.4, 56.4, 0.6],
  ['snack', 'Banana', 120, 107, 1.3, 23.6, 0.4],
]
const food_logs = []
for (const off of [0, -1]) for (const [meal_type, food_name, g, kcal, p, c, f] of food) {
  food_logs.push({ id: id(), client_id: CLIENT, food_name, brand: null, meal_type, serving_size_g: g, servings: 1, calories: kcal, protein_g: p, carbs_g: c, fats_g: f, barcode: null, logged_at: day(off), created_at: ts(off) })
}

// An AI meal with its ingredients (food_log_items), today.
const bowlId = id()
food_logs.push({ id: bowlId, client_id: CLIENT, food_name: 'Greek Yoghurt Power Bowl', brand: null, meal_type: 'breakfast', serving_size_g: null, servings: 1, calories: 455, protein_g: 31.4, carbs_g: 53.3, fats_g: 12.6, barcode: null, logged_at: day(0), created_at: ts(0) })
const food_log_items = [
  ['Greek yoghurt', 170, 165, 15.3, 6.8, 8.5, false],
  ['Rolled oats', 40, 150, 4.9, 24.1, 3.3, false],
  ['Banana', 80, 76, 1.0, 16.6, 0.3, false],
  ['Honey', 15, 42, 0.1, 11.3, 0, false],
  ['Protein granola', 10, 22, 10.1, -0, 0.5, true],
].map(([name, grams, calories, protein_g, carbs_g, fats_g, estimated], position) => ({ id: id(), food_log_id: bowlId, position, name, food_id: estimated ? null : id(), grams, calories, protein_g, carbs_g: Math.abs(carbs_g), fats_g, estimated, created_at: ts(0) }))

const checkins = [
  [-34, 3, 3, 3, 'First week back. Legs were very sore after Monday.', 'Great start Jane. Soreness settles by week three, keep moving on rest days.'],
  [-27, 4, 3, 4, 'Sleep was rough midweek.', 'Noted. Try the 10pm screens off we spoke about.'],
  [-20, 4, 4, 4, 'Hit every session!', 'Love it. Squat looked much more stable on Friday.'],
  [-13, 3, 3, 3, 'Missed Wednesday, work trip.', 'All good, you still got two in. That is the habit.'],
  [-6, 4, 5, 4, 'Feeling strong, weight is moving.', null],
].map(([off, t, e, m, notes, reply]) => ({ id: id(), client_id: CLIENT, training_score: t, energy_score: e, mood_score: m, notes, blocker: null, created_at: ts(off, 18), submitted_at: ts(off, 18), coach_reply: reply, replied_at: reply ? ts(off + 1, 8) : null }))

const personal_bests = [
  ['Barbell Back Squat', 'max_weight', 72.5, 6], ['Barbell Bench Press', 'max_weight', 52.5, 6], ['Deadlift', 'max_weight', 90, 5],
  ['Barbell Back Squat', 'estimated_1rm', 86, 6], ['Barbell Bench Press', 'estimated_1rm', 62, 6],
].map(([name, pb_type, value, reps], i) => ({ id: id(), client_id: CLIENT, exercise_id: ex(name).id, pb_type, value, reps_completed: reps, weight_kg: pb_type === 'max_weight' ? value : null, achieved_at: ts(-3 - i * 4), scheduled_workout_id: null }))

const habits = [
  { id: id(), name: '10k steps', description: null, icon: '🚶', frequency: 'daily', target_per_week: 7, client_id: CLIENT, created_by: COACH, is_active: true, created_at: ts(-30) },
  { id: id(), name: '3L water', description: null, icon: '💧', frequency: 'daily', target_per_week: 7, client_id: CLIENT, created_by: COACH, is_active: true, created_at: ts(-30) },
]
const habit_logs = []
for (let off = -20; off <= 0; off++) habits.forEach((h, i) => { if ((off + i) % 3) habit_logs.push({ id: id(), habit_id: h.id, client_id: CLIENT, completed_date: day(off), completed: true, notes: null, created_at: ts(off) }) })

const jane = {
  id: CLIENT, pt_id: COACH, user_id: CLIENT_USER, full_name: 'Jane Carter', email: 'jane@example.com', phone: '0400 000 000', goal: 'Get strong and drop 5 kg before summer',
  status: 'Engaged', created_at: ts(-40), last_checkin_at: ts(-6, 18).slice(0, 19), sessions_this_month: 9, notes: null,
  calorie_target: 1900, protein_target_g: 140, carbs_target_g: 190, fats_target_g: 60, water_target_ml: 2500, profile_photo_url: null, claim_token: id(),
  archived_at: null,
}
const others = [
  ['Marcus Lee', 'Engaged', -2, 'Build muscle'], ['Priya Shah', 'Engaged', -4, 'Run a half marathon'], ['Tom Nguyen', 'Drifting', -12, 'Lose weight'],
  ['Sophie Brown', 'At Risk', -24, 'Tone up'], ['Daniel Wright', 'Engaged', -1, 'Strength'],
  // MORE_CLIENTS=1: enough slipping clients for Needs you to page.
  ...(process.env.MORE_CLIENTS ? [['Ava Hill', 'At Risk', -20, 'Lose 5 kg'], ['Ben Ross', 'Drifting', -10, 'Get fit'], ['Cara Diaz', 'At Risk', -30, 'Tone up'], ['Dev Patel', 'Drifting', -9, 'Bulk'], ['Eli Ward', 'At Risk', -16, 'Run 5 km'], ['Fay Long', 'Drifting', -8, 'Feel better']] : []),
].map(([full_name, status, off, goal]) => ({ ...jane, id: id(), user_id: id(), full_name, status, goal, email: full_name.split(' ')[0].toLowerCase() + '@example.com', last_checkin_at: ts(off, 18).slice(0, 19), sessions_this_month: 4 + (off % 5), claim_token: id() }))
// Coach-side follow-ups (30 Nov): someone on a break, someone whose break just ended,
// someone training but late with their check-in, and a short program finishing this week.
const extra = [
  ['Ella King', -3, 'Feel fitter', { paused_at: ts(-5), pause_until: day(16) }],
  ['Noah Park', -22, 'Back to running', { paused_at: ts(-21), pause_until: day(-1) }],
  ['Liv Chen', -11, 'Get stronger', {}],
].map(([full_name, off, goal, more]) => ({ ...jane, id: id(), user_id: id(), full_name, status: 'Engaged', goal, email: full_name.split(' ')[0].toLowerCase() + '@example.com', last_checkin_at: ts(off, 18).slice(0, 19), claim_token: id(), created_at: ts(-120), ...more }))
others.push(...extra)
const liv = extra[2]
workout_logs.push({ id: id(), client_id: liv.id, program_workout_id: program_workouts[0].id, scheduled_workout_id: null, logged_at: ts(-1, 7), completed_at: ts(-1, 8), completed: true, notes: null, total_volume_kg: 0 })
const shortProgram = { id: id(), name: '4-Week Beginner Strength', description: '4 week starter block', created_by: COACH, is_on_demand: false, kind: 'program', created_at: ts(-30) }
const marcus = others.find((c) => c.full_name === 'Marcus Lee')
const tom = others.find((c) => c.full_name === 'Tom Nguyen')
const reach_outs = [
  { id: id(), client_id: tom.id, coach_id: COACH, kind: 'quiet', channel: 'app', body: "Hey Tom, haven't heard from you this week. How are you going?", sent_at: ts(-4, 12), remind_on: day(-1), came_back_at: null, closed_at: null },
  { id: id(), client_id: others.find((c) => c.full_name === 'Daniel Wright').id, coach_id: COACH, kind: 'quiet', channel: 'text', body: 'Hey Daniel, how is the week treating you?', sent_at: ts(-30, 12), remind_on: null, came_back_at: ts(-28, 9), closed_at: null },
  { id: id(), client_id: others.find((c) => c.full_name === 'Priya Shah').id, coach_id: COACH, kind: 'missed', channel: 'app', body: 'Hey Priya, want me to move this week to days that suit you better?', sent_at: ts(-20, 12), remind_on: day(-17), came_back_at: ts(-19, 7), closed_at: null },
  { id: id(), client_id: CLIENT, coach_id: COACH, kind: 'general', channel: 'app', body: "Hey Jane, proud of the work you've been putting in. Keep it rolling this week.", sent_at: ts(-9, 17), remind_on: null, came_back_at: ts(-8, 7), closed_at: null },
]

// CLIENT_PAUSED=1: Jane is on a break (after the others are copied from her).
if (process.env.CLIENT_PAUSED) Object.assign(jane, { paused_at: ts(-2), pause_until: day(12) })

const otherCheckins = others.map((c, i) => ({ id: id(), client_id: c.id, training_score: 3 + (i % 3), energy_score: 2 + (i % 4), mood_score: 3, notes: 'Good week overall.', blocker: null, created_at: c.last_checkin_at, submitted_at: c.last_checkin_at + '+10:30', coach_reply: i % 2 || ['Tom Nguyen', 'Marcus Lee', 'Noah Park', 'Ella King', 'Liv Chen'].includes(c.full_name) ? 'Nice work.' : null, replied_at: null }))

module.exports = {
  ids: { COACH, CLIENT_USER, CLIENT },
  users: {
    coach: { id: COACH, email: 'sam@example.com', role: 'pt', full_name: 'Sam Taylor' },
    client: { id: CLIENT_USER, email: 'jane@example.com', role: 'client', full_name: 'Jane Carter' },
  },
  tables: {
    profiles: [
      { id: COACH, full_name: 'Sam Taylor', email: 'sam@example.com', role: 'pt', created_at: ts(-100) },
      { id: CLIENT_USER, full_name: 'Jane Carter', email: 'jane@example.com', role: 'client', created_at: ts(-40) },
    ],
    clients: [jane, ...others],
    exercises, exercise_aliases: [], programs: [{ ...program, is_on_demand: false, kind: 'program' }, ownProgram, shortProgram], program_workouts, workout_exercises, workout_exercise_sets,
    program_assignments: [
      { id: id(), program_id: program.id, client_id: CLIENT, assigned_by: COACH, start_date: day(-28), is_active: true, created_at: ts(-28) },
      { id: id(), program_id: shortProgram.id, client_id: marcus.id, assigned_by: COACH, start_date: day(-24), is_active: true, created_at: ts(-24) },
    ],
    reach_outs,
    scheduled_workouts, workout_logs, workout_set_logs, body_weight_logs, food_logs, food_log_items,
    checkins: [...checkins, ...otherCheckins], personal_bests, habits, habit_logs,
    progress_photos: [], resources: [], resource_assignments: [], saved_meals: [], saved_workouts: [], water_logs: [
      { id: id(), client_id: CLIENT, logged_by: CLIENT_USER, amount_ml: 750, logged_date: day(0), created_at: ts(0) },
    ],
    pt_notes: [], exercise_library_videos: [], meal_plans: [], meals: [], meal_foods: [], meal_templates: [], meal_template_foods: [], foods: [],
    recipes: lib.recipes, recipe_ingredients: lib.recipe_ingredients, meal_plan_library: lib.meal_plan_library, meal_plan_library_items: lib.meal_plan_library_items,
    // NO_PLAN=1: Jane has not picked an on-demand meal plan.
    client_meal_plans: process.env.NO_PLAN ? [] : [{ client_id: CLIENT, plan_id: lib.planId('balanced-female-maintain'), started_at: ts(-3) }],
    gyms: [
      { id: '50000000-0000-4000-8000-000000000001', name: 'Revo Fitness', suburb: 'Woodcroft' },
      { id: '50000000-0000-4000-8000-000000000002', name: 'Revo Fitness', suburb: 'Marion' },
      { id: '50000000-0000-4000-8000-000000000003', name: 'Goodlife Health Clubs', suburb: 'Marion' },
      { id: '50000000-0000-4000-8000-000000000004', name: 'Anytime Fitness', suburb: 'Unley' },
    ],
    // BOARD_JOINED=1: Jane has joined the leaderboards at Revo Woodcroft.
    // Home gym set (Revo Woodcroft) unless NO_HOME_GYM=1; BOARD_JOINED=1 adds joining the boards.
    leaderboard_members: process.env.NO_HOME_GYM ? [] : [{ user_id: CLIENT_USER, client_id: CLIENT, gym_id: '50000000-0000-4000-8000-000000000001', show_on_gym: !!process.env.BOARD_JOINED, adult_confirmed_at: process.env.BOARD_JOINED ? ts(-2) : null, friend_code: 'K7Q2MX', created_at: ts(-2) }],
    coach_team: process.env.NO_TEAM ? [] : [{ coach_id: COACH, gym_id: '50000000-0000-4000-8000-000000000001', share_stats: true, created_at: ts(-2) }],
    // PT_BOOKED=1: Jane trains with Sam on Tuesdays at 6 pm. BILLING=none|active|past_due: Sam set $30 a week.
    pt_slots: process.env.PT_BOOKED ? [{ id: '60000000-0000-4000-8000-000000000001', coach_id: COACH, client_id: CLIENT, weekday: 2, start_time: '18:00:00', duration_min: 60, location: 'Revo Woodcroft', starts_on: day(-35), ends_on: null, created_at: ts(-35) }] : [],
    pt_sessions: process.env.PT_BOOKED ? [
      { id: id(), coach_id: COACH, client_id: CLIENT, slot_id: '60000000-0000-4000-8000-000000000001', session_date: day(-12), start_time: '18:00:00', duration_min: 60, location: 'Revo Woodcroft', status: 'attended', created_at: ts(-12), updated_at: ts(-12) },
      { id: id(), coach_id: COACH, client_id: CLIENT, slot_id: null, session_date: day(3), start_time: '07:00:00', duration_min: 45, location: null, status: 'booked', created_at: ts(-1), updated_at: ts(-1) },
    ] : [],
    coach_billing: process.env.BILLING ? [{ coach_id: COACH, weekly_price_cents: 3000, updated_at: ts(-3) }] : [],
    client_billing: process.env.BILLING && process.env.BILLING !== 'none' ? [{ client_id: CLIENT, coach_id: COACH, stripe_customer_id: 'cus_test', stripe_subscription_id: 'sub_test', status: process.env.BILLING, price_cents: 3000, current_period_end: ts(5), cancel_at_period_end: false, last_payment_at: ts(-2), last_payment_cents: 3000, updated_at: ts(-2) }] : [],
    billing_payments: process.env.BILLING ? [{ id: id(), client_id: CLIENT, coach_id: COACH, stripe_invoice_id: 'in_1', amount_cents: 3000, status: 'paid', paid_at: ts(-2) }] : [],
    menu_items: [
      { id: id(), chain: "Hungry Jack's", name: 'Cheeseburger', serving_g: 119, calories: 322, protein_g: 15.8, carbs_g: 28.3, fats_g: 16 },
      { id: id(), chain: "Hungry Jack's", name: 'Chips Medium', serving_g: 108, calories: 308, protein_g: 3.8, carbs_g: 41.1, fats_g: 14.3 },
      { id: id(), chain: 'Zambrero', name: 'Classic Bowl (without sauce), Grilled Chicken', serving_g: null, calories: 492, protein_g: 28, carbs_g: 46.5, fats_g: 21.1 },
    ],
  },
}

// Appended: a meal plan with meals and foods, and one meal idea, for the nutrition screens.
{
  const t = module.exports.tables
  const plan = { id: id(), name: 'Lean bulk', client_id: CLIENT, created_by: COACH, daily_calories: 2400, protein_target_g: 180, carbs_target_g: 260, fats_target_g: 70, is_active: true, is_template: false, created_at: ts(-10) }
  const plan2 = { id: id(), name: 'Maintenance template', client_id: null, created_by: COACH, daily_calories: null, protein_target_g: null, carbs_target_g: null, fats_target_g: null, is_active: true, is_template: false, created_at: ts(-20) }
  t.meal_plans.push(plan, plan2)
  const mealRows = [['Oats and berries', 'Breakfast'], ['Chicken rice bowl', 'Lunch'], ['Afternoon snack', 'Afternoon Snack'], ['Salmon and veg', 'Dinner']]
    .map(([name, meal_time], i) => ({ id: id(), meal_plan_id: plan.id, name, meal_time, order_index: i, created_at: ts(-10) }))
  t.meals.push(...mealRows)
  const mf = [
    [0, 'Rolled oats', null, 80, 300, 10.5, 50.4, 5.9], [0, 'Blueberries', null, 100, 57, 0.7, 14.5, 0.3], [0, 'Greek yoghurt, natural', 'Chobani', 170, 165, 15.3, 7.6, 7.7],
    [1, 'Chicken breast, grilled', null, 200, 330, 62, 0, 7.2], [1, 'White rice, cooked', null, 250, 325, 6.8, 70.5, 0.8],
    [2, 'Banana', null, 120, 107, 1.3, 23.6, 0.4], [2, 'Almonds', null, 30, 174, 6.3, 2.6, 15],
  ]
  mf.forEach(([m, food_name, brand, g, kcal, p, c, f]) => t.meal_foods.push({ id: id(), meal_id: mealRows[m].id, food_name, brand, serving_size_g: g, calories: kcal, protein_g: p, carbs_g: c, fats_g: f, open_food_facts_id: null, created_at: ts(-10) }))
  const tpl = { id: id(), name: 'High protein overnight oats', description: 'Make it the night before, grab it on the way out.', category: 'High protein', meal_time: 'Breakfast', total_calories: 420, total_protein_g: 32, total_carbs_g: 48, total_fats_g: 10, prep_time_minutes: 5, instructions: 'Step 1: Mix oats, protein powder and milk in a jar. Step 2: Stir through yoghurt. Step 3: Top with berries and chill overnight.', created_at: ts(-50) }
  t.meal_templates.push(tpl)
  t.meal_template_foods.push(
    { id: id(), meal_template_id: tpl.id, food_name: 'Rolled oats', serving_size_g: 50, calories: 188, protein_g: 6.6, carbs_g: 31.5, fats_g: 3.7 },
    { id: id(), meal_template_id: tpl.id, food_name: 'Whey protein', serving_size_g: 30, calories: 120, protein_g: 24, carbs_g: 3, fats_g: 1.5 },
  )
}

// ---- Client app extras (appended for the client redesign screenshots) ----
{
  const t = module.exports.tables
  // The app itself writes pb_type '1rm' / 'best_set' / 'volume'.
  ;[['Barbell Back Squat', 88.5, -3], ['Barbell Bench Press', 63, -8], ['Deadlift', 104, -12], ['Romanian Deadlift', 71, -20]].forEach(([name, value, off]) => {
    t.personal_bests.push({ id: id(), client_id: CLIENT, exercise_id: ex(name).id, pb_type: '1rm', value, reps_completed: null, weight_kg: null, achieved_at: ts(off), scheduled_workout_id: null })
  })
  // Priya set a new best yesterday: Needs you offers a celebration.
  const priya = t.clients.find((c) => c.full_name === 'Priya Shah')
  if (priya) t.personal_bests.push({ id: id(), client_id: priya.id, exercise_id: ex('Barbell Back Squat').id, pb_type: '1rm', value: 74, reps_completed: null, weight_kg: null, achieved_at: ts(-1), scheduled_workout_id: null })
  const svg = (a, b) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="${a}"/><circle cx="150" cy="150" r="60" fill="${b}"/><rect x="90" y="220" width="120" height="160" rx="40" fill="${b}"/></svg>`)
  // Progress photos are in a private bucket: new rows hold the bare storage path, older
  // rows a full public URL. The mock signs both and serves a placeholder picture.
  void svg
  t.progress_photos.push(
    { id: id(), client_id: CLIENT, photo_url: `${CLIENT_USER}/progress/1761800000000.jpg`, note: null, taken_date: day(-2), created_at: ts(-2) },
    { id: id(), client_id: CLIENT, photo_url: `https://ksataubrattfspjpftlk.supabase.co/storage/v1/object/public/progress-photos/${CLIENT_USER}/progress/175900000000.jpg`, note: null, taken_date: day(-30), created_at: ts(-30) },
  )
  t.saved_meals.push({
    id: id(), client_id: CLIENT, name: 'High protein day', calories: 1850, protein_g: 150, carbs_g: 170, fats_g: 55, created_at: ts(-4),
    content: JSON.stringify({ title: 'High protein day', meals: [
      { name: 'Oats with whey', meal_type: 'breakfast', description: '', calories: 450, protein_g: 40, carbs_g: 55, fats_g: 8 },
      { name: 'Chicken burrito bowl', meal_type: 'lunch', description: '', calories: 650, protein_g: 55, carbs_g: 70, fats_g: 15 },
    ] }),
  })
  t.saved_workouts.push({
    id: id(), client_id: CLIENT, name: 'Hotel dumbbell session', created_at: ts(-9),
    content: JSON.stringify({ title: 'Hotel dumbbell session', exercises: [
      { name: 'Incline Dumbbell Press', sets: 3, reps: '10', rest_seconds: 60 }, { name: 'Walking Lunge', sets: 3, reps: '12 each', rest_seconds: 60 },
      { name: 'Lateral Raise', sets: 3, reps: '15', rest_seconds: 45 },
    ] }),
  })
  t.resources.push({ id: id(), title: 'Protein made simple', description: 'A one page guide to hitting your protein most days.', type: 'pdf', url: 'https://example.com/protein.pdf', file_path: null, is_global: false, created_by: COACH, created_at: ts(-10) })
}

// NO_TARGETS=1: Jane has no calorie or macro targets (how a new client starts).
if (process.env.NO_TARGETS) {
  const j = module.exports.tables.clients.find((c) => c.id === CLIENT)
  Object.assign(j, { calorie_target: null, protein_target_g: null, carbs_target_g: null, fats_target_g: null })
}

// ARCHIVED=1: Jane's coaching has ended (her app locks; she's under Archived for the coach).
if (process.env.ARCHIVED) {
  module.exports.tables.clients.find((c) => c.id === CLIENT).archived_at = ts(-1)
}

// CHECKIN_DUE=1: Jane's last check-in was 8 days ago, so a new one is due today.
if (process.env.CHECKIN_DUE) {
  const t = module.exports.tables
  t.checkins = t.checkins.filter((c) => c.client_id !== CLIENT || c.submitted_at < ts(-7, 18))
}

// ---- On-demand library (needs the on_demand_library migration in the real database) ----
// Two single on-demand workouts and one 3-day program. NOT_MIGRATED=1 (mock.cjs) makes
// the library and coach name reads fail the way they do before the migration.
{
  const t = module.exports.tables
  const lib = [
    { name: '20 Minute Upper Body', kind: 'workout', description: 'A quick push and pull session for busy days. Dumbbells and a cable station.', days: [
      { name: '20 Minute Upper Body', items: [['Incline Dumbbell Press', 3, '10'], ['Seated Cable Row', 3, '10'], ['Lateral Raise', 2, '15'], ['Dumbbell Curl', 2, '12'], ['Triceps Pushdown', 2, '12']] },
    ] },
    { name: 'Glutes and Core', kind: 'workout', description: 'Lower body and trunk strength in about half an hour.', days: [
      { name: 'Glutes and Core', items: [['Hip Thrust', 4, '10'], ['Walking Lunge', 3, '10 each'], ['Romanian Deadlift', 3, '10'], ['Plank', 3, '40s']] },
    ] },
    { name: '4-Week Beginner Strength', kind: 'program', description: 'Three full body sessions a week to learn the big lifts and build a base. Start light, add a little each week.', days: [
      { name: 'Full Body A', items: [['Barbell Back Squat', 3, '8'], ['Barbell Bench Press', 3, '8'], ['Seated Cable Row', 3, '10'], ['Plank', 3, '30s']] },
      { name: 'Full Body B', items: [['Romanian Deadlift', 3, '8'], ['Barbell Overhead Press', 3, '8'], ['Lat Pulldown', 3, '10'], ['Walking Lunge', 2, '10 each']] },
      { name: 'Full Body C', items: [['Leg Press', 3, '10'], ['Incline Dumbbell Press', 3, '10'], ['Face Pull (Cable)', 3, '15'], ['Hip Thrust', 3, '10']] },
    ] },
  ]
  for (const p of lib) {
    const prog = { id: id(), name: p.name, description: p.description, created_by: process.env.OTHER_LIBRARY ? '00000000-0000-4000-8000-0000000001ab' : COACH, created_at: ts(-60), is_on_demand: true, kind: p.kind }
    t.programs.push(prog)
    p.days.forEach((d, di) => {
      const row = { id: id(), program_id: prog.id, day_number: di + 1, week_number: 1, name: d.name, created_at: ts(-60) }
      t.program_workouts.push(row)
      d.items.forEach(([name, sets, reps], i) => t.workout_exercises.push({
        id: id(), program_workout_id: row.id, exercise_id: ex(name).id, sets, reps, rest_seconds: 75, notes: null, order_index: i, created_at: ts(-60),
      }))
    })
  }
}

// SOLO_PROGRAM=1: Jane has no coach program; she started the beginner program herself.
if (process.env.SOLO_PROGRAM) {
  const t = module.exports.tables
  const beginner = t.programs.find((p) => p.name === '4-Week Beginner Strength')
  t.program_assignments = [{ id: id(), program_id: beginner.id, client_id: CLIENT, assigned_by: CLIENT_USER, start_date: day(-8), is_active: true, created_at: ts(-8) }]
}

// NO_PROGRAM=1: Jane has no program at all (with NOT_MIGRATED=1, the Programs side is empty).
if (process.env.NO_PROGRAM) module.exports.tables.program_assignments = []

// TODAY_DONE=1: today's scheduled session is logged (48 minutes, from logged_at to completed_at).
if (process.env.TODAY_DONE) {
  const t = module.exports.tables
  const s = t.scheduled_workouts.find((sw) => sw.client_id === CLIENT && sw.scheduled_date === day(0))
  if (s) t.workout_logs.push({ id: id(), client_id: CLIENT, program_workout_id: s.program_workout_id, scheduled_workout_id: s.id, logged_at: `${day(0)}T06:10:00+10:30`, completed_at: `${day(0)}T06:58:00+10:30`, completed: true, notes: null, total_volume_kg: 0 })
}

// ---- Daily check-ins and coach messages (daily_checkins_and_messages migration) ----
// Jane checked in on the days before today this week (and a few last week); today is
// still to do. DAILY_DONE=1 adds today's. NO_MESSAGES=1 empties the thread.
{
  const t = module.exports.tables
  const dow = (new Date().getDay() + 6) % 7 // Monday = 0
  t.daily_checkins = []
  for (let off = -(dow + 4); off < 0; off++) {
    if (off === -2) continue // a day off, so the Recover ring is not full
    t.daily_checkins.push({ id: id(), client_id: CLIENT, checkin_date: day(off), energy: 3 + (off % 2 ? 1 : 0), sleep: 3 + ((off + 1) % 2), soreness: 2 + (off % 3 ? 0 : 1), note: null, created_at: ts(off, 7) })
  }
  // FEW_WEIGHINS=1: a new client's three weigh-ins (no week with 3), for the weight line.
  if (process.env.FEW_WEIGHINS) t.body_weight_logs = [[-9, 83.5], [-2, 83], [0, 81]].map(([off, kg]) => ({ id: id(), client_id: CLIENT, logged_by: CLIENT_USER, weight_kg: kg, logged_date: day(off), created_at: ts(off) }))
  if (process.env.DAILY_DONE) t.daily_checkins.push({ id: id(), client_id: CLIENT, checkin_date: day(0), energy: 4, sleep: 3, soreness: 2, note: null, created_at: ts(0, 7) })

  const thread = [
    [-3, 8, COACH, 'Morning Jane. Saw your check-in, nice work getting all three sessions in last week.'],
    [-3, 12, CLIENT_USER, 'Thanks! Legs are still a bit sore from Friday though.'],
    [-3, 12, COACH, "That's normal with the extra squat set. Keep the walks going on rest days and it'll ease off."],
    [-1, 18, CLIENT_USER, 'Is it ok to swap Wednesday for Thursday this week? Work thing.'],
    [0, 7, COACH, 'Yep, no problem. I moved it for you.'],
    [0, 7, COACH, 'Go a little lighter on the RDLs if your hamstrings are still tight.'],
  ]
  t.coach_messages = process.env.NO_MESSAGES ? [] : thread.map(([off, h, sender_id, body], i) => ({
    id: id(), client_id: CLIENT, sender_id, body, created_at: new Date(ts(off, h).replace(":15:", `:${String(10 + i * 3)}:`)).toISOString(), read_at: off === 0 && sender_id === COACH ? null : ts(off, h + 1),
  }))
}

// ---- Check-ins in the chat ----
// Two of Jane's daily check-ins have a note, so they show in Messages. Her weekly
// check-ins already include ones with a coach reply and the latest one without.
{
  const t = module.exports.tables
  const notes = { [day(-1)]: "Slept badly, the neighbour's dog. Still keen for Monday.", [day(-4)]: 'Hamstrings tight after the RDLs.' }
  for (const d of t.daily_checkins) if (notes[d.checkin_date]) d.note = notes[d.checkin_date]
}

// PROGRAM_NEXT_WEEK=1: Jane's program starts next Monday, so nothing is scheduled this week.
if (process.env.PROGRAM_NEXT_WEEK) {
  const t = module.exports.tables
  const dow = (new Date().getDay() + 6) % 7
  const nextMonday = day(7 - dow)
  t.scheduled_workouts = t.scheduled_workouts.filter((sw) => sw.client_id !== CLIENT || sw.scheduled_date >= nextMonday)
  t.workout_logs = t.workout_logs.filter((l) => l.client_id !== CLIENT || t.scheduled_workouts.some((sw) => sw.id === l.scheduled_workout_id))
  t.program_assignments.forEach((a) => { if (a.client_id === CLIENT) a.start_date = nextMonday })
}

// ---- Measurements and the coach's own check-in questions ----
// NO_MEASUREMENTS=1: Jane has never measured (shows the empty prompt).
{
  const t = module.exports.tables
  t.body_measurements = process.env.NO_MEASUREMENTS ? [] : [
    [-49, 82, 101, 92, 29.5, 58], [-28, 80.5, 100, 91.5, 29.5, 57.5], [-7, 79, 99.5, 91, 30, 57],
  ].map(([off, waist_cm, hips_cm, chest_cm, arm_cm, thigh_cm]) => ({ id: id(), client_id: CLIENT, measured_on: day(off), waist_cm, hips_cm, chest_cm, arm_cm, thigh_cm, logged_by: CLIENT_USER, created_at: ts(off, 7) }))
  t.checkin_questions = [
    ['How many nights did you get 7 or more hours of sleep?', 'text'],
    ['How well did you stick to your meal plan?', 'scale'],
    ['What is one win from this week?', 'text'],
  ].map(([question, kind], i) => ({ id: id(), coach_id: COACH, question, kind, position: i + 1, created_at: ts(-30) }))
  const latest = t.checkins.filter((c) => c.client_id === CLIENT).sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1))[0]
  if (latest) latest.answers = [
    { q: 'How many nights did you get 7 or more hours of sleep?', kind: 'text', a: '5 of 7, two late ones for work.' },
    { q: 'How well did you stick to your meal plan?', kind: 'scale', a: 4 },
    { q: 'What is one win from this week?', kind: 'text', a: 'Squatted 75 kg for 5!' },
  ]
}

// ---- Notifications (the bell). The mock does not filter by person, so these are the coach's.
{
  const t = module.exports.tables
  t.notifications = [
    ['checkin', 'Jane checked in', 'Training 4/5 · Energy 5/5 · Feeling strong, weight is moving.', `/messages/${CLIENT}`, -0.1, null],
    ['session', 'Jane finished Full Body', '6,840 kg moved', `/clients/${CLIENT}`, -3, ts(-2)],
    ['checkin', 'Daniel checked in', 'Training 4/5 · Energy 2/5', '/dashboard', -1, null],
  ].map(([kind, title, body, link, off, read_at]) => ({ id: id(), user_id: COACH, kind, title, body, link, created_at: new Date(Date.now() + off * 86400000).toISOString(), read_at }))
  t.notification_settings = []
  t.push_subscriptions = []
}

// MULTI_WEEK=1: Strength Foundations has a week 2 written out (week 1 plus 2.5 kg).
if (process.env.MULTI_WEEK) {
  const t = module.exports.tables
  for (const d of t.program_workouts.filter((w) => w.program_id === program.id && w.week_number === 1)) {
    const nd = { ...d, id: id(), week_number: 2 }
    t.program_workouts.push(nd)
    for (const we of t.workout_exercises.filter((x) => x.program_workout_id === d.id)) {
      const ne = { ...we, id: id(), program_workout_id: nd.id }
      t.workout_exercises.push(ne)
      for (const st of t.workout_exercise_sets.filter((x) => x.workout_exercise_id === we.id)) {
        t.workout_exercise_sets.push({ ...st, id: id(), workout_exercise_id: ne.id, weight_kg: st.set_type === 'warmup' || st.weight_kg == null ? st.weight_kg : st.weight_kg + 2.5 })
      }
    }
  }
}

// NEW_COACH=1: a coach who has just signed up: no clients and no programs of their own.
if (process.env.NEW_COACH) {
  const t = module.exports.tables
  t.clients = []
  t.programs = t.programs.filter((p) => p.created_by !== COACH || p.is_on_demand)
  for (const k of ['checkins', 'coach_messages', 'daily_checkins', 'scheduled_workouts', 'workout_logs', 'program_assignments', 'habits', 'notifications']) if (t[k]) t[k] = []
}

// Program blocks and check-in tasks (30 Nov): Jane finished an earlier block, Marcus has his
// next block lined up, Jane's measurements are due today and Priya's measurements are 5
// days late (she shows in Needs you).
{
  const t = module.exports.tables
  const jane = t.clients.find((c) => c.full_name === 'Jane Carter')
  const marcusRow = t.clients.find((c) => c.full_name === 'Marcus Lee')
  const priyaRow = t.clients.find((c) => c.full_name === 'Priya Shah')
  const current = t.program_assignments.find((a) => a.client_id === jane?.id && a.is_active)
  if (jane && current) t.program_assignments.push({ id: id(), program_id: shortProgram.id, client_id: jane.id, assigned_by: COACH, start_date: day(-60), is_active: false, queued: false, ended_at: ts(-29), created_at: ts(-60) })
  const onDemand = t.programs.find((p) => p.is_on_demand) || t.programs.find((p) => p.id !== shortProgram.id)
  if (marcusRow && onDemand) t.program_assignments.push({ id: id(), program_id: onDemand.id, client_id: marcusRow.id, assigned_by: COACH, start_date: day(4), is_active: false, queued: true, ended_at: null, created_at: ts(0) })
  t.client_tasks = [
    ...(jane ? [{ id: id(), client_id: jane.id, kind: 'measurements', every_days: 28, start_date: day(0), active: true, created_by: COACH, created_at: ts(-3) }] : []),
    ...(jane ? [{ id: id(), client_id: jane.id, kind: 'weigh_in', every_days: 7, start_date: day(-2), active: true, created_by: COACH, created_at: ts(-3) }] : []),
    ...(priyaRow ? [{ id: id(), client_id: priyaRow.id, kind: 'measurements', every_days: 28, start_date: day(-5), active: true, created_by: COACH, created_at: ts(-10) }] : []),
  ]
  t.client_intake = process.env.NO_INTAKE ? [] : jane ? [{ client_id: jane.id, goals: ['strength', 'fat_loss'], goal_note: 'Feel strong for summer.', injuries: 'Tight lower back after long days at the desk.', days_per_week: 4, training_days: [1, 2, 4, 6], equipment: 'full_gym', experience: 'some', created_at: ts(-20), updated_at: ts(-20) }] : []
  t.pt_notes = jane ? [{ id: id(), client_id: jane.id, pt_id: COACH, text: 'Loves squats, hates lunges. Going away 18 to 25 Dec.', created_at: ts(-6) }] : (t.pt_notes ?? [])
}

// The coach's Workouts (1 Dec): two single sessions copied from Strength Foundations, which
// Jane can add as an extra day. BROWSE=1 lets Jane browse the on-demand programs too.
{
  const t = module.exports.tables
  const days = t.program_workouts.filter((w) => w.program_id === program.id && (w.week_number || 1) === 1).slice(0, 2)
  for (const d of days) {
    const p = { id: id(), name: d.name === 'Lower A' ? 'Legs' : 'Upper body', description: 'From Strength Foundations', created_by: COACH, is_on_demand: false, kind: 'workout', client_id: null, created_at: ts(-2) }
    t.programs.push(p)
    const nd = { ...d, id: id(), program_id: p.id, day_number: 1, week_number: 1, name: p.name }
    t.program_workouts.push(nd)
    for (const we of t.workout_exercises.filter((x) => x.program_workout_id === d.id)) {
      const ne = { ...we, id: id(), program_workout_id: nd.id }
      t.workout_exercises.push(ne)
      for (const st of (t.workout_exercise_sets || []).filter((x) => x.workout_exercise_id === we.id)) t.workout_exercise_sets.push({ ...st, id: id(), workout_exercise_id: ne.id })
    }
  }
  const jane = t.clients.find((c) => c.full_name === 'Jane Carter')
  if (jane) jane.can_browse_programs = !!process.env.BROWSE
}

// Appended: library videos (Shorts) for two exercises, for the Exercises page and the
// client's exercise sheet. Fake ids: the harness has no network, so nothing plays.
{
  const t = module.exports.tables
  for (const [name, yt] of [['Barbell Back Squat', 'sampleSquat'], ['Romanian Deadlift', 'sampleRDL01']]) {
    const ex = t.exercises.find((e) => e.name === name)
    if (ex) t.exercise_library_videos.push({ exercise_id: ex.id, youtube_id: yt, is_short: true, channel: 'Sample Channel', title: name, ok: true, added_at: ts(-5), checked_at: null })
  }
}

// Block dates and week-by-week sets (7 Dec): Jane's block runs 12 weeks with a saved end
// date, and her first exercise of Lower A goes up 2.5 kg a week from week 5. OWN_BLOCK=1
// makes Strength Foundations her own block (built for her), so Edit and Progress show.
{
  const t = module.exports.tables
  const jane = t.clients.find((c) => c.full_name === 'Jane Carter')
  const current = t.program_assignments.find((a) => a.client_id === jane?.id && a.is_active)
  if (current) current.end_date = day(-28 + 12 * 7 - 1)
  t.workout_exercise_week_sets = []
  const lowerA = t.program_workouts.find((w) => w.program_id === program.id && w.name === 'Lower A')
  const first = lowerA && t.workout_exercises.filter((x) => x.program_workout_id === lowerA.id).sort((a, b) => a.order_index - b.order_index)[0]
  const base = first && (t.workout_exercise_sets || []).filter((x) => x.workout_exercise_id === first.id)
  if (base?.length) {
    for (let w = 5; w <= 8; w++) {
      for (const st of base) t.workout_exercise_week_sets.push({ id: id(), workout_exercise_id: first.id, week_number: w, set_number: st.set_number, set_type: st.set_type, reps: st.reps, weight_kg: st.weight_kg == null || st.set_type === 'warmup' ? st.weight_kg : Number(st.weight_kg) + 2.5 * (w - 4), rpe: st.rpe ?? null, rest_seconds: st.rest_seconds ?? null })
    }
  }
  if (process.env.OWN_BLOCK) {
    const p = t.programs.find((x) => x.id === program.id)
    if (p && jane) p.client_id = jane.id
  }
}

// Calendar adds (7 Dec): a recipe on Jane's log for today, and a habit starting in 3 days.
{
  const t = module.exports.tables
  const jane = t.clients.find((c) => c.full_name === 'Jane Carter')
  const recipe = (t.recipes || [])[0]
  t.client_recipe_days = jane && recipe ? [{ id: id(), client_id: jane.id, recipe_id: recipe.id, day: day(0), meal_type: recipe.meal_type || 'lunch', created_by: COACH, created_at: ts(0) }] : []
  if (jane) (t.habits ||= []).push({ id: id(), name: '10k steps', description: '', icon: '🏃', frequency: 'Daily', target_per_week: 7, client_id: jane.id, created_by: COACH, is_active: true, starts_on: day(3), created_at: ts(0) })
}

// UNCLAIMED=1 (7 Dec): Jane looks like a client brought over from another app: no account
// yet, no goal, nothing logged in the app itself (no food, check-ins or daily check-ins).
if (process.env.UNCLAIMED) {
  const t = module.exports.tables
  const j = t.clients.find((c) => c.id === CLIENT)
  j.user_id = null; j.goal = null; j.last_checkin_at = null
  for (const k of ['food_logs', 'food_log_items', 'checkins', 'daily_checkins', 'water_logs', 'habits', 'habit_logs', 'progress_photos']) {
    if (Array.isArray(t[k])) t[k] = t[k].filter((r) => r.client_id !== CLIENT)
  }
}

// NO_HISTORY=1 (14 Dec): Jane has never logged a set, so screens show a first session
// (no "Previous" numbers, and bodyweight moves without a kg box).
if (process.env.NO_HISTORY) {
  const t = module.exports.tables
  t.workout_set_logs = (t.workout_set_logs || []).filter((r) => r.client_id !== CLIENT)
}

// OWN_SESSION=1: Jane added a session to tomorrow herself (she can take it off her week).
if (process.env.OWN_SESSION) {
  const t = module.exports.tables
  t.scheduled_workouts.push({ id: '70000000-0000-4000-8000-000000000001', client_id: t.clients[0].id, program_workout_id: t.program_workouts[1].id, custom_workout_id: null, scheduled_date: day(1), created_by: module.exports.ids.CLIENT_USER, created_at: ts(0) })
}

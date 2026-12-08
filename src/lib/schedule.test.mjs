// Self-check for the calendar plan. Run: node src/lib/schedule.test.mjs
import assert from 'node:assert/strict'
import { programPlan, defaultTrainingDays, trainingDaysFor, defaultStartDate, planSummary, planSessionCount, clientEarliestStart, planReady } from './schedule.js'

const days = [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }, { id: 'd4' }]

// 4-day program, 6 weeks, from Monday 2 Nov 2026 on Mon, Tue, Thu, Fri.
const plan = programPlan({ days, weeks: 6, startDate: '2026-11-02', trainingDays: [1, 2, 4, 5] })
assert.equal(plan.length, 24)
assert.deepEqual(plan.slice(0, 4).map((p) => p.scheduled_date), ['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06'])
assert.equal(plan[plan.length - 1].scheduled_date, '2026-12-11')
assert.equal(planSessionCount(4, 6), 24)
assert.equal(planSummary({ dayCount: 4, weeks: 6, startDate: '2026-11-02' }), '6 weeks, 24 sessions, 2 Nov to 13 Dec')

// Days cycle in order, every week.
assert.deepEqual(plan.map((p) => p.program_workout_id), Array.from({ length: 24 }, (_, i) => `d${(i % 4) + 1}`))

// Start on a Saturday with the default days: Saturday isn't a training day, so the first
// session is the following Monday, and the plan still has 24 sessions.
const sat = programPlan({ days, weeks: 6, startDate: '2026-10-31', trainingDays: defaultTrainingDays(4) })
assert.equal(sat[0].scheduled_date, '2026-11-02')
assert.equal(sat[0].program_workout_id, 'd1')
assert.equal(sat.length, 24)
assert.ok(sat.every((p) => p.scheduled_date >= '2026-10-31'))

// Saturday as a training day: the first session is that Saturday.
const satOn = programPlan({ days, weeks: 6, startDate: '2026-10-31', trainingDays: [1, 3, 5, 6] })
assert.equal(satOn[0].scheduled_date, '2026-10-31')
assert.equal(satOn.length, 24)

// Defaults.
assert.deepEqual(defaultTrainingDays(1), [1])
assert.deepEqual(defaultTrainingDays(3), [1, 3, 5])
assert.deepEqual(defaultTrainingDays(7), [1, 2, 3, 4, 5, 6, 7])
assert.equal(defaultStartDate('2026-10-31'), '2026-11-02')
assert.equal(defaultStartDate('2026-11-02'), '2026-11-02')
assert.equal(defaultStartDate('2026-11-01'), '2026-11-02')

// Backdating: a client can start as early as this week's Monday; the coach any day.
assert.equal(clientEarliestStart('2026-10-31'), '2026-10-26')
assert.equal(clientEarliestStart('2026-11-01'), '2026-10-26')
assert.equal(clientEarliestStart('2026-11-02'), '2026-11-02')
const ready = (startDate, minDate) => planReady({ dayCount: 3, startDate, trainingDays: [1, 3, 5], minDate })
assert.equal(ready('2026-10-26', clientEarliestStart('2026-10-31')), true)
assert.equal(ready('2026-10-25', clientEarliestStart('2026-10-31')), false)
assert.equal(ready('2026-01-05', null), true)
assert.equal(ready('2026-11-02', '2026-11-02'), true)
assert.equal(planReady({ dayCount: 3, startDate: '2026-10-26', trainingDays: [1, 3], minDate: null }), false)

// A backdated plan puts the days already gone this week on the calendar too.
const back = programPlan({ days, weeks: 1, startDate: '2026-10-26', trainingDays: [1, 2, 4, 5] })
assert.deepEqual(back.map((p) => p.scheduled_date), ['2026-10-26', '2026-10-27', '2026-10-29', '2026-10-30'])

console.log('schedule.test.mjs: all checks passed')

// Programs built week by week: each week runs its own workouts; the plan lasts the weeks built.
{
  const { builtWeeks, daysPerWeek, planWeeks } = await import('./schedule.js')
  const wk = [
    { id: 'a1', day_number: 1, week_number: 1 }, { id: 'b1', day_number: 2, week_number: 1 },
    { id: 'b2', day_number: 2, week_number: 2 }, { id: 'a2', day_number: 1, week_number: 2 },
    { id: 'a3', day_number: 1, week_number: 3 }, { id: 'b3', day_number: 2, week_number: 3 },
  ]
  assert.equal(builtWeeks(wk), 3)
  assert.equal(daysPerWeek(wk), 2)
  assert.equal(planWeeks({ name: '8 week strength' }, wk), 3)
  assert.equal(planWeeks({ name: '8 week strength' }, [{ id: 'x' }]), 8)
  const p = programPlan({ days: wk, weeks: 3, startDate: '2026-11-16', trainingDays: [2, 4] })
  assert.deepEqual(p.map((r) => r.program_workout_id), ['a1', 'b1', 'a2', 'b2', 'a3', 'b3'])
  assert.deepEqual(p.map((r) => r.scheduled_date), ['2026-11-17', '2026-11-19', '2026-11-24', '2026-11-26', '2026-12-01', '2026-12-03'])
}
// A block longer than the weeks built: weeks 1 and 2 built repeat as a rotation.
{
  const wk = [{ id: 'a1', day_number: 1, week_number: 1 }, { id: 'a2', day_number: 1, week_number: 2 }]
  const p = programPlan({ days: wk, weeks: 4, startDate: '2026-11-16', trainingDays: [1] })
  assert.deepEqual(p.map((r) => r.program_workout_id), ['a1', 'a2', 'a1', 'a2']) // weeks 1-2 rotate
}
// Weeks with a gap (1-4, then 5-8): week 1 runs until week 5.
{
  const wk = [{ id: 'a1', day_number: 1, week_number: 1 }, { id: 'a5', day_number: 1, week_number: 5 }]
  const p = programPlan({ days: wk, weeks: 8, startDate: '2026-11-16', trainingDays: [1] })
  assert.deepEqual(p.map((r) => r.program_workout_id), ['a1', 'a1', 'a1', 'a1', 'a5', 'a5', 'a5', 'a5'])
  const { builtWeekFor } = await import('./schedule.js')
  assert.equal(builtWeekFor([{ week_number: 1 }, { week_number: 2 }, { week_number: 3 }], 7), 1)
  assert.equal(builtWeekFor([{ week_number: 1 }, { week_number: 2 }, { week_number: 3 }], 12), 3)
  assert.equal(builtWeekFor([{ week_number: 1 }], 9), 1)
}
// Block length and end date: a saved end date wins; otherwise the program's length.
{
  const { assignmentWeeks, assignmentEndDate, blockWeekOf } = await import('./schedule.js')
  assert.equal(assignmentWeeks({ start_date: '2026-12-07', end_date: '2027-01-31' }), 8)
  assert.equal(assignmentEndDate({ start_date: '2026-12-07', end_date: '2027-01-31' }), '2027-01-31')
  assert.equal(assignmentWeeks({ start_date: '2026-12-07', programs: { name: '6 week build' } }, [{ id: 'x' }]), 6)
  assert.equal(assignmentEndDate({ start_date: '2026-12-07', programs: { name: '6 week build' } }, [{ id: 'x' }]), '2027-01-17')
  assert.equal(assignmentEndDate(null), null)
  assert.equal(blockWeekOf('2026-12-07', '2026-12-07'), 1)
  assert.equal(blockWeekOf('2026-12-07', '2026-12-20'), 2)
  assert.equal(blockWeekOf('2026-12-07', '2026-12-21'), 3)
  assert.equal(blockWeekOf('2026-12-07', '2026-12-06'), null)
}
console.log('schedule.test.mjs: week-by-week checks passed')

// The client's own days: exact match, an even spread, or the usual days when too few.
assert.deepEqual(trainingDaysFor(3, [1, 3, 5]), [1, 3, 5])
assert.deepEqual(trainingDaysFor(3, [6, 1, 2, 3, 4, 5]), [1, 3, 5])
assert.deepEqual(trainingDaysFor(2, [2, 4, 6, 7]), [2, 6])
assert.deepEqual(trainingDaysFor(4, [1, 3]), [1, 2, 4, 5])
assert.deepEqual(trainingDaysFor(3, null), [1, 3, 5])
console.log('trainingDaysFor: all good')

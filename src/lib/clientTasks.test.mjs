import assert from 'node:assert/strict'
import { taskStatus, taskLine } from './clientTasks.js'

const t = { start_date: '2026-11-02', every_days: 7 }
// Before the first round.
assert.equal(taskStatus(t, [], '2026-11-01').state, 'upcoming')
// Due day, nothing logged.
assert.deepEqual(taskStatus(t, [], '2026-11-09'), { state: 'due', due: '2026-11-09', next: '2026-11-16', late: 0 })
// Logged 2 days early counts.
assert.equal(taskStatus(t, ['2026-11-07'], '2026-11-09').state, 'done')
// 3 days early doesn't.
assert.equal(taskStatus(t, ['2026-11-06'], '2026-11-09').state, 'due')
// 2 days past: still due; 3 days past: late.
assert.equal(taskStatus(t, [], '2026-11-11').state, 'due')
const late = taskStatus(t, [], '2026-11-12')
assert.equal(late.state, 'late')
assert.equal(late.late, 3)
// Done later in the round.
assert.equal(taskStatus(t, ['2026-11-13'], '2026-11-14').state, 'done')
assert.equal(taskLine(late, (d) => d), '3 days late')
console.log('clientTasks: all good')

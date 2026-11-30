// Client Overview: check-in tasks (progress photos, weigh-in, measurements every so often).
// The coach adds or stops them; done or late is worked out from what the client logs
// (src/lib/clientTasks.js). The client sees due ones on Home and gets a 7 am reminder.
import { useEffect, useState } from 'react'
import { ListChecks, Plus, X, Check, Camera, Scale, Ruler } from 'lucide-react'
import { Button, Sheet, Segmented, Field } from '../../ui'
import { Panel } from './parts'
import { TASK_KINDS, TASK_EVERY, everyLabel, taskLine } from '../../lib/clientTasks'
import { fetchTasks, fetchTaskEntries, withStatus, addTask, stopTask } from '../../lib/clientTasksData'
import { formatDate, toLocalDateStr, firstName } from '../lib'

const ICON = { photos: Camera, weigh_in: Scale, measurements: Ruler }
const fmt = (d) => formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' })

function AddTaskSheet({ open, onClose, taken, clientName, onAdd }) {
  const free = Object.keys(TASK_KINDS).filter((k) => !taken.includes(k))
  const [kind, setKind] = useState(free[0] ?? 'photos')
  const [every, setEvery] = useState(28)
  const [start, setStart] = useState(toLocalDateStr())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    setSaving(true)
    setError(null)
    const ok = await onAdd({ kind, everyDays: every, startDate: start })
    setSaving(false)
    if (ok) onClose()
    else setError("Couldn't add that. Try again.")
  }
  return (
    <Sheet open={open} onClose={onClose} title="Add a check-in task" footer={<Button block size="lg" onClick={save} disabled={saving || !free.includes(kind) || !start}>{saving ? 'Adding' : 'Add task'}</Button>}>
      <div className="space-y-5">
        <p className="text-[14px] text-muted">{clientName} sees it on their Home screen when it's due and gets a reminder that morning. It ticks itself off when they log it.</p>
        <div>
          <p className="text-sm font-semibold text-ink mb-2">What</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(TASK_KINDS).map(([k, v]) => {
              const Icon = ICON[k]
              const off = taken.includes(k)
              return (
                <button
                  key={k} type="button" disabled={off} onClick={() => setKind(k)} aria-pressed={kind === k}
                  className={`h-10 px-3.5 rounded-full text-[14px] font-bold inline-flex items-center gap-1.5 disabled:opacity-40 ${kind === k ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink'}`}
                ><Icon size={16} /> {v.label}</button>
              )
            })}
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink mb-2">How often</p>
          <Segmented value={every} onChange={setEvery} options={TASK_EVERY.map(([d, l]) => ({ value: d, label: l }))} />
        </div>
        <Field label="First one due" type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
        {error && <p role="alert" className="text-[13px] font-semibold text-bad">{error}</p>}
      </div>
    </Sheet>
  )
}

export default function CheckinTasks({ client, coachId }) {
  const [tasks, setTasks] = useState(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(null)

  async function load() {
    const rows = await fetchTasks([client.id])
    setTasks(withStatus(rows, await fetchTaskEntries(rows)))
  }
  useEffect(() => {
    let live = true
    fetchTasks([client.id]).then(async (rows) => {
      const entries = await fetchTaskEntries(rows)
      if (live) setTasks(withStatus(rows, entries))
    })
    return () => { live = false }
  }, [client.id])

  if (!tasks) return null
  const name = firstName(client.full_name)
  return (
    <Panel
      title="Check-in tasks"
      icon={ListChecks}
      action={tasks.length < 3 && <Button variant="secondary" size="sm" onClick={() => setAdding(true)}><Plus size={16} /> Add</Button>}
    >
      {tasks.length === 0 ? (
        <p className="text-[14px] text-muted">Ask {name} for progress photos, a weigh-in or measurements on a schedule. They get reminded and it ticks itself off when they log it.</p>
      ) : (
        <ul className="divide-y divide-line -my-1">
          {tasks.map((t) => {
            const Icon = ICON[t.kind]
            const tone = t.st.state === 'done' ? 'text-accent' : t.st.state === 'late' ? 'text-warn font-bold' : 'text-muted'
            return (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <span className="w-9 h-9 rounded-full bg-surface-2 flex items-center justify-center shrink-0"><Icon size={17} className="text-ink" /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold text-ink">{TASK_KINDS[t.kind].label} <span className="font-normal text-muted text-[13px]">{everyLabel(t.every_days).toLowerCase()}</span></span>
                  <span className={`block text-[13px] ${tone}`}>{t.st.state === 'done' && <Check size={13} strokeWidth={3} className="inline -mt-0.5 mr-1" />}{taskLine(t.st, fmt)}</span>
                </span>
                <button
                  onClick={async () => { setBusy(t.id); const { error } = await stopTask(t.id); setBusy(null); if (!error) setTasks((prev) => prev.filter((x) => x.id !== t.id)) }}
                  disabled={busy === t.id} aria-label={`Stop ${TASK_KINDS[t.kind].label.toLowerCase()}`} title="Stop this task"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 shrink-0"
                ><X size={16} /></button>
              </li>
            )
          })}
        </ul>
      )}
      {adding && (
        <AddTaskSheet
          open onClose={() => setAdding(false)} taken={tasks.map((t) => t.kind)} clientName={name}
          onAdd={async (f) => { const { error } = await addTask({ clientId: client.id, coachId, ...f }); if (!error) await load(); return !error }}
        />
      )}
    </Panel>
  )
}

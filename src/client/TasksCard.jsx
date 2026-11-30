// Home's To do card: check-in tasks the coach set (progress photos, weigh-in, measurements)
// that are due or still to do this round, as rows. Nothing when nothing is due. Rules in
// src/lib/clientTasks.js.
import { useEffect, useState } from 'react'
import { Camera, Scale, Ruler } from 'lucide-react'
import { Button } from '../ui'
import { TASK_KINDS } from '../lib/clientTasks'
import { fetchTasks, fetchTaskEntries, withStatus } from '../lib/clientTasksData'
import { weekdayName } from './dates'

const ICON = { photos: Camera, weigh_in: Scale, measurements: Ruler }

export default function TasksCard({ client, onGoTab }) {
  const [tasks, setTasks] = useState([])
  useEffect(() => {
    let live = true
    fetchTasks([client.id]).then(async (rows) => {
      const entries = await fetchTaskEntries(rows)
      if (live) setTasks(withStatus(rows, entries))
    })
    return () => { live = false }
  }, [client.id])

  const open = tasks.filter((t) => t.st.state === 'due' || t.st.state === 'late')
  if (open.length === 0) return null
  return (
    <>
      {open.map((t) => {
        const k = TASK_KINDS[t.kind]
        const Icon = ICON[t.kind] ?? Camera
        return (
          <div key={t.id} className="todo-row flex items-center gap-3 px-4 py-3 min-h-[60px]">
            <span className="w-10 h-10 rounded-full bg-surface-2 text-ink flex items-center justify-center shrink-0"><Icon size={18} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-bold text-ink">{t.st.late === 0 ? `${k.label} due today` : t.st.state === 'due' ? `${k.label} due ${weekdayName(t.st.due)}` : `${k.label}, still to do`}</span>
              <span className="block text-[13px] text-muted">{k.how}</span>
            </span>
            <Button variant="soft" size="sm" onClick={() => onGoTab?.('progress')}>Add</Button>
          </div>
        )
      })}
    </>
  )
}

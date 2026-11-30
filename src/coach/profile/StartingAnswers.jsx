// The client's answers to the starting questions (client_intake), on their Overview.
// Shows nothing until they've answered.
import { useEffect, useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { Panel } from './parts'
import { fetchIntake, intakeLines } from '../../lib/intake'
import { formatDate } from '../lib'

export default function StartingAnswers({ clientId }) {
  const [row, setRow] = useState(null)
  useEffect(() => {
    let live = true
    fetchIntake(clientId).then(({ data }) => { if (live) setRow(data) })
    return () => { live = false }
  }, [clientId])
  const lines = intakeLines(row)
  if (lines.length === 0) return null
  return (
    <Panel title="Starting answers" icon={ClipboardList} sub={formatDate(row.updated_at || row.created_at, { day: 'numeric', month: 'short' })}>
      <dl className="space-y-2.5">
        {lines.map((l) => (
          <div key={l.label}>
            <dt className="text-[13px] font-semibold text-muted">{l.label}</dt>
            <dd className="text-[15px] text-ink whitespace-pre-wrap">{l.text}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

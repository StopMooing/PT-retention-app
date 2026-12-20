// "Remove from my week" under a session the client added themselves, with a confirm step.
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '../ui'

export default function RemoveFromWeek({ name, onRemove }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!asking) {
    return <Button variant="ghost" block onClick={() => setAsking(true)}><Trash2 size={17} /> Remove from my week</Button>
  }
  return (
    <div className="rounded-[18px] bg-surface-2 p-3 space-y-2">
      <p className="text-[15px] text-ink text-center">Take {name || 'this session'} out of your week?</p>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
        <Button variant="danger" className="flex-1" disabled={busy} onClick={async () => { setBusy(true); const ok = await onRemove(); if (!ok) setBusy(false) }}>{busy ? 'Removing...' : 'Remove'}</Button>
      </div>
    </div>
  )
}

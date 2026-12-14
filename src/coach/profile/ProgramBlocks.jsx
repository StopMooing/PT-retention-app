// Training tab: every program this client has had, the current one and the one lined up next,
// with dates and sessions done, plus the client's break if they had one. "New program" builds
// the next one for this client (NewBlockSheet); private.start_queued_programs makes a lined-up
// program theirs on its start day. Programs that belong to the client (programs.client_id)
// open in the builder. Reads program_assignments itself (refreshKey
// reloads it after a change).
import { useEffect, useState } from 'react'
import { Layers, Plus, X, Pencil, ChevronDown } from 'lucide-react'
import { supabase } from '../../supabase'
import { Button, Chip } from '../../ui'
import { Panel } from './parts'
import { toLocalDateStr, dayOf, addDays, formatDate } from '../lib'
import { assignmentEndDate } from '../../lib/schedule.js'

const fmt = (d) => formatDate(d, { day: 'numeric', month: 'short', year: '2-digit' })

// Blocks oldest first: { id, name, start, end, state: 'done' | 'current' | 'next', sessions }.
function buildBlocks(rows, days, logs, today = toLocalDateStr()) {
  const shown = rows
    .filter((r) => r.queued || r.is_active || r.start_date <= today)
    .sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : (a.created_at < b.created_at ? -1 : 1)))
  return shown.map((r, i) => {
    const own = days.filter((d) => d.program_id === r.program_id)
    const planned = assignmentEndDate(r, own)
    const nextStart = shown[i + 1]?.start_date
    let end = planned
    if (!r.is_active && !r.queued) {
      const stopped = r.ended_at ? dayOf(r.ended_at) : nextStart ? addDays(nextStart, -1) : planned
      end = stopped < planned ? stopped : planned
    }
    const ids = new Set(own.map((d) => d.id))
    const sessions = logs.filter((l) => ids.has(l.program_workout_id) && l.day >= r.start_date && l.day <= end).length
    return { id: r.id, programId: r.program_id, name: r.programs?.name || 'Program', start: r.start_date, end, state: r.queued ? 'next' : r.is_active ? 'current' : 'done', sessions, row: r, own: !!r.programs?.client_id }
  })
}

// folded: the current block already shows above (Training tab banner), so only the one lined
// up next shows until the coach opens the rest.
export default function ProgramBlocks({ client, programAssignment, refreshKey, onNewBlock, onOpen, onUnqueue, folded = false }) {
  const [data, setData] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [unfolded, setUnfolded] = useState(false)
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    let live = true
    ;(async () => {
      const { data: rows } = await supabase.from('program_assignments')
        .select('id, program_id, start_date, end_date, is_active, queued, ended_at, created_at, programs(name, description, client_id)')
        .eq('client_id', client.id)
      const ids = [...new Set((rows ?? []).map((r) => r.program_id).filter(Boolean))]
      const [{ data: days }, { data: logs }] = await Promise.all([
        ids.length ? supabase.from('program_workouts').select('id, program_id, week_number').in('program_id', ids) : Promise.resolve({ data: [] }),
        supabase.from('workout_logs').select('program_workout_id, logged_at').eq('client_id', client.id).eq('completed', true).not('program_workout_id', 'is', null),
      ])
      if (!live) return
      setData({ rows: rows ?? [], days: days ?? [], logs: (logs ?? []).map((l) => ({ ...l, day: toLocalDateStr(new Date(l.logged_at)) })) })
    })()
    return () => { live = false }
  }, [client.id, refreshKey, programAssignment?.id])

  if (!data) return null
  const blocks = buildBlocks(data.rows, data.days, data.logs)
  // The client's break, shown among the blocks where it falls.
  const pause = client.paused_at ? { start: dayOf(client.paused_at), end: client.pause_until || null } : null
  const list = [...blocks].reverse() // newest first
  const closed = folded && !unfolded
  const shown = closed ? list.filter((b) => b.state === 'next') : showAll ? list : list.slice(0, 4)
  const others = list.filter((b) => b.state !== 'next').length

  return (
    <Panel
      title={`${client.full_name.split(' ')[0]}'s programs`}
      icon={Layers}
      action={onNewBlock && <Button variant="secondary" size="sm" onClick={() => onNewBlock()}><Plus size={16} /> New program</Button>}
    >
      {closed && others > 0 && (
        <button onClick={() => setUnfolded(true)} className={`w-full flex items-center justify-between gap-2 text-[14px] font-semibold text-ink ${shown.length ? 'mb-1' : ''}`}>
          See all programs{pause ? ' and their break' : ''} <ChevronDown size={18} className="text-faint" />
        </button>
      )}
      {blocks.length === 0 && !pause && <p className="text-[14px] text-muted">No programs yet. Build {client.full_name.split(' ')[0]}'s first one with New program.</p>}
      <ol className="relative">
        {shown.map((b) => (
          <li key={b.id} className="flex items-start gap-3 py-2.5 border-t border-line first:border-t-0">
            <span className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${b.state === 'current' ? 'bg-accent' : b.state === 'next' ? 'border-2 border-accent' : 'bg-line-strong'}`} />
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-2 flex-wrap">
                {b.own && onOpen ? (
                  <button type="button" onClick={() => onOpen(b.programId)} className="text-[15px] font-bold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink text-left inline-flex items-center gap-1.5">
                    {b.name} <Pencil size={13} className="text-muted" />
                  </button>
                ) : <span className="text-[15px] font-bold text-ink">{b.name}</span>}
                {b.state === 'current' && <Chip tone="accent">Current</Chip>}
                {b.state === 'next' && <Chip>Up next</Chip>}
              </span>
              <span className="block text-[13px] text-muted tabular-nums">
                {fmt(b.start)} to {fmt(b.end)}{b.state !== 'next' && ` · ${b.sessions} ${b.sessions === 1 ? 'session' : 'sessions'}`}
              </span>
            </span>
            {b.state === 'next' && onUnqueue && (
              <Button
                variant="ghost" size="sm" disabled={busy === b.id}
                onClick={async () => { setBusy(b.id); await onUnqueue(b.row); setBusy(null) }}
                aria-label={`Take ${b.name} off as the next program`}
              ><X size={15} /> Remove</Button>
            )}
          </li>
        ))}
        {pause && !closed && (
          <li className="flex items-start gap-3 py-2.5 border-t border-line">
            <span className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 bg-surface-2 border border-line-strong" />
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-bold text-ink">Break</span>
              <span className="block text-[13px] text-muted">{fmt(pause.start)} to {pause.end ? fmt(pause.end) : 'when you end it'}</span>
            </span>
          </li>
        )}
      </ol>
      {!closed && list.length > 4 && (
        <button onClick={() => setShowAll((v) => !v)} className="mt-1 text-[13px] font-semibold text-ink underline underline-offset-2">
          {showAll ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
      {folded && unfolded && <button onClick={() => setUnfolded(false)} className="mt-1 text-[13px] font-semibold text-muted underline underline-offset-2">Fold away</button>}
      {!programAssignment && blocks.length > 0 && <p className="text-[13px] text-muted mt-2">No current program. Start one with New program.</p>}
    </Panel>
  )
}

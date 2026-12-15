// A finished session: what was done, set by set, with how it felt and any new bests.
// Tapping a done session opens this; Edit stats opens the logging screen to change it.
import { useEffect, useState } from 'react'
import { Trophy, Pencil } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Button, Chip } from '../ui'
import { Overlay, BackHeader } from './common'
import { sessionMinutes, plural } from './metrics'
import { effortLine } from '../lib/effort.js'

const kg = (n) => `${Number(n).toFixed(1).replace(/\.0$/, '')} kg`

export default function SessionSummary({ sw, log, title, eyebrow, client, onBack, onEdit }) {
  const [sets, setSets] = useState(null)
  const [bests, setBests] = useState(new Set())

  useEffect(() => {
    let gone = false
    ;(async () => {
      const [setRes, pbRes] = await Promise.all([
        supabase
          .from('workout_set_logs')
          .select('id, set_number, reps_completed, weight_kg, exercise_id, exercises!workout_set_logs_exercise_id_fkey(name), swapped_from:exercises!workout_set_logs_swapped_from_exercise_id_fkey(name)')
          .eq('workout_log_id', log.id)
          .order('set_number'),
        sw?.id
          ? supabase.from('personal_bests').select('exercise_id').eq('client_id', client.id).eq('scheduled_workout_id', sw.id)
          : Promise.resolve({ data: [] }),
      ])
      if (setRes.error) console.error('Session sets load error:', setRes.error)
      if (gone) return
      setSets(setRes.data ?? [])
      setBests(new Set((pbRes.data ?? []).map((p) => p.exercise_id)))
    })()
    return () => { gone = true }
  }, [log.id, sw?.id, client.id])

  // Exercises in the order they were first logged.
  const byEx = []
  const index = {}
  for (const s of sets ?? []) {
    if (!(s.exercise_id in index)) {
      index[s.exercise_id] = byEx.length
      byEx.push({ id: s.exercise_id, name: s.exercises?.name || 'Exercise', swappedFrom: s.swapped_from?.name, sets: [] })
    }
    byEx[index[s.exercise_id]].sets.push(s)
  }
  const volume = log.total_volume_kg > 0 ? Math.round(log.total_volume_kg) : null
  const mins = sessionMinutes(log)
  const felt = effortLine(log)
  const stats = [
    { label: byEx.length === 1 ? 'Exercise' : 'Exercises', value: sets ? byEx.length : '' },
    { label: 'Sets', value: sets ? sets.length : '' },
    volume ? { label: 'kg moved', value: volume.toLocaleString('en-AU') } : mins ? { label: 'Minutes', value: mins } : null,
  ].filter(Boolean)

  return (
    <Overlay>
      <BackHeader onBack={onBack} eyebrow={eyebrow} title={title} />
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        <Card className={`grid divide-x divide-line ${stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} padded={false}>
          {stats.map((s) => (
            <div key={s.label} className="py-3 text-center">
              <p className="font-display text-[26px] leading-none text-ink tabular-nums min-h-[26px]">{s.value}</p>
              <p className="text-xs text-muted mt-1">{s.label}</p>
            </div>
          ))}
        </Card>

        {(felt || (volume && mins) || bests.size > 0) && (
          <div className="flex flex-wrap gap-2">
            {felt && <Chip>{felt}</Chip>}
            {volume && mins ? <Chip>{mins} min</Chip> : null}
            {bests.size > 0 && <Chip tone="accent"><Trophy size={13} /> {plural(bests.size, 'new best')}</Chip>}
          </div>
        )}

        {log.notes?.trim() && (
          <p className="text-[15px] text-ink leading-relaxed bg-surface-2 rounded-[14px] px-4 py-3 whitespace-pre-wrap">{log.notes}</p>
        )}

        {sets && byEx.length === 0 && (
          <Card><p className="text-[15px] text-muted">This session was logged without sets. Edit stats to add them.</p></Card>
        )}

        {byEx.length > 0 && (
          <Card padded={false} className="divide-y divide-line">
            {byEx.map((ex) => (
              <div key={ex.id} className="px-4 py-3.5">
                <div className="flex items-start gap-2">
                  <p className="flex-1 min-w-0 text-[15px] font-bold text-ink">{ex.name}</p>
                  {bests.has(ex.id) && <span className="inline-flex items-center gap-1 text-[12px] font-bold text-accent shrink-0"><Trophy size={13} /> New best</span>}
                </div>
                {ex.swappedFrom && <p className="text-[12px] text-muted">Swapped in for {ex.swappedFrom}</p>}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {ex.sets.map((s) => (
                    <span key={s.id} className="h-8 px-3 rounded-full bg-surface-2 text-[13px] font-semibold text-ink inline-flex items-center tabular-nums">
                      {s.weight_kg > 0 ? `${kg(s.weight_kg)} x ${s.reps_completed}` : plural(s.reps_completed, 'rep')}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </Card>
        )}
      </div>
      <div className="shrink-0 border-t border-line bg-bg px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
        <Button size="lg" variant="secondary" block onClick={onEdit}><Pencil size={18} /> Edit stats</Button>
      </div>
    </Overlay>
  )
}

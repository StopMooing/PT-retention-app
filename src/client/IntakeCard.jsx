// Home: "A few questions from <coach>" for a client with a coach who hasn't answered the
// starting questions yet. Hidden once answered, or after "Later" on this phone. The sheet
// saves to client_intake (src/lib/intake.js); the coach sees the answers on Overview.
import { useEffect, useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { Card, Button, Sheet } from '../ui'
import { fetchIntake, saveIntake, intakeLater, setIntakeLater, INTAKE_GOALS, INTAKE_EQUIPMENT, INTAKE_EXPERIENCE, WEEKDAYS } from '../lib/intake'

const cx = (...c) => c.filter(Boolean).join(' ')

function Pill({ on, onClick, children }) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={on}
      className={cx('min-h-10 px-3.5 py-2 rounded-full text-[14px] font-bold transition-colors text-left', on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink')}
    >
      {children}
    </button>
  )
}

function Question({ title, hint, children }) {
  return (
    <section>
      <p className="text-[15px] font-bold text-ink">{title}</p>
      {hint && <p className="text-[13px] text-muted mt-0.5">{hint}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  )
}

const area = 'w-full min-h-[84px] px-4 py-3 rounded-[16px] border border-line-strong bg-surface text-ink text-[16px] placeholder:text-faint outline-none focus:border-accent resize-none'

// initial: answers already given (Profile > Your answers), to change them.
export function IntakeSheet({ open, onClose, clientId, coach, onSaved, initial = null }) {
  const [a, setA] = useState(() => ({
    goals: initial?.goals ?? [], goal_note: initial?.goal_note ?? '', injuries: initial?.injuries ?? '',
    training_days: initial?.training_days ?? [], equipment: initial?.equipment ?? null, experience: initial?.experience ?? null,
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const set = (k, v) => setA((p) => ({ ...p, [k]: v }))
  const toggleGoal = (g) => set('goals', a.goals.includes(g) ? a.goals.filter((x) => x !== g) : [...a.goals, g])
  const toggleDay = (d) => set('training_days', a.training_days.includes(d) ? a.training_days.filter((x) => x !== d) : [...a.training_days, d])
  const ready = a.goals.length > 0 && a.training_days.length > 0 && a.equipment && a.experience

  async function save() {
    setSaving(true)
    setError(null)
    const { data, error: e } = await saveIntake(clientId, a)
    setSaving(false)
    if (e) { setError("Couldn't save. Check your signal and try again."); return }
    onSaved(data)
  }

  return (
    <Sheet
      open={open} onClose={onClose} title={initial ? 'Your answers' : `A few questions from ${coach}`}
      footer={
        <div>
          {error && <p role="alert" className="text-[13px] font-semibold text-bad mb-2">{error}</p>}
          <Button block size="lg" onClick={save} disabled={!ready || saving}>{saving ? 'Saving...' : initial ? 'Save' : `Send to ${coach}`}</Button>
        </div>
      }
    >
      <div className="space-y-6 pb-2">
        <p className="text-[15px] text-muted">So {coach} can set up training that fits you. Takes about a minute.</p>
        <Question title="What do you want from training?" hint="Pick as many as you like.">
          <div className="flex flex-wrap gap-2">
            {INTAKE_GOALS.map(([k, l]) => <Pill key={k} on={a.goals.includes(k)} onClick={() => toggleGoal(k)}>{l}</Pill>)}
          </div>
          <textarea className={cx(area, 'mt-3')} maxLength={1000} placeholder="Anything else? A wedding, a fun run, keeping up with the kids..." value={a.goal_note} onChange={(e) => set('goal_note', e.target.value)} />
        </Question>
        <Question title="Any injuries or pain we should know about?" hint="Leave it blank if there's nothing.">
          <textarea className={area} maxLength={1000} placeholder="For example: sore lower back after long days sitting" value={a.injuries} onChange={(e) => set('injuries', e.target.value)} />
        </Question>
        <Question title="Which days can you usually train?" hint={a.training_days.length ? `${a.training_days.length} ${a.training_days.length === 1 ? 'day' : 'days'} a week` : 'Tap every day that works.'}>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((label, i) => (
              <button
                key={label} type="button" onClick={() => toggleDay(i + 1)} aria-pressed={a.training_days.includes(i + 1)}
                className={cx('h-11 rounded-[14px] text-[13px] font-bold', a.training_days.includes(i + 1) ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink')}
              >{label}</button>
            ))}
          </div>
        </Question>
        <Question title="Where will you train?">
          <div className="flex flex-wrap gap-2">
            {INTAKE_EQUIPMENT.map(([k, l]) => <Pill key={k} on={a.equipment === k} onClick={() => set('equipment', k)}>{l}</Pill>)}
          </div>
        </Question>
        <Question title="How much have you trained before?">
          <div className="flex flex-wrap gap-2">
            {INTAKE_EXPERIENCE.map(([k, l]) => <Pill key={k} on={a.experience === k} onClick={() => set('experience', k)}>{l}</Pill>)}
          </div>
        </Question>
      </div>
    </Sheet>
  )
}

export default function IntakeCard({ client, coachName, showToast }) {
  const [state, setState] = useState('loading') // loading | ask | done
  const [open, setOpen] = useState(false)
  const coach = coachName || 'your coach'

  useEffect(() => {
    if (!client.pt_id || intakeLater(client.id)) return
    let live = true
    fetchIntake(client.id).then(({ data, error }) => { if (live && !error) setState(data ? 'done' : 'ask') })
    return () => { live = false }
  }, [client.id, client.pt_id])

  if (state !== 'ask') return null
  return (
    <>
      <Card className="flex items-center gap-3.5">
        <ClipboardList size={26} className="text-ink shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-bold text-ink">A few questions from {coach}</p>
          <p className="text-[13px] text-muted">Your goals, injuries and how you like to train.</p>
          <button onClick={() => { setIntakeLater(client.id); setState('done') }} className="text-[13px] font-semibold text-muted underline underline-offset-2 mt-1">Later</button>
        </div>
        <Button onClick={() => setOpen(true)}>Start</Button>
      </Card>
      <IntakeSheet
        open={open} onClose={() => setOpen(false)} clientId={client.id} coach={coach}
        onSaved={() => { setOpen(false); setState('done'); showToast?.(`Thanks. ${coach === 'your coach' ? 'Your coach' : coach} can see your answers now.`) }}
      />
    </>
  )
}

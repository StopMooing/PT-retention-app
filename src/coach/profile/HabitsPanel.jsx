// Habits on Overview: one row per habit with the last 14 days and the streak. Hidden when
// the client has none; habits are set on the Habits page.
import { useNavigate } from 'react-router-dom'
import { Heart, Flame, Check, ChevronRight } from 'lucide-react'
import { Button } from '../../ui'
import { Panel } from './parts'
import { toLocalDateStr, addDays, formatDate } from '../lib'
import { habitStreak } from '../../tools/dates'

function done(logs, habitId, day) {
  return logs.some((l) => l.habit_id === habitId && l.completed_date === day && l.completed)
}

export default function HabitsPanel({ habits, habitLogs }) {
  const navigate = useNavigate()
  if (!habits?.length) return null
  const today = toLocalDateStr()
  const doneToday = habits.filter((h) => done(habitLogs, h.id, today)).length

  return (
    <Panel
      title="Habits"
      icon={Heart}
      sub={`${doneToday} of ${habits.length} today`}
      action={<Button variant="ghost" size="sm" onClick={() => navigate('/habits')}>Manage <ChevronRight size={16} /></Button>}
      padded={false}
    >
      <ul className="divide-y divide-line border-t border-line">
        {habits.map((habit) => {
          // Same streak function as the Habits page, so both screens agree.
          const s = habitStreak(habitLogs, habit.id)
          return (
            <li key={habit.id} className="px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xl shrink-0">{habit.icon || '✅'}</span>
                <p className="flex-1 min-w-0 font-bold text-ink truncate">{habit.name}</p>
                {s > 0 && <span className="text-[13px] font-bold text-ink inline-flex items-center gap-0.5 tabular-nums"><Flame size={14} className="text-accent" />{s}</span>}
              </div>
              <div className="flex gap-1 mt-2">
                {Array.from({ length: 14 }, (_, i) => {
                  const day = addDays(today, i - 13)
                  const ok = done(habitLogs, habit.id, day)
                  return (
                    <span
                      key={day}
                      title={`${formatDate(day, { day: 'numeric', month: 'short' })}${ok ? ', done' : ''}`}
                      className={`flex-1 max-w-6 aspect-square rounded-full flex items-center justify-center ${ok ? 'bg-accent text-on-accent' : day === today ? 'border-2 border-dashed border-line-strong' : 'bg-surface-2'}`}
                    >
                      {ok && <Check size={10} strokeWidth={3} />}
                    </span>
                  )
                })}
              </div>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

// Training > This week: every day Monday to Sunday. A session not done yet can be dragged to
// another day (press and hold on a phone, so scrolling still works); a day with nothing on
// it is a rest day, and tapping it adds a session there.
import { useRef, useState } from 'react'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, pointerWithin } from '@dnd-kit/core'
import { MoreHorizontal, Plus, GripVertical } from 'lucide-react'
import { Card, Button } from '../ui'
import { parseDay } from './dates'

const cx = (...c) => c.filter(Boolean).join(' ')

function DayCell({ ds, today, children, canDrop, dragging }) {
  const { setNodeRef, isOver } = useDroppable({ id: ds, disabled: !canDrop })
  const day = parseDay(ds)
  const isToday = ds === today
  return (
    <div
      ref={setNodeRef}
      className={cx('flex gap-3 pl-4 pr-2 transition-colors', isOver && canDrop ? 'bg-accent-soft' : dragging && canDrop ? 'bg-surface-2/40' : '')}
    >
      <span className="w-10 shrink-0 text-center pt-3.5">
        <span className={cx('block text-[12px] font-semibold', isToday ? 'text-ink' : 'text-muted')}>{isToday ? 'Today' : day.toLocaleDateString('en-AU', { weekday: 'short' })}</span>
        <span className="block font-display text-[22px] leading-none text-ink tabular-nums">{day.getDate()}</span>
      </span>
      <div className="flex-1 min-w-0 flex flex-col justify-center py-1.5 min-h-[64px]">{children}</div>
    </div>
  )
}

function SessionRow({ sw, done, name, line, isToday, onOpen, onOptions }) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: sw.id, disabled: done })
  return (
    <div ref={setNodeRef} className={cx('flex items-center gap-1', isDragging && 'opacity-30')}>
      <button
        {...(done ? {} : listeners)}
        {...(done ? {} : attributes)}
        onClick={() => onOpen(sw)}
        className={cx('flex-1 min-w-0 text-left flex items-center gap-2 py-2 min-h-[52px] touch-manipulation', !done && 'select-none [-webkit-touch-callout:none]')}
      >
        <span className="flex-1 min-w-0">
          <span className="block text-[16px] font-bold text-ink truncate">{name}</span>
          {line && <span className="block text-[13px] text-muted truncate mt-0.5">{line}</span>}
        </span>
        {done && <span className="h-8 px-3 rounded-full inline-flex items-center text-[13px] font-bold bg-accent-soft text-ink shrink-0">Done</span>}
        {!done && <GripVertical size={16} className="text-faint shrink-0" aria-hidden="true" />}
      </button>
      {!done && isToday && <Button size="sm" onClick={() => onOpen(sw)}>Start</Button>}
      {!done && (
        <button onClick={() => onOptions(sw)} aria-label="Workout options" className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 shrink-0">
          <MoreHorizontal size={20} />
        </button>
      )}
    </div>
  )
}

// days: the seven 'YYYY-MM-DD' of the week. sessionsFor(ds): that day's sessions.
// earliest: the first day a session can be added or moved to. onMove(sw, ds) moves one.
export default function WeekPlan({ days, today, earliest, sessionsFor, isDone, nameOf, lineOf, onOpen, onOptions, onAdd, onMove }) {
  const [dragId, setDragId] = useState(null)
  // A drag ends with a click on the row it started on; that click must not open the workout.
  const justDragged = useRef(false)
  const open = (sw) => { if (!justDragged.current) onOpen(sw) }
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )
  const all = days.flatMap((ds) => sessionsFor(ds))
  const dragged = all.find((sw) => sw.id === dragId)
  const anyMovable = all.some((sw) => !isDone(sw))

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={({ active }) => { setDragId(active.id); justDragged.current = true }}
        onDragCancel={() => { setDragId(null); setTimeout(() => { justDragged.current = false }, 300) }}
        onDragEnd={({ active, over }) => {
          setDragId(null)
          setTimeout(() => { justDragged.current = false }, 300)
          const sw = all.find((s) => s.id === active.id)
          if (sw && over && over.id !== sw.scheduled_date) onMove(sw, over.id)
        }}
      >
        <Card padded={false} className="overflow-hidden divide-y divide-line">
          {days.map((ds) => {
            const list = sessionsFor(ds)
            const canDrop = ds >= earliest
            return (
              <DayCell key={ds} ds={ds} today={today} canDrop={canDrop} dragging={!!dragId}>
                {list.map((sw) => (
                  <SessionRow
                    key={sw.id}
                    sw={sw}
                    done={isDone(sw)}
                    name={nameOf(sw)}
                    line={lineOf(sw)}
                    isToday={ds === today}
                    onOpen={open}
                    onOptions={onOptions}
                  />
                ))}
                {list.length === 0 && (
                  canDrop ? (
                    <button onClick={() => onAdd(ds)} className="self-start h-10 -ml-2 px-2 rounded-[12px] inline-flex items-center gap-1.5 text-[14px] text-faint hover:text-ink hover:bg-surface-2">
                      Rest day <Plus size={14} className="ml-1" /> <span className="font-semibold">Add</span>
                    </button>
                  ) : (
                    <p className="text-[14px] text-faint">Rest day</p>
                  )
                )}
              </DayCell>
            )
          })}
        </Card>
        <DragOverlay>
          {dragged ? (
            <div className="rounded-[14px] bg-surface shadow-lg border border-accent px-4 py-3 text-[16px] font-bold text-ink">{nameOf(dragged)}</div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {anyMovable && <p className="text-[13px] text-muted px-1">Doing a session on another day? Hold it and drag it there.</p>}
    </>
  )
}

// Reorder exercises by dragging: one short row per exercise so a drag is a short move, a grip
// handle to grab (press and hold on a phone, so scrolling still works), and the keyboard
// (space to pick up, arrows, space to drop) for anyone not using a mouse or finger.
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { restrictToVerticalAxis, restrictToParentElement } from './dragLimits'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'

function Row({ id, badge, name, detail }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-3 min-w-0 rounded-[16px] border bg-surface px-3 min-h-[60px] ${isDragging ? 'relative z-10 border-accent shadow-lg' : 'border-line'}`}
    >
      <button
        type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={`Move ${name}`}
        className="w-10 h-11 -ml-1 rounded-[12px] flex items-center justify-center text-muted hover:bg-surface-2 cursor-grab active:cursor-grabbing touch-none"
      >
        <GripVertical size={20} />
      </button>
      <span className="min-w-7 h-7 px-1.5 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums bg-surface-2 text-muted">{badge}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold text-ink truncate">{name}</span>
        {detail && <span className="block text-[13px] text-muted truncate">{detail}</span>}
      </span>
    </li>
  )
}

// rows: [{ id, badge, name, detail }]. onMove(from, to) moves one row.
export default function ReorderList({ rows, onMove }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = rows.map((r) => r.id)
  return (
    <DndContext
      sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return
        onMove(ids.indexOf(active.id), ids.indexOf(over.id))
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-2 min-w-0">
          {rows.map((r) => <Row key={r.id} {...r} />)}
        </ol>
      </SortableContext>
    </DndContext>
  )
}


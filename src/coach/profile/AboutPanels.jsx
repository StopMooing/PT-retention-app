// About the client: their goal (one line under their name in the profile header), injuries,
// private coach notes and progress photos (Overview).
import { useEffect, useState } from 'react'
import { Flag, AlertCircle, FileText, Camera, Plus, Pencil, Columns2 } from 'lucide-react'
import PhotoCompare from '../../lib/PhotoCompare'
import { Button, PhotoViewer } from '../../ui'
import { usePhotoUrls } from '../../lib/photos'
import { Panel, TextArea } from './parts'
import { formatDate, relativeDay, firstName } from '../lib'
import { fetchIntake } from '../../lib/intake'

export function EditableText({ title, icon, value, note = null, placeholder, emptyText, onSave, className }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function save() {
    setSaving(true)
    setError(null)
    const err = await onSave(draft)
    setSaving(false)
    if (err) setError(err)
    else setEditing(false)
  }

  return (
    <Panel
      title={title}
      icon={icon}
      className={className}
      action={!editing && (
        <Button variant="ghost" size="sm" onClick={() => { setDraft(value); setEditing(true) }}>
          <Pencil size={15} /> Edit
        </Button>
      )}
    >
      {editing ? (
        <>
          <TextArea rows={3} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} />
          {error && <p className="text-[13px] text-bad mt-2">{error}</p>}
          <div className="flex gap-2 mt-2.5">
            <Button onClick={save} disabled={saving}>{saving ? 'Saving' : 'Save'}</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </>
      ) : value ? (
        <>
          <p className="text-[15px] text-ink leading-relaxed whitespace-pre-wrap">{value}</p>
          {note && <p className="text-[13px] text-muted mt-1">{note}</p>}
        </>
      ) : (
        <p className="text-[15px] text-muted">{emptyText}</p>
      )}
    </Panel>
  )
}

// The goal, once, under the client's name in the profile header: tap the pencil to change it.
export function GoalLine({ clientGoal, onSaveGoal }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    setSaving(true)
    setError(null)
    const err = await onSaveGoal(draft.trim())
    setSaving(false)
    if (err) setError(err)
    else setEditing(false)
  }
  if (editing) {
    return (
      <div className="mt-1.5 max-w-[520px]">
        <input
          autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={140} aria-label="Goal"
          onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false) }}
          placeholder="For example, lose 10 kg by summer"
          className="w-full h-10 px-3 rounded-[12px] border border-line-strong bg-surface text-ink text-[15px] outline-none focus:border-accent"
        />
        {error && <p className="text-[13px] text-bad mt-1">{error}</p>}
        <div className="flex gap-2 mt-2">
          <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Saving' : 'Save goal'}</Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      </div>
    )
  }
  return (
    <button type="button" onClick={() => { setDraft(clientGoal ?? ''); setEditing(true) }} className="group mt-1.5 inline-flex items-center gap-1.5 text-left text-[15px] text-muted hover:text-ink">
      <Flag size={14} className="shrink-0" />
      {clientGoal ? clientGoal : <span className="underline underline-offset-2">Add a goal</span>}
      <Pencil size={13} className="shrink-0 opacity-60 group-hover:opacity-100" aria-label="Change goal" />
    </button>
  )
}

// Injuries stand out in amber once something is recorded. Until the coach writes their own,
// what the client wrote about injuries in their starting answers shows here, so the card
// never says "nothing" while the client told us otherwise.
export function InjuriesPanel({ client, clientLimitations, onSaveLimitations }) {
  const [fromIntake, setFromIntake] = useState('')
  useEffect(() => {
    if (clientLimitations?.trim() || !client?.id) return
    let live = true
    fetchIntake(client.id).then(({ data }) => { if (live) setFromIntake(data?.injuries?.trim() || '') })
    return () => { live = false }
  }, [client?.id, clientLimitations])
  const own = clientLimitations?.trim()
  const shown = own || fromIntake
  return (
    <EditableText
      className={shown ? '!bg-warn-soft !border-transparent' : undefined}
      title="Injuries and limitations" icon={AlertCircle} value={shown}
      note={!own && fromIntake ? 'From their starting answers.' : null}
      placeholder="For example, left knee, avoid deep squats" emptyText="Nothing recorded." onSave={onSaveLimitations}
    />
  )
}

export function CoachNotes({ client, savedNotes, onSaveNote }) {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [all, setAll] = useState(false)
  const name = firstName(client.full_name)
  const shown = all ? savedNotes : savedNotes.slice(0, 3)

  async function saveNote() {
    setSaving(true)
    const ok = await onSaveNote(text)
    setSaving(false)
    if (ok) { setText(''); setAdding(false) }
  }

  return (
    <Panel
      title="Coach notes"
      icon={FileText}
      sub={<span className="max-sm:hidden">Only you see these</span>}
      action={!adding && <Button variant="soft" size="sm" onClick={() => setAdding(true)}><Plus size={16} /> Add</Button>}
      padded={false}
    >
      {adding && (
        <div className="px-4 pb-4 pt-2">
          <TextArea rows={4} autoFocus placeholder={`A note about ${name}`} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2 mt-2.5">
            <Button onClick={saveNote} disabled={saving || !text.trim()}>{saving ? 'Saving' : 'Save note'}</Button>
            <Button variant="ghost" onClick={() => { setAdding(false); setText('') }}>Cancel</Button>
          </div>
        </div>
      )}
      {savedNotes.length === 0 && !adding ? (
        <p className="px-4 pb-4 text-[15px] text-muted">Life events, what motivates {name}, anything worth remembering. Only you see these.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {shown.map((note, i) => (
            <li key={note.id ?? i} className="px-4 py-3.5">
              <p className="text-[13px] text-muted mb-1">{formatDate(note.created_at)} · {relativeDay(note.created_at)}</p>
              <p className="text-[15px] text-ink leading-relaxed whitespace-pre-wrap">{note.text}</p>
            </li>
          ))}
          {savedNotes.length > 3 && (
            <li><button onClick={() => setAll(!all)} className="w-full px-4 py-3 text-[13px] font-bold text-muted hover:text-ink text-left">{all ? 'Show fewer' : `Show all ${savedNotes.length} notes`}</button></li>
          )}
        </ul>
      )}
    </Panel>
  )
}

// Hidden until they upload one.
export function PhotosPanel({ progressPhotos }) {
  const photoUrls = usePhotoUrls(progressPhotos)
  const [viewing, setViewing] = useState(null)
  const [comparing, setComparing] = useState(false)
  if (progressPhotos.length === 0) return null
  return (
    <Panel title="Progress photos" icon={Camera} sub={String(progressPhotos.length)} action={progressPhotos.length > 1 && <Button variant="ghost" size="sm" onClick={() => setComparing(true)}><Columns2 size={16} /> Compare</Button>}>
      <div className="grid grid-cols-4 gap-2">
        {progressPhotos.slice(0, 8).map((photo) => (
          <button key={photo.id} onClick={() => setViewing(photo)} className="text-left" aria-label={`View photo from ${formatDate(photo.taken_date || photo.created_at)}`}>
            {photoUrls[photo.id]
              ? <img src={photoUrls[photo.id]} alt="" className="w-full aspect-square rounded-[14px] object-cover bg-surface-2" />
              : <span className="block w-full aspect-square rounded-[14px] bg-surface-2" />}
            <span className="block text-xs text-muted mt-1">
              {formatDate(photo.taken_date || photo.created_at, { day: 'numeric', month: 'short' })}
            </span>
          </button>
        ))}
      </div>
      {comparing && <PhotoCompare photos={progressPhotos} urls={photoUrls} onClose={() => setComparing(false)} />}
      {viewing && (
        <PhotoViewer
          src={photoUrls[viewing.id]}
          caption={formatDate(viewing.taken_date || viewing.created_at)}
          onClose={() => setViewing(null)}
        />
      )}
    </Panel>
  )
}

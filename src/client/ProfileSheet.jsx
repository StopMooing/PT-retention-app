// Profile and settings: photo, name, light or dark mode, resources, sign out.
import { useEffect, useRef, useState } from 'react'
import Membership from './Membership'
import { Camera, BookOpen, ChevronRight, LogOut, ClipboardList } from 'lucide-react'
import { supabase } from '../supabase'
import { Sheet, Avatar, ThemeSwitch, Button } from '../ui'
import { NotificationSettingsRow } from '../lib/Notifications'
import { fetchIntake, saveTrainingDays, intakeLines } from '../lib/intake'
import { IntakeSheet } from './IntakeCard'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// The days they can train, from their starting answers. Their coach plans sessions on these
// days (and sees a note when a session sits on another day), so they keep them current here.
function TrainingDaysRow({ client }) {
  const [saved, setSaved] = useState(null) // weekdays as stored
  const [days, setDays] = useState(null) // weekdays being picked
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    if (!client?.id) return
    let live = true
    fetchIntake(client.id).then(({ data }) => {
      if (!live) return
      const d = data?.training_days ?? []
      setSaved(d)
      setDays(d)
    })
    return () => { live = false }
  }, [client?.id])
  if (!days) return null
  const changed = days.join() !== (saved ?? []).join()
  const toggle = (d) => { setMsg(null); setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b)) }
  async function save() {
    setSaving(true)
    const { error } = await saveTrainingDays(client.id, days)
    setSaving(false)
    if (error) { setMsg("Couldn't save. Try again."); return }
    setSaved(days)
    setMsg(client.pt_id ? 'Saved. Your coach sees your new days.' : 'Saved.')
  }
  return (
    <div>
      <p className="text-sm font-semibold text-ink mb-1">Days you can train</p>
      <p className="text-[13px] text-muted mb-2">{client.pt_id ? 'Your coach plans your sessions on these days.' : 'Your sessions go on these days.'}</p>
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Days you can train">
        {WEEKDAYS.map((w, i) => {
          const on = days.includes(i + 1)
          return (
            <button key={w} type="button" aria-pressed={on} onClick={() => toggle(i + 1)} className={`h-11 rounded-full text-[13px] font-bold transition-colors ${on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted hover:text-ink'}`}>{w}</button>
          )
        })}
      </div>
      {changed && <Button className="mt-2.5" size="sm" disabled={saving || days.length === 0} onClick={save}>{saving ? 'Saving' : 'Save days'}</Button>}
      {msg && <p role="status" className="text-[13px] text-muted mt-2">{msg}</p>}
    </div>
  )
}

export default function ProfileSheet({ open, onClose, client, setClient, hasResources, onOpenResources, coachName, coachPhoto }) {
  // Your coach, and the starting answers you gave them (change them any time).
  const [intake, setIntake] = useState(undefined)
  const [answersOpen, setAnswersOpen] = useState(false)
  useEffect(() => {
    if (!open || !client.pt_id) return
    let live = true
    fetchIntake(client.id).then(({ data }) => { if (live) setIntake(data ?? null) })
    return () => { live = false }
  }, [open, client.id, client.pt_id])
  const fileRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)

  async function handleUpload(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !client) return
    setUploading(true)
    setError(null)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const ext = file.name.split('.').pop()
      const path = `${user.id}/profile.${ext}`
      const { error: uploadError } = await supabase.storage.from('profile-photos').upload(path, file, { upsert: true })
      if (uploadError) throw uploadError
      // Same file path each time, so a version on the end makes phones load the new photo.
      const publicUrl = `${supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
      const { error: rowError } = await supabase.from('clients').update({ profile_photo_url: publicUrl }).eq('id', client.id)
      if (rowError) throw rowError
      setClient((prev) => ({ ...prev, profile_photo_url: publicUrl }))
    } catch (err) {
      console.error('Profile photo error:', err)
      setError("Couldn't change your photo. Try again.")
    } finally { setUploading(false) }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Profile">
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <button onClick={() => fileRef.current?.click()} disabled={uploading} className="relative rounded-full shrink-0" aria-label="Change profile photo">
            <Avatar name={client.full_name} src={client.profile_photo_url} size={72} className={uploading ? 'animate-pulse' : ''} />
            <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-accent text-on-accent border-2 border-surface flex items-center justify-center">
              <Camera size={14} />
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
          <div className="min-w-0">
            <p className="font-display text-[26px] leading-tight text-ink truncate">{client.full_name}</p>
            {client.email && <p className="text-[13px] text-muted truncate">{client.email}</p>}
            <button onClick={() => fileRef.current?.click()} className="text-[13px] font-semibold text-ink underline underline-offset-2 mt-1">{uploading ? 'Uploading...' : 'Change photo'}</button>
          </div>
        </div>
        {error && <p role="alert" className="text-[13px] font-semibold text-bad -mt-3">{error}</p>}

        <div>
          <p className="text-sm font-semibold text-ink mb-2">Appearance</p>
          <ThemeSwitch />
        </div>

        {client.pt_id && (
          <div className="rounded-[20px] bg-surface-2 divide-y divide-line">
            <div className="flex items-center gap-3 px-4 py-3">
              <Avatar name={coachName || 'Coach'} src={coachPhoto} size={36} />
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-bold text-ink truncate">{coachName || 'Your coach'}</span>
                <span className="block text-[13px] text-muted">Your coach</span>
              </span>
            </div>
            {intake !== undefined && (
              <button onClick={() => setAnswersOpen(true)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:brightness-95">
                <ClipboardList size={18} className="text-muted shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold text-ink">{intake ? 'Your goals and answers' : 'Answer a few questions'}</span>
                  <span className="block text-[13px] text-muted truncate">{intake ? intakeLines(intake).map((l) => l.text).slice(0, 2).join(' · ') : `So ${coachName || 'your coach'} can fit your training to you`}</span>
                </span>
                <ChevronRight size={18} className="text-faint shrink-0" />
              </button>
            )}
          </div>
        )}
        {client.pt_id && open && <Membership client={client} coachName={coachName} variant="profile" />}
        {answersOpen && (
          <IntakeSheet
            open onClose={() => setAnswersOpen(false)} clientId={client.id} coach={coachName || 'your coach'} initial={intake}
            onSaved={(row) => { setIntake(row); setAnswersOpen(false) }}
          />
        )}

        <TrainingDaysRow client={client} />

        <NotificationSettingsRow role="client" />

        {hasResources && (
          <button onClick={onOpenResources} className="w-full flex items-center gap-3 px-4 py-3 rounded-[20px] bg-surface-2 hover:brightness-95 text-left">
            <span className="w-9 h-9 rounded-full bg-tan text-on-tan flex items-center justify-center shrink-0"><BookOpen size={18} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-bold text-ink">Resources</span>
              <span className="block text-[13px] text-muted">Guides and reading from your coach</span>
            </span>
            <ChevronRight size={18} className="text-faint" />
          </button>
        )}

        <button
          onClick={async () => { await supabase.auth.signOut(); window.location.href = '/' }}
          className="self-center mx-auto h-10 px-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-muted hover:text-ink"
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </Sheet>
  )
}

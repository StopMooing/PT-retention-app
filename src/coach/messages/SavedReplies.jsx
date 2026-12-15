// Saved replies: messages a coach sends often, kept once (coach_saved_replies) and dropped
// into the composer with a tap. The draft can be saved as a new one from the same sheet.
import { useEffect, useState } from 'react'
import { MessageSquareText, Plus, X } from 'lucide-react'
import { supabase } from '../../supabase'
import { Sheet, Button } from '../../ui'

export function SavedRepliesButton({ draft, onPick, disabled }) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState(null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    let live = true
    supabase.from('coach_saved_replies').select('id, body').order('created_at', { ascending: false }).then(({ data, error: e }) => {
      if (!live) return
      if (e) { console.error('Saved replies load error:', e); setError("Couldn't load your saved replies.") }
      setList(data ?? [])
    })
    return () => { live = false }
  }, [open])

  const text = draft.trim()
  const already = !!list?.some((r) => r.body.trim() === text)

  async function saveDraft() {
    if (!text || already || saving) return
    setSaving(true)
    setError(null)
    const { data, error: e } = await supabase.from('coach_saved_replies').insert({ body: text.slice(0, 2000) }).select('id, body').single()
    setSaving(false)
    if (e) { console.error('Save reply error:', e); setError("Couldn't save that. Try again."); return }
    setList((prev) => [data, ...(prev ?? [])])
  }

  async function remove(r) {
    if (!window.confirm('Remove this saved reply?')) return
    const { error: e } = await supabase.from('coach_saved_replies').delete().eq('id', r.id)
    if (e) { console.error('Remove reply error:', e); setError("Couldn't remove that. Try again."); return }
    setList((prev) => prev.filter((x) => x.id !== r.id))
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-label="Saved replies"
        className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-muted hover:bg-surface-2 disabled:opacity-40"
      >
        <MessageSquareText size={20} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Saved replies">
        {text && !already && (
          <Button variant="secondary" block onClick={saveDraft} disabled={saving} className="mb-4">
            <Plus size={17} /> {saving ? 'Saving' : 'Save what you typed'}
          </Button>
        )}
        {error && <p role="alert" className="text-[13px] font-semibold text-bad mb-3">{error}</p>}
        {list && list.length === 0 && (
          <p className="text-[15px] text-muted">Nothing saved yet. Type a message you send often, then open this and tap Save what you typed.</p>
        )}
        {list && list.length > 0 && (
          <ul className="rounded-[16px] border border-line divide-y divide-line overflow-hidden">
            {list.map((r) => (
              <li key={r.id} className="flex items-start">
                <button onClick={() => { onPick(r.body); setOpen(false) }} className="flex-1 min-w-0 text-left px-4 py-3 text-[15px] text-ink hover:bg-surface-2 whitespace-pre-wrap line-clamp-3">
                  {r.body}
                </button>
                <button onClick={() => remove(r)} aria-label="Remove saved reply" className="w-11 h-11 shrink-0 flex items-center justify-center text-faint hover:text-bad">
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {list && list.length > 0 && <p className="text-[13px] text-muted mt-3">Tap one to put it in your message. You can change it before sending.</p>}
      </Sheet>
    </>
  )
}

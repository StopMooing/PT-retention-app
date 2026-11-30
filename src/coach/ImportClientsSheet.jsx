// Bring clients across from a spreadsheet: a CSV saved from Excel, Google Sheets, Numbers,
// or another coaching app's client export (Trainerize, TrueCoach and others all export
// CSV). Column names are matched loosely, so "First Name" + "Last Name", "Name", "Client",
// "Email Address", "Mobile" and so on all work. The coach sees every row before anything
// is saved, can untick any, and each new client gets their own invite link as usual.
import { useMemo, useState } from 'react'
import { Upload, Check, FileSpreadsheet } from 'lucide-react'
import { supabase } from '../supabase'
import { Sheet, Button } from '../ui'

import { readClients, MAX_ROWS } from './importClients'

export default function ImportClientsSheet(props) {
  if (!props.open) return null
  return <ImportBody {...props} />
}

function ImportBody({ onClose, coachId, existing, onImported }) {
  const [file, setFile] = useState(null)
  const [read, setRead] = useState(null)
  const [skip, setSkip] = useState(() => new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)

  async function choose(e) {
    const f = e.target.files?.[0]
    if (!f) return
    setError(null)
    if (f.size > 2_000_000) { setError('That file is over 2 MB. Save just the client list as a CSV and try again.'); return }
    if (!/\.(csv|txt)$/i.test(f.name)) { setError('Save the spreadsheet as a CSV first (in Excel or Google Sheets: File, then Save as or Download, then CSV).'); return }
    const text = await f.text()
    const r = readClients(text, existing)
    if (r.error) { setError(r.error); return }
    setFile(f.name)
    setRead(r)
    setSkip(new Set(r.rows.map((row, i) => (row.problem ? i : null)).filter((i) => i !== null)))
  }

  const chosen = useMemo(() => (read?.rows ?? []).filter((r, i) => !skip.has(i) && !r.problem), [read, skip])

  async function save() {
    if (!chosen.length) return
    setSaving(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('clients')
      .insert(chosen.map((r) => ({ full_name: r.full_name, email: r.email, phone: r.phone, goal: r.goal, pt_id: coachId, status: 'Engaged' })))
      .select()
    setSaving(false)
    if (err) { console.error('Import error:', err); setError("Couldn't add those clients. Nothing was saved. Try again."); return }
    onImported?.(data ?? [])
    setDone(data?.length ?? 0)
  }

  if (done !== null) {
    return (
      <Sheet open onClose={onClose} title="Clients added">
        <div className="text-center py-4">
          <span className="mx-auto w-14 h-14 rounded-full bg-accent text-on-accent flex items-center justify-center"><Check size={28} /></span>
          <p className="mt-4 text-[17px] font-bold text-ink">{done === 1 ? '1 client added' : `${done} clients added`}</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-muted">They're in your client list. Each one has an invite link: copy it from their row and send it when you're ready.</p>
          <Button size="lg" block className="mt-5" onClick={onClose}>Done</Button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open onClose={onClose} title="Import clients">
      <div className="space-y-4">
        {!read && (
          <>
            <p className="text-[14px] leading-relaxed text-muted">
              Add a whole client list at once from a spreadsheet, or from another coaching app's client export. Save it as a CSV with a column for names, and emails and phones if you have them.
            </p>
            <label className="flex flex-col items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-line-strong px-4 py-8 text-center cursor-pointer hover:bg-surface-2 transition-colors">
              <Upload size={24} className="text-muted" />
              <span className="text-[15px] font-bold text-ink">Choose a CSV file</span>
              <span className="text-[13px] text-muted">Up to {MAX_ROWS} clients</span>
              <input type="file" accept=".csv,text/csv,.txt" onChange={choose} className="sr-only" />
            </label>
          </>
        )}

        {read && (
          <>
            <p className="flex items-center gap-2 text-[14px] text-muted"><FileSpreadsheet size={16} /> <span className="truncate">{file}</span></p>
            <ul className="max-h-[46vh] overflow-y-auto rounded-[16px] border border-line divide-y divide-line">
              {read.rows.map((r, i) => {
                const on = !skip.has(i) && !r.problem
                return (
                  <li key={i}>
                    <label className={`flex items-start gap-3 px-3.5 py-2.5 ${r.problem ? 'opacity-60' : 'cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={!!r.problem}
                        onChange={() => setSkip((prev) => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next })}
                        className="mt-1 w-4 h-4 accent-[var(--accent)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-bold text-ink truncate">{r.full_name || 'No name'}</span>
                        <span className="block text-[13px] text-muted truncate">{[r.email, r.phone].filter(Boolean).join(' · ') || 'No email or phone'}</span>
                        {r.problem && <span className="block text-[12px] font-semibold text-warn">{r.problem}, skipped</span>}
                        {!r.problem && !r.email && <span className="block text-[12px] text-muted">Add an email later to send their invite</span>}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
            {read.more && <p className="text-[13px] text-muted">Only the first {MAX_ROWS} rows are shown. Import the rest as a second file.</p>}
          </>
        )}

        {error && <p role="alert" className="text-sm text-bad bg-bad-soft rounded-[14px] px-4 py-3">{error}</p>}

        {read && (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Button size="lg" block onClick={save} disabled={saving || chosen.length === 0}>
              {saving ? 'Adding' : chosen.length === 1 ? 'Add 1 client' : `Add ${chosen.length} clients`}
            </Button>
            <Button size="lg" variant="secondary" block onClick={() => { setRead(null); setFile(null); setError(null) }}>Choose another file</Button>
          </div>
        )}
      </div>
    </Sheet>
  )
}

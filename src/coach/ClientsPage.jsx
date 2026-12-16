// Clients: every client in one list, with search, status filters and views (Summary,
// Training, Nutrition, Body, Check-ins) that swap the columns. Tap a column heading to sort
// by it. The Overview (Dashboard.jsx) is for what needs doing today; this page is the list.
// Both read useCoachClients, so statuses and counts always match.
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Search, ChevronRight, Plus, Upload, Send, MessageCircle, Users, ArrowUp, ArrowDown } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Button, Chip, Segmented, Avatar, EmptyState } from '../ui'
import { STATUS, relativeDay, formatDate, toLocalDateStr, addDays, programWeekLine } from './lib'
import { useCoachClients } from './useCoachClients'
import { HealthBar, Pager, InviteButton, AddClientSheet, WeekBars } from './clientParts'
import ImportClientsSheet from './ImportClientsSheet'
import NudgeSheet from './NudgeSheet'
import QuickLook from './QuickLook'
import { fetchAllPages } from '../lib/exerciseLibrary'
import { latestPB, fmtKg, fmtEstMax, weightChange, weightSeries, logsForDate, foodTotals, nutritionTargetsFor } from '../client/metrics'
import { liftBests } from '../lib/exerciseLoad.js'

const cx = (...c) => c.filter(Boolean).join(' ')
const PER_PAGE = 5
// Worst first when sorting by status.
const STATUS_ORDER = { 'At Risk': 0, Drifting: 1, New: 2, Engaged: 3, Paused: 4, Inactive: 5 }

// What the views need beyond the shared client data: weigh-ins (60 days), food logged and
// daily check-ins (7 days) and personal bests (30 days). Loaded once when the page opens.
function useExtras(clientIds) {
  const key = clientIds.join(',')
  const [extras, setExtras] = useState({ key: '', weights: [], food: [], daily: [], pbs: [] })
  useEffect(() => {
    if (!key) return
    const ids = key.split(',')
    const today = toLocalDateStr()
    let live = true
    Promise.all([
      fetchAllPages((a, b) => supabase.from('body_weight_logs').select('client_id, weight_kg, logged_date, created_at').in('client_id', ids).gte('logged_date', addDays(today, -60)).order('logged_date').range(a, b)),
      fetchAllPages((a, b) => supabase.from('food_logs').select('client_id, logged_at, calories, protein_g, carbs_g, fats_g').in('client_id', ids).gte('logged_at', addDays(today, -6)).order('logged_at').range(a, b)),
      fetchAllPages((a, b) => supabase.from('daily_checkins').select('client_id, checkin_date').in('client_id', ids).gte('checkin_date', addDays(today, -6)).order('checkin_date').range(a, b)),
      supabase.from('personal_bests').select('id, client_id, exercise_id, pb_type, value, achieved_at, exercises(name, equipment)').in('client_id', ids).eq('pb_type', '1rm').gte('achieved_at', addDays(today, -30)),
    ]).then(([w, f, d, p]) => {
      if (!live) return
      setExtras({ key, weights: w.data ?? [], food: f.data ?? [], daily: d.data ?? [], pbs: liftBests(p.data) })
    })
    return () => { live = false }
  }, [key])
  return { ...extras, ready: extras.key === key }
}

// Sessions in each of the last 4 weeks (7-day blocks ending today), oldest first.
function sessionsByWeek(logs, today = toLocalDateStr()) {
  const days = (logs ?? []).filter((l) => l.logged_at).map((l) => toLocalDateStr(new Date(l.logged_at)))
  return [3, 2, 1, 0].map((w) => {
    const to = addDays(today, -7 * w)
    const from = addDays(to, -6)
    return days.filter((d) => d >= from && d <= to).length
  })
}

const muted = (text) => <span className="text-muted">{text}</span>

// Each view: its columns (label, width, cell, sort value) and a one-line version for phones.
function buildViews({ extras }) {
  const today = toLocalDateStr()
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, -i))
  const per = (rows, id) => rows.filter((r) => r.client_id === id)
  const food = (c) => {
    const logs = per(extras.food, c.id)
    const logged = days7.filter((d) => logsForDate(logs, d).length > 0)
    const totals = logged.map((d) => foodTotals(logsForDate(logs, d)))
    const avg = (k) => (totals.length ? Math.round(totals.reduce((s, t) => s + t[k], 0) / totals.length) : null)
    return { days: logged.length, kcal: avg('kcal'), protein: avg('protein'), targets: nutritionTargetsFor(c, null) }
  }
  const body = (c) => {
    const w = per(extras.weights, c.id)
    // The latest weigh-in counted the client's way (one a day, the newest entry wins).
    const s = weightSeries(w)
    return { change: weightChange(w, 30, today), last: s.length ? { weight_kg: s[s.length - 1].weight, logged_date: s[s.length - 1].date } : null }
  }
  const scores = (c) => {
    const recent = (c.ownCheckins ?? []).slice(0, 4)
    const avg = (k) => {
      const v = recent.map((x) => x[k]).filter((x) => x != null)
      return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null
    }
    return { training: avg('training_score'), energy: avg('energy_score') }
  }
  const best = (c) => latestPB(per(extras.pbs, c.id), 30, today)
  const program = (c) => (c.assignment ? { name: c.assignment.programs?.name || 'Program', line: programWeekLine({ assignment: c.assignment, days: c.assignment.days }) } : null)
  const checkinCell = (c) => (c.awaitingCheckin && !c.archived_at ? <span className="font-bold text-warn">To reply</span> : c.lastCheckIn ? relativeDay(c.lastCheckIn) : muted('Never'))

  return {
    helpers: { food, body, scores, best, program },
    summary: {
      label: 'Summary',
      cols: [
        { key: 'status', label: 'Status', w: '112px', cell: (c) => (c.archived_at ? <Chip>Archived</Chip> : <Chip tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Chip>), sort: (c) => STATUS_ORDER[c.status] ?? 9 },
        { key: 'active', label: 'Last active', w: '112px', cell: (c) => (c.lastActive ? relativeDay(c.lastActive) : muted('Not yet')), sort: (c) => c.lastActive || '' },
        { key: 'program', label: 'Program', w: 'minmax(0,1fr)', cell: (c) => { const p = program(c); return p ? <span className="block min-w-0"><span className="block truncate">{p.name}</span>{p.line && <span className="block text-[12px] text-muted">{p.line}</span>}</span> : muted('None') }, sort: (c) => program(c)?.name || '' },
        { key: 'checkin', label: 'Weekly check-in', w: '112px', cell: checkinCell, sort: (c) => (c.awaitingCheckin ? 'z' : c.lastCheckIn || '') },
        { key: 'invite', label: '', w: '150px', cell: (c) => <InviteButton client={c} compact /> },
      ],
      line: (c) => [c.lastActive ? `Active ${relativeDay(c.lastActive).toLowerCase()}` : 'Not active yet', program(c)?.line].filter(Boolean).join(' · '),
    },
    training: {
      label: 'Training',
      cols: [
        { key: 'weeks', label: 'Last 4 weeks', w: '150px', cell: (c) => <WeekBars weeks={sessionsByWeek(c.logs)} />, sort: (c) => c.sessions },
        { key: 'missed', label: 'Missed in a row', w: '120px', cell: (c) => (c.missed > 0 ? <span className={c.missed >= 2 ? 'font-bold text-warn' : ''}>{c.missed}</span> : muted('0')), sort: (c) => c.missed || 0 },
        { key: 'best', label: 'Latest best (30 days)', w: 'minmax(0,1fr)', cell: (c) => { const b = best(c); return b ? <span className="block min-w-0 truncate">{b.exercises?.name || 'Lift'}, {fmtEstMax(b.value)} kg <span className="text-muted">{relativeDay(b.achieved_at).toLowerCase()}</span></span> : muted('None yet') }, sort: (c) => best(c)?.achieved_at || '' },
        { key: 'program', label: 'Program', w: '150px', cell: (c) => program(c)?.line || muted('None'), sort: (c) => program(c)?.line || '' },
      ],
      line: (c) => `${c.sessions} ${c.sessions === 1 ? 'session' : 'sessions'} in 7 days${c.missed >= 2 ? `, missed ${c.missed} in a row` : ''}`,
    },
    nutrition: {
      label: 'Nutrition',
      cols: [
        { key: 'days', label: 'Days logged (7)', w: '130px', cell: (c) => { const f = food(c); return f.days ? `${f.days} of 7` : muted('None') }, sort: (c) => food(c).days },
        { key: 'kcal', label: 'Avg calories', w: 'minmax(0,1fr)', cell: (c) => { const f = food(c); return f.kcal == null ? muted('-') : <span className="tabular-nums">{f.kcal.toLocaleString('en-AU')}{f.targets.kcal > 0 && <span className="text-muted"> of {f.targets.kcal.toLocaleString('en-AU')}</span>}</span> }, sort: (c) => food(c).kcal ?? -1 },
        { key: 'protein', label: 'Avg protein', w: 'minmax(0,1fr)', cell: (c) => { const f = food(c); return f.protein == null ? muted('-') : <span className="tabular-nums">{f.protein} g{f.targets.protein > 0 && <span className="text-muted"> of {f.targets.protein} g</span>}</span> }, sort: (c) => food(c).protein ?? -1 },
      ],
      line: (c) => { const f = food(c); return f.days ? `Food logged ${f.days} of 7 days${f.kcal != null ? `, about ${f.kcal.toLocaleString('en-AU')} kcal a day` : ''}` : 'No food logged this week' },
    },
    body: {
      label: 'Body',
      cols: [
        { key: 'weight', label: 'Latest weigh-in', w: 'minmax(0,1fr)', cell: (c) => { const b = body(c); return b.last ? <span className="tabular-nums">{fmtKg(parseFloat(b.last.weight_kg))} kg <span className="text-muted">{relativeDay(b.last.logged_date).toLowerCase()}</span></span> : muted('None in 60 days') }, sort: (c) => body(c).last?.logged_date || '' },
        { key: 'change', label: '30 day change', w: '150px', cell: (c) => { const ch = body(c).change; return ch ? <span className="tabular-nums font-semibold">{ch.change > 0 ? `Up ${fmtKg(ch.change)} kg` : ch.change < 0 ? `Down ${fmtKg(-ch.change)} kg` : 'Steady'}</span> : muted('-') }, sort: (c) => body(c).change?.change ?? 999 },
      ],
      line: (c) => { const b = body(c); return b.change ? `${b.change.change > 0 ? 'Up' : b.change.change < 0 ? 'Down' : 'Steady'}${b.change.change ? ` ${fmtKg(Math.abs(b.change.change))} kg` : ''} in 30 days` : b.last ? `Weighed in ${relativeDay(b.last.logged_date).toLowerCase()}` : 'No recent weigh-ins' },
    },
    checkins: {
      label: 'Check-ins',
      cols: [
        { key: 'checkin', label: 'Weekly check-in', w: '120px', cell: checkinCell, sort: (c) => (c.awaitingCheckin ? 'z' : c.lastCheckIn || '') },
        { key: 'training', label: 'Training (avg)', w: '120px', cell: (c) => { const s = scores(c).training; return s == null ? muted('-') : `${s}/5` }, sort: (c) => scores(c).training ?? -1 },
        { key: 'energy', label: 'Energy (avg)', w: '120px', cell: (c) => { const s = scores(c).energy; return s == null ? muted('-') : `${s}/5` }, sort: (c) => scores(c).energy ?? -1 },
        { key: 'daily', label: 'Daily check-ins (7)', w: 'minmax(0,1fr)', cell: (c) => { const n = new Set(per(extras.daily, c.id).map((d) => d.checkin_date)).size; return n ? `${n} of 7` : muted('None') }, sort: (c) => new Set(per(extras.daily, c.id).map((d) => d.checkin_date)).size },
      ],
      line: (c) => (c.awaitingCheckin ? 'Check-in to reply' : c.lastCheckIn ? `Checked in ${relativeDay(c.lastCheckIn).toLowerCase()}` : 'No check-ins yet'),
    },
  }
}

export default function ClientsPage({ user }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { loading, clients, active, archived, setLatestMsg, setReachOuts, addClient, addImported } = useCoachClients(user)
  const [view, setView] = useState('summary')
  const [filter, setFilter] = useState(location.state?.filter || 'All')
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [sort, setSort] = useState({ key: 'name', dir: 1 }) // A to Z, so anyone is easy to find
  const [page, setPage] = useState(0)
  const [showAdd, setShowAdd] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [nudge, setNudge] = useState(null)

  const extras = useExtras(useMemo(() => clients.map((c) => c.id), [clients]))
  const { helpers, ...views } = buildViews({ extras })
  const v = views[view]
  const [look, setLook] = useState(null) // client shown in the quick look

  const q = search.trim().toLowerCase()
  const base = (showArchived ? archived : active)
    .filter((c) => showArchived || filter === 'All' || c.status === filter)
    .filter((c) => !q || c.full_name?.toLowerCase().includes(q) || c.goal?.toLowerCase().includes(q))
  const col = v.cols.find((x) => x.key === sort.key && x.sort)
  const byName = (a, b) => (a.full_name || '').localeCompare(b.full_name || '')
  // Default order: at risk, then drifting, new, engaged; within each, most recently active first.
  const byNeed = (a, b) => ((STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)) || (b.lastActive || '').localeCompare(a.lastActive || '') || byName(a, b)
  const list = [...base].sort((a, b) => {
    if (sort.key === 'need') return byNeed(a, b)
    if (!col) return byName(a, b) * sort.dir
    const x = col.sort(a)
    const y = col.sort(b)
    return (x < y ? -1 : x > y ? 1 : byName(a, b)) * sort.dir
  })
  const onApp = list.filter((c) => c.user_id)
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE))
  const pageSafe = Math.min(page, pages - 1)
  const shown = list.slice(pageSafe * PER_PAGE, (pageSafe + 1) * PER_PAGE)
  const grid = `minmax(220px,1.3fr) ${v.cols.map((c) => c.w).join(' ')} 20px`

  function sortBy(key) {
    setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }))
    setPage(0)
  }

  // While it loads: the page's shape straight away (title and rows), not a blank spinner.
  if (loading) {
    return (
      <div aria-busy="true" aria-label="Loading clients">
        <h1 className="font-display text-[clamp(34px,8vw,44px)] leading-none text-ink">Clients</h1>
        <div className="mt-6 flex gap-1.5">{[88, 80, 90, 64, 88].map((w, i) => <span key={i} className="h-10 rounded-full bg-surface animate-pulse" style={{ width: w }} />)}</div>
        <div className="mt-3 h-11 rounded-full bg-surface animate-pulse" />
        <Card padded={false} className="mt-3 divide-y divide-line overflow-hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <span className="w-10 h-10 rounded-full bg-surface-2 animate-pulse shrink-0" />
              <span className="flex-1 space-y-2">
                <span className="block h-3.5 w-40 max-w-[60%] rounded-full bg-surface-2 animate-pulse" />
                <span className="block h-3 w-24 rounded-full bg-surface-2 animate-pulse" />
              </span>
            </div>
          ))}
        </Card>
      </div>
    )
  }

  const SortIcon = sort.dir === 1 ? ArrowUp : ArrowDown
  const head = (key, label, sortable) => (
    sortable
      ? <button onClick={() => sortBy(key)} className={cx('inline-flex items-center gap-1 text-left hover:text-ink', sort.key === key && 'text-ink')}>{label}{sort.key === key && <SortIcon size={12} />}</button>
      : <span>{label}</span>
  )

  return (
    <div className="pb-8">
      <AddClientSheet open={showAdd} onClose={() => setShowAdd(false)} onSave={async (f) => { const { error, client } = await addClient(f); if (error) return error; setShowAdd(false); navigate(`/clients/${client.id}`); return null }} />
      <ImportClientsSheet open={importOpen} onClose={() => setImportOpen(false)} coachId={user.id} existing={clients} onImported={addImported} />
      <NudgeSheet
        open={!!nudge} clients={nudge ?? []} coachId={user.id}
        onClose={() => setNudge(null)}
        onSent={(msgs) => setLatestMsg((prev) => ({ ...prev, ...Object.fromEntries(msgs.map((m) => [m.client_id, m])) }))}
        onLogged={(rows) => { if (rows.length) setReachOuts((prev) => [...rows, ...prev]) }}
      />

      {look && <QuickLook client={look} helpers={helpers} weeks={sessionsByWeek(look.logs)} onClose={() => setLook(null)} onOpen={() => navigate(`/clients/${look.id}`)} onMessage={() => navigate(`/messages/${look.id}`)} />}

      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(34px,8vw,44px)] leading-none text-ink">Clients</h1>
          <p className="text-[14px] font-semibold text-muted mt-1.5">{active.length} current{archived.length ? `, ${archived.length} archived` : ''}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" onClick={() => setImportOpen(true)} className="max-sm:h-10 max-sm:w-10 max-sm:px-0" aria-label="Import clients">
            <Upload size={18} /> <span className="max-sm:hidden">Import</span>
          </Button>
          <Button onClick={() => setShowAdd(true)} className="max-sm:h-10 max-sm:px-4">
            <Plus size={18} /> <span className="max-sm:hidden">Add client</span><span className="sm:hidden">Add</span>
          </Button>
        </div>
      </div>

      {clients.length === 0 ? (
        <Card className="mt-6">
          <EmptyState icon={Users} title="No clients yet" body="Add your first client and send them their invite link." action={<Button onClick={() => setShowAdd(true)}><Plus size={18} /> Add client</Button>} />
        </Card>
      ) : (<>
        {/* Where everyone sits. Tap a part to filter the list to it, again to clear. */}
        {!showArchived && (
          <Card className="mt-6">
            <HealthBar
              clients={active.filter((c) => !c.paused)}
              active={filter === 'All' ? null : filter}
              onPick={(v) => { setFilter((f) => (f === v ? 'All' : v)); setPage(0) }}
              legendClass="flex flex-wrap gap-x-5 gap-y-2 mt-3"
            />
          </Card>
        )}

        {/* Views: which columns the list shows */}
        <div className="mt-6 flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1" role="tablist" aria-label="Client list view">
          {Object.entries(views).map(([k, x]) => (
            <button
              key={k} role="tab" aria-selected={view === k}
              onClick={() => { setView(k); if (!x.cols.some((c) => c.key === sort.key)) setSort({ key: 'name', dir: 1 }) }}
              className={cx('h-10 px-4 rounded-full text-[14px] font-bold whitespace-nowrap transition-colors', view === k ? 'bg-accent text-on-accent' : 'bg-surface text-muted hover:text-ink')}
            >{x.label}</button>
          ))}
        </div>

        <div className="flex flex-col xl:flex-row gap-2.5 xl:items-center mt-3 mb-3">
          <label className="relative flex-1 min-w-0">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
            <input
              type="search" placeholder="Search by name or goal" value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0) }}
              className="w-full h-11 pl-11 pr-4 rounded-full border border-line-strong bg-surface text-ink placeholder:text-faint outline-none focus:border-accent transition-colors"
            />
          </label>
          {!showArchived && (
            <div className="overflow-x-auto -mx-1 px-1 shrink-0"><Segmented
              className="min-w-max"
              value={filter}
              onChange={(val) => { setFilter(val); setPage(0) }}
              options={[
                { value: 'All', label: `All ${active.length}` },
                { value: 'At Risk', label: `At risk ${active.filter((c) => c.status === 'At Risk').length}` },
                { value: 'Drifting', label: `Drifting ${active.filter((c) => c.status === 'Drifting').length}` },
                { value: 'New', label: `New ${active.filter((c) => c.status === 'New').length}` },
                { value: 'Engaged', label: `Engaged ${active.filter((c) => c.status === 'Engaged').length}` },
                ...(active.some((c) => c.paused) ? [{ value: 'Paused', label: `Paused ${active.filter((c) => c.paused).length}` }] : []),
                ...(active.some((c) => c.status === 'Inactive') ? [{ value: 'Inactive', label: `Inactive ${active.filter((c) => c.status === 'Inactive').length}` }] : []),
              ]}
            /></div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-1 mb-2">
          <p className="text-[13px] font-semibold text-muted">{showArchived ? 'Archived clients' : filter === 'All' && !q ? `All ${list.length}` : `${list.length} ${list.length === 1 ? 'client' : 'clients'}`}</p>
          {/* App messages only reach clients on the app, so the button counts only them. */}
          {!showArchived && onApp.length > 1 && (
            <button onClick={() => setNudge(onApp)} className="inline-flex items-center gap-1.5 text-[13px] font-bold text-ink hover:underline underline-offset-2">
              <Send size={14} /> Message {onApp.length === list.length && filter === 'All' && !q ? `all ${onApp.length}` : `the ${onApp.length} on the app`}
            </button>
          )}
        </div>

        <Card padded={false} className="overflow-hidden">
          {list.length === 0 ? (
            <EmptyState icon={Search} title="No clients match" body={showArchived ? 'Try another name.' : 'Try another name, or switch the filter back to All.'} />
          ) : (<>
            <div className="hidden md:grid gap-4 px-4 h-10 items-center border-b border-line text-xs font-semibold text-muted" style={{ gridTemplateColumns: grid }}>
              {head('name', 'Client', true)}
              {v.cols.map((c) => <span key={c.key} className="min-w-0 truncate">{head(c.key, c.label, !!c.sort)}</span>)}
              <span />
            </div>
            <ul className="divide-y divide-line">
              {shown.map((c) => (
                <li key={c.id}>
                  <div
                    role="link" tabIndex={0}
                    onClick={() => setLook(c)}
                    onKeyDown={(e) => { if (e.key === 'Enter') setLook(c) }}
                    className="flex md:grid gap-3 md:gap-4 items-center px-4 py-3 min-h-[64px] cursor-pointer hover:bg-surface-2 transition-colors"
                    style={{ gridTemplateColumns: grid }}
                  >
                    <span className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar name={c.full_name} src={c.profile_photo_url} size={40} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="font-bold text-ink truncate">{c.full_name}</span>
                          {c.unreadMessages > 0 && (
                            <span className="inline-flex items-center gap-0.5 h-5 px-1.5 rounded-full bg-accent-soft text-accent text-[11px] font-bold shrink-0 tabular-nums" aria-label={`${c.unreadMessages} unread`}>
                              <MessageCircle size={12} strokeWidth={2.5} />{c.unreadMessages}
                            </span>
                          )}
                          {c.archived_at ? <Chip className="md:hidden">Archived</Chip> : c.status !== 'Engaged' && <Chip tone={STATUS[c.status].tone} className="md:hidden">{STATUS[c.status].label}</Chip>}
                        </span>
                        {c.goal && <span className="block text-[13px] text-muted truncate">{c.goal}</span>}
                        <span className="md:hidden block text-[13px] text-muted">
                          {c.archived_at ? `Archived ${relativeDay(c.archived_at).toLowerCase()}` : c.paused ? (c.pause_until ? `On a break until ${formatDate(c.pause_until, { day: 'numeric', month: 'short' })}` : 'On a break') : v.line(c)}
                        </span>
                      </span>
                    </span>
                    {v.cols.map((col) => <span key={col.key} className="hidden md:block min-w-0 text-sm text-ink">{col.cell(c)}</span>)}
                    <ChevronRight size={20} className="text-faint shrink-0" />
                  </div>
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <div className="flex items-center justify-between gap-3 px-4 py-2 border-t border-line">
                <span className="text-[13px] text-muted tabular-nums">{pageSafe * PER_PAGE + 1} to {Math.min(list.length, (pageSafe + 1) * PER_PAGE)} of {list.length}</span>
                <Pager page={pageSafe} pages={pages} onPage={setPage} />
              </div>
            )}
          </>)}
        </Card>
        {!extras.ready && view !== 'summary' && <p className="text-[13px] text-muted mt-2 px-1">Loading the latest numbers...</p>}
        {(archived.length > 0 || showArchived) && (
          <button onClick={() => { setShowArchived((x) => !x); setPage(0) }} className="mt-3 px-1 text-[13px] font-semibold text-ink underline underline-offset-2">
            {showArchived ? 'Back to current clients' : `Archived clients (${archived.length})`}
          </button>
        )}
      </>)}
    </div>
  )
}

// Insights: how clients are tracking this week compared with last, who moved between the
// groups and why, and who is still on track but showing early signs of slipping. Every
// status comes from the shared rule (coach/lib.js) through useCoachClients, so this page,
// the Overview and the Clients list always agree. Numbers: coach/insights.js (tested).
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Hero, PageTitle, SectionLabel, Avatar, Chip, EmptyState } from '../ui'
import { useCoachClients } from './useCoachClients'
import { toLocalDateStr, addDays } from './lib'
import { GROUPS, weekOnWeek, earlySigns } from './insights'
import { fetchAllPages } from '../lib/exerciseLibrary'
import TeamCard from './TeamCard'
import PaymentsCard from './PaymentsCard'

import QuickLook from './QuickLook'
import { useExtras, makeHelpers } from './clientExtras'

const LABEL = { Engaged: 'Engaged', Drifting: 'Drifting', 'At Risk': 'At risk', New: 'New', Inactive: 'Inactive' }
const DOT = { Engaged: 'bg-good', Drifting: 'bg-warn', 'At Risk': 'bg-bad', New: 'bg-faint', Inactive: 'bg-line-strong' }
// Green only for clear good news: more Engaged, fewer At risk. Fewer Drifting or Inactive
// can mean people slid further (Drifting to At risk), so those stay neutral.
const TONE = { Engaged: 'up', Drifting: 'none', 'At Risk': 'down', New: 'none', Inactive: 'none' }
const PREVIEW = 9

// Food logged and daily check-ins for the last 14 days, for the early signs.
function useRecentLogging(ids) {
  const key = ids.join(',')
  const [data, setData] = useState({ key: '', food: {}, daily: {} })
  useEffect(() => {
    if (!key) return
    const list = key.split(',')
    const from = addDays(toLocalDateStr(), -14)
    let live = true
    Promise.all([
      fetchAllPages((a, b) => supabase.from('food_logs').select('client_id, logged_at').in('client_id', list).gte('logged_at', from).order('logged_at').range(a, b)),
      fetchAllPages((a, b) => supabase.from('daily_checkins').select('client_id, checkin_date, energy, sleep').in('client_id', list).gte('checkin_date', from).order('checkin_date').range(a, b)),
    ]).then(([f, d]) => {
      if (!live) return
      const food = {}
      for (const r of f.data ?? []) (food[r.client_id] ||= new Set()).add(toLocalDateStr(new Date(r.logged_at)))
      const daily = {}
      for (const r of d.data ?? []) (daily[r.client_id] ||= []).push(r)
      setData({ key, food, daily })
    }).catch((e) => console.error('Insights logging load error:', e))
    return () => { live = false }
  }, [key])
  return data.key === key ? data : null
}

// tone: 'up' when a rise is good news, 'down' when a fall is, 'none' when neither is.
function changeText(now, before) {
  const d = now - before
  return d === 0 ? 'same' : `${d > 0 ? '+' : ''}${d}`
}
function isBetter(now, before, tone) {
  const d = now - before
  return (tone === 'up' && d > 0) || (tone === 'down' && d < 0)
}

// One person: avatar, name and a short line. Opens the summary pop-up.
function Person({ c, line, onOpen, children }) {
  return (
    <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 px-3.5 py-3 rounded-[16px] text-left hover:bg-surface-2 transition-colors min-w-0">
      <Avatar name={c.full_name} src={c.profile_photo_url} size={38} />
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-semibold text-ink truncate">{c.full_name}</span>
        {line && <span className="block text-[13px] text-muted truncate">{line}</span>}
        {children}
      </span>
    </button>
  )
}

// A titled group of people in a grid; long groups show the first few with "Show all".
function PeopleGroup({ title, dots, count, people, open, lineFor, chipsFor }) {
  const [all, setAll] = useState(false)
  const shown = all ? people : people.slice(0, PREVIEW)
  return (
    <div>
      {title && (
        <div className="flex items-center gap-2 px-1 mb-1.5">
          {dots}
          <p className="text-[14px] font-semibold text-ink">{title}</p>
          <span className="text-[13px] text-muted tabular-nums">{count}</span>
        </div>
      )}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-x-2">
        {shown.map((p, i) => (
          <Person key={p.c.id} c={p.c} line={lineFor?.(p)} onOpen={() => open(people, i)}>
            {chipsFor && <span className="flex flex-wrap gap-1 mt-1">{chipsFor(p).map((x) => <Chip key={x} className="!text-[11px] !py-0.5">{x}</Chip>)}</span>}
          </Person>
        ))}
      </div>
      {people.length > PREVIEW && (
        <button type="button" onClick={() => setAll(!all)} className="mt-1 ml-3.5 text-[14px] font-semibold text-ink underline underline-offset-2">
          {all ? 'Show fewer' : `Show all ${people.length}`}
        </button>
      )}
    </div>
  )
}

export default function InsightsPage({ user }) {
  const { loading, active } = useCoachClients(user)
  const ids = useMemo(() => active.filter((c) => c.user_id && !c.paused).map((c) => c.id).sort(), [active])
  const logging = useRecentLogging(ids)
  const week = useMemo(() => weekOnWeek(active), [active])
  const signs = useMemo(() => (logging ? earlySigns(active, logging) : null), [active, logging])
  const signMap = useMemo(() => new Map((signs ?? []).map((s) => [s.c.id, s.signs])), [signs])
  const [sheet, setSheet] = useState(null) // { ids: [client id], index }
  // The pop-up's food, body and best numbers: the same loader as the Clients list.
  const helpers = makeHelpers(useExtras(useMemo(() => active.map((c) => c.id), [active])))
  const sheetList = sheet ? sheet.ids.map((id) => active.find((c) => c.id === id)).filter(Boolean) : []
  const counted = GROUPS.reduce((s, g) => s + week.now[g], 0)
  const open = (people, index) => setSheet({ ids: people.map((p) => p.c.id), index })

  // Moved: better first, then worse, each grouped by where they went.
  const groups = useMemo(() => {
    const by = new Map()
    for (const m of week.moved) {
      const key = `${m.from}>${m.to}`
      if (!by.has(key)) by.set(key, { from: m.from, to: m.to, better: m.better, people: [] })
      by.get(key).people.push(m)
    }
    return [...by.values()].sort((a, b) => (b.better - a.better) || (b.people.length - a.people.length))
  }, [week.moved])

  if (!loading && active.length === 0) {
    return (
      <div className="pb-8 space-y-5">
        <PageTitle title="Insights" />
        <EmptyState title="Nothing to show yet" body="Once you have clients, this shows who is on track, who moved this week and who might need a nudge." />
      </div>
    )
  }

  const engagedDiff = week.now.Engaged - week.before.Engaged
  return (
    <div className="pb-8 space-y-6">
      <PageTitle title="Insights" eyebrow="How your clients are tracking" />

      <Hero>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-center">
          <div>
            <p className="flex items-center gap-1.5 text-[14px] text-hero-muted"><span className={`w-2 h-2 rounded-full ${DOT.Engaged}`} />Engaged this week</p>
            <p className="font-display text-[52px] leading-none tabular-nums mt-1">{week.now.Engaged}<span className="text-[20px] text-hero-muted"> of {counted}</span></p>
            <p className="text-[13px] text-hero-muted mt-2">{engagedDiff === 0 ? 'Same as last week.' : `${engagedDiff > 0 ? 'Up' : 'Down'} ${Math.abs(engagedDiff)} on last week.`} Clients on a break aren't counted.</p>
          </div>
          <div>
            {counted > 0 && (
              <div className="flex h-3 rounded-full overflow-hidden gap-0.5" role="img" aria-label={GROUPS.map((g) => `${LABEL[g]} ${week.now[g]}`).join(', ')}>
                {GROUPS.filter((g) => week.now[g] > 0).map((g) => <span key={g} className={DOT[g]} style={{ width: `${(week.now[g] / counted) * 100}%` }} />)}
              </div>
            )}
            {/* Engaged is the big number on the left, so the legend lists the other four. */}
            <div className="grid grid-cols-4 gap-2 mt-4">
              {GROUPS.filter((g) => g !== 'Engaged').map((g) => (
                <div key={g} className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[12px] text-hero-muted truncate"><span className={`w-2 h-2 rounded-full shrink-0 ${DOT[g]}`} />{LABEL[g]}</p>
                  <p className="font-display text-[26px] leading-none tabular-nums mt-1">{week.now[g]}</p>
                  <p className={`text-[12px] mt-1 tabular-nums ${isBetter(week.now[g], week.before[g], TONE[g]) ? 'text-good font-semibold' : 'text-hero-muted'}`}>{changeText(week.now[g], week.before[g])}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Hero>

      <section>
        <SectionLabel>Worth a nudge</SectionLabel>
        <Card padded={false} className="p-2">
          <p className="px-3.5 pt-2 pb-1 text-[13px] text-muted">Still on track, with an early sign they might slip.</p>
          {!signs ? <p className="px-3.5 py-3 text-[15px] text-muted">Looking at the last two weeks...</p>
            : signs.length === 0 ? <p className="px-3.5 py-3 text-[15px] text-muted">No early signs this week.</p>
              : <PeopleGroup people={signs} open={open} chipsFor={(p) => p.signs} />}
        </Card>
      </section>

      <section>
        <SectionLabel>Moved this week</SectionLabel>
        <Card padded={false} className="p-2 space-y-4">
          {groups.length === 0 ? <p className="px-3.5 py-3 text-[15px] text-muted">No one changed group since last week.</p> : groups.map((g) => (
            <PeopleGroup
              key={`${g.from}>${g.to}`}
              title={`${LABEL[g.from]} to ${LABEL[g.to]}`}
              dots={<span className="flex items-center gap-1 pl-2.5"><span className={`w-2 h-2 rounded-full ${DOT[g.from]}`} /><ArrowRight size={12} className="text-muted" /><span className={`w-2 h-2 rounded-full ${DOT[g.to]}`} /></span>}
              count={g.people.length}
              people={g.people}
              open={open}
              lineFor={(m) => m.reason}
            />
          ))}
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <PaymentsCard user={user} clients={active} />
        <TeamCard user={user} />
      </div>

      {sheet && sheetList[sheet.index] && (
        <QuickLook
          list={sheetList}
          index={sheet.index}
          onIndex={(i) => setSheet((s) => ({ ...s, index: i }))}
          helpers={helpers}
          onClose={() => setSheet(null)}
          signsFor={(c) => signMap.get(c.id) ?? []}
        />
      )}
    </div>
  )
}

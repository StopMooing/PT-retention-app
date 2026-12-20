// Insights: how clients are tracking this week compared with last, who moved between the
// groups and why, and who is still on track but showing early signs of slipping. Every
// status comes from the shared rule (coach/lib.js) through useCoachClients, so this page,
// the Overview and the Clients list always agree. Numbers: coach/insights.js (tested).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, ChevronRight, TrendingUp, TrendingDown } from 'lucide-react'
import { supabase } from '../supabase'
import { Card, Hero, PageTitle, SectionLabel, Avatar, Chip, EmptyState } from '../ui'
import { useCoachClients } from './useCoachClients'
import { toLocalDateStr, addDays } from './lib'
import { GROUPS, weekOnWeek, earlySigns } from './insights'
import { fetchAllPages } from '../lib/exerciseLibrary'
import TeamCard from './TeamCard'
import PaymentsCard from './PaymentsCard'

const LABEL = { Engaged: 'Engaged', Drifting: 'Drifting', 'At Risk': 'At risk', New: 'New', Inactive: 'Inactive' }
// Engaged is the hero; the tiles are the other four, so each number shows once.
const TILES = GROUPS.filter((g) => g !== 'Engaged')
const TONE = { Drifting: 'down', 'At Risk': 'down', New: 'none', Inactive: 'down' }
const DOT = { Engaged: 'bg-good', Drifting: 'bg-warn', 'At Risk': 'bg-bad', New: 'bg-faint', Inactive: 'bg-line-strong' }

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
function Change({ now, before, tone }) {
  const d = now - before
  if (!d) return <span className="text-[12px] text-muted">Same as last week</span>
  const up = d > 0
  const better = (tone === 'up' && up) || (tone === 'down' && !up)
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <span className={`text-[12px] font-semibold inline-flex items-center gap-1 ${better ? 'text-good' : 'text-muted'}`}>
      <Icon size={13} /> {up ? '+' : ''}{d} on last week
    </span>
  )
}

function PersonRow({ c, onOpen, children }) {
  return (
    <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 px-4 py-3 min-h-[64px] text-left hover:bg-surface-2 transition-colors">
      <Avatar name={c.full_name} src={c.profile_photo_url} size={40} />
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-ink truncate">{c.full_name}</span>
        {children}
      </span>
      <ChevronRight size={18} className="text-faint shrink-0" />
    </button>
  )
}

export default function InsightsPage({ user }) {
  const navigate = useNavigate()
  const { loading, active } = useCoachClients(user)
  const ids = useMemo(() => active.filter((c) => c.user_id && !c.paused).map((c) => c.id).sort(), [active])
  const logging = useRecentLogging(ids)
  const week = useMemo(() => weekOnWeek(active), [active])
  const signs = useMemo(() => (logging ? earlySigns(active, logging) : null), [active, logging])
  const counted = GROUPS.reduce((s, g) => s + week.now[g], 0)
  const open = (c) => navigate(`/clients/${c.id}`)

  if (!loading && active.length === 0) {
    return (
      <div className="pb-8 space-y-5">
        <PageTitle title="Insights" />
        <EmptyState title="Nothing to show yet" body="Once you have clients, this shows who is on track, who moved this week and who might need a nudge." />
      </div>
    )
  }

  return (
    <div className="pb-8 space-y-5">
      <PageTitle title="Insights" eyebrow="How your clients are tracking" />

      {/* Phones: one column with the team card last. Desktop: two columns. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-5 lg:min-w-0">
          <Hero>
            <p className="text-[14px] text-hero-muted">Engaged this week</p>
            <p className="font-display text-[48px] leading-none tabular-nums mt-1">
              {week.now.Engaged}<span className="text-[20px] text-hero-muted"> of {counted}</span>
            </p>
            <p className="text-[13px] text-hero-muted mt-2">
              {week.now.Engaged - week.before.Engaged === 0 ? 'Same as last week.' : `${week.now.Engaged > week.before.Engaged ? 'Up' : 'Down'} ${Math.abs(week.now.Engaged - week.before.Engaged)} on last week.`}
              {' '}Clients on a break aren't counted.
            </p>
          </Hero>

          <div className="grid grid-cols-2 gap-3">
            {TILES.map((g) => (
              <Card key={g} className="!p-4">
                <p className="text-[13px] font-semibold text-muted inline-flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-full ${DOT[g]}`} /> {LABEL[g]}</p>
                <p className="font-display text-[32px] leading-none text-ink tabular-nums mt-2">{week.now[g]}</p>
                <p className="mt-1"><Change now={week.now[g]} before={week.before[g]} tone={TONE[g]} /></p>
              </Card>
            ))}
          </div>
          <div className="order-last lg:order-none space-y-5"><PaymentsCard user={user} clients={active} /><TeamCard user={user} /></div>
        </div>

        <div className="space-y-5 min-w-0">
          <section>
            <SectionLabel>Moved this week</SectionLabel>
            <Card padded={false} className="overflow-hidden">
              {week.moved.length === 0 ? (
                <p className="px-4 py-4 text-[15px] text-muted">No one changed group since last week.</p>
              ) : (
                <div className="divide-y divide-line">
                  {week.moved.map((m) => (
                    <PersonRow key={m.c.id} c={m.c} onOpen={() => open(m.c)}>
                      <span className="flex items-center gap-1.5 text-[13px] text-muted mt-0.5">
                        <span className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${DOT[m.from]}`} />{LABEL[m.from]}</span>
                        <ArrowRight size={13} />
                        <span className={`inline-flex items-center gap-1 ${m.better ? 'text-good font-semibold' : 'text-ink font-semibold'}`}><span className={`w-2 h-2 rounded-full ${DOT[m.to]}`} />{LABEL[m.to]}</span>
                      </span>
                      <span className="block text-[13px] text-muted">{m.reason}</span>
                    </PersonRow>
                  ))}
                </div>
              )}
            </Card>
          </section>

          <section>
            <SectionLabel>Worth a nudge</SectionLabel>
            <Card padded={false} className="overflow-hidden">
              <p className="px-4 pt-3.5 text-[13px] text-muted">Still on track, with an early sign they might slip.</p>
              {!signs ? (
                <p className="px-4 py-4 text-[15px] text-muted">Looking at the last two weeks...</p>
              ) : signs.length === 0 ? (
                <p className="px-4 py-4 text-[15px] text-muted">No early signs this week.</p>
              ) : (
                <div className="divide-y divide-line mt-1">
                  {signs.map(({ c, signs: s }) => (
                    <PersonRow key={c.id} c={c} onOpen={() => open(c)}>
                      <span className="flex flex-wrap gap-1.5 mt-1">
                        {s.map((x) => <Chip key={x} className="!text-[12px]">{x}</Chip>)}
                      </span>
                    </PersonRow>
                  ))}
                </div>
              )}
            </Card>
          </section>
        </div>
      </div>
    </div>
  )
}

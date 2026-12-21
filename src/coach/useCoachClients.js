// Every client of this coach with what the Overview and the Clients list both need: status,
// last activity, sessions, check-ins, messages, reach-outs, programs and recent bests. One
// load, the same rules (coach/lib.js), so both pages always agree.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { fetchUnreadCounts, fetchLatestPerThread } from '../lib/messages'
import { clientStatus, sessionsLast7, toLocalDateStr, addDays, awaitingReply, lastActivity, missedInARow, isPaused, pauseEnded, checkinDaysLate, programEnding, dayOf, breakEnd, fetchLastAppDays } from './lib'
import { fetchReachOuts, latestByClient } from './reachOuts'
import { latestPB } from '../client/metrics'
import { useMessageEvent, READ, INCOMING, REPLIED } from './messages/events'
import { fetchTasks, fetchTaskEntries, withStatus } from '../lib/clientTasksData'
import { liftBests } from '../lib/exerciseLoad.js'

export function useCoachClients(user) {
  const [clients, setClients] = useState([])
  const [checkins, setCheckins] = useState([])
  const [workoutLogs, setWorkoutLogs] = useState([])
  const [scheduled, setScheduled] = useState([])
  const [unread, setUnread] = useState({})
  const [latestMsg, setLatestMsg] = useState({})
  const [reachOuts, setReachOuts] = useState([])
  const [assignments, setAssignments] = useState([]) // active programs, with their days
  const [appDays, setAppDays] = useState({}) // latest daily check-in, weigh-in or food log
  const [personalBests, setPersonalBests] = useState([]) // est. 1RM bests from the last 7 days
  const [queued, setQueued] = useState([]) // programs lined up to start next
  const [tasks, setTasks] = useState([]) // check-in tasks with their status
  const [loading, setLoading] = useState(true)

  async function fetchData() {
    const { data: clientData, error } = await supabase
      .from('clients')
      .select('*')
      .eq('pt_id', user.id)
      .order('created_at', { ascending: false })

    if (error || !clientData) { setLoading(false); return }
    setClients(clientData)
    if (clientData.length === 0) { setLoading(false); return }

    const clientIds = clientData.map((c) => c.id)
    // 30 days of sessions is enough for the status rule (14 days), the 7-day count and the
    // Clients list's last 4 weeks.
    const since = new Date()
    since.setDate(since.getDate() - 30)
    const today = toLocalDateStr()

    // Each client's most recent session, asked for alongside everything else (not after):
    // a client with no session in the 30-day window still has a last session further
    // back, and the status rule needs it (the profile sees it too, so both screens agree).
    // One call for everyone (last_completed_logs); one per client only if that fails.
    const lastLogs = supabase.rpc('last_completed_logs', { p_client_ids: clientIds }).then(({ data, error }) => {
      if (!error) return data ?? []
      console.error('Last sessions load error:', error)
      return Promise.all(clientIds.map((id) => supabase
        .from('workout_logs')
        .select('client_id, logged_at, completed, scheduled_workout_id')
        .eq('client_id', id)
        .eq('completed', true)
        .order('logged_at', { ascending: false })
        .limit(1)
        .then(({ data: rows }) => rows?.[0] ?? null)))
    })
    // Active and queued programs and their days, for "finishes this week" (weeks come from
    // the days) and what's lined up next.
    const programs = supabase
      .from('program_assignments')
      .select('id, client_id, start_date, end_date, is_active, queued, programs(id, name, description)')
      .in('client_id', clientIds)
      .or('is_active.eq.true,queued.eq.true')
      .then(async ({ data }) => {
        const rows = data ?? []
        const ids = [...new Set(rows.map((a) => a.programs?.id).filter(Boolean))]
        if (!ids.length) return rows
        // Which clients have anything on their calendar from today (a running program with
        // nothing planned shows in Needs you).
        const [{ data: days }, { data: upcoming }] = await Promise.all([
          supabase.from('program_workouts').select('program_id, week_number').in('program_id', ids),
          supabase.from('scheduled_workouts').select('client_id').in('client_id', [...new Set(rows.map((a) => a.client_id))]).gte('scheduled_date', today),
        ])
        const planned = new Set((upcoming ?? []).map((r) => r.client_id))
        return rows.map((a) => ({ ...a, hasUpcoming: planned.has(a.client_id), days: (days ?? []).filter((d) => d.program_id === a.programs?.id) }))
      })
    const taskLoad = fetchTasks(clientIds).then(async (rows) => withStatus(rows, await fetchTaskEntries(rows)))
    const [{ data: checkinRows }, { data: logRows }, { data: swRows }, unreadCounts, latest, lastLog, reachRows, assignRows, { data: pbRows }, taskRows, appDayRows] = await Promise.all([
      supabase
        .from('checkins')
        .select('id, client_id, submitted_at, training_score, energy_score, blocker, notes, coach_reply')
        .in('client_id', clientIds)
        .order('submitted_at', { ascending: false }),
      supabase
        .from('workout_logs')
        .select('client_id, logged_at, completed, scheduled_workout_id')
        .in('client_id', clientIds)
        .eq('completed', true)
        .gte('logged_at', since.toISOString()),
      supabase
        .from('scheduled_workouts')
        .select('id, client_id, scheduled_date, created_at')
        .in('client_id', clientIds)
        .gte('scheduled_date', addDays(today, -14))
        .lt('scheduled_date', today),
      fetchUnreadCounts({ readerId: user.id }),
      fetchLatestPerThread(clientIds),
      lastLogs,
      fetchReachOuts(clientIds),
      programs,
      supabase
        .from('personal_bests')
        .select('id, client_id, exercise_id, pb_type, value, achieved_at, scheduled_workout_id, exercises(name, equipment)')
        .in('client_id', clientIds)
        .eq('pb_type', '1rm')
        .gte('achieved_at', addDays(today, -7)),
      taskLoad,
      fetchLastAppDays(clientIds),
    ])
    setTasks(taskRows)
    setAppDays(appDayRows)
    setPersonalBests(liftBests(pbRows))
    setReachOuts(reachRows)
    setAssignments(assignRows.filter((a) => a.is_active))
    setQueued(assignRows.filter((a) => a.queued))
    const older = lastLog.filter((l) => l && !(logRows ?? []).some((r) => r.client_id === l.client_id))
    setCheckins(checkinRows ?? [])
    setWorkoutLogs([...(logRows ?? []), ...older])
    setScheduled(swRows ?? [])
    setUnread(unreadCounts)
    setLatestMsg(latest)
    setLoading(false)
  }

  // Keep message rows current while the page is open.
  const refreshMessages = useCallback(async () => {
    const ids = clients.map((c) => c.id)
    const [u, l] = await Promise.all([fetchUnreadCounts({ readerId: user.id }), fetchLatestPerThread(ids)])
    setUnread(u)
    setLatestMsg(l)
  }, [clients, user.id])
  useMessageEvent(INCOMING, refreshMessages)
  useMessageEvent(READ, refreshMessages)
  // A check-in reply sent anywhere (Overview's Reply, Messages, the profile) clears its row.
  useMessageEvent(REPLIED, useCallback((ci) => {
    setCheckins((prev) => prev.map((c) => (c.id === ci.id ? { ...c, coach_reply: ci.coach_reply } : c)))
  }, []))

  useEffect(() => {
    fetchData()
    const channel = supabase
      .channel(`checkins-watch-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'checkins' }, () => fetchData())
      .subscribe()
    return () => supabase.removeChannel(channel)
    // fetchData only depends on user.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id])

  // Clients from a spreadsheet: added together, newest first in the list.
  const addImported = (rows) => setClients((prev) => [...rows, ...prev])

  async function addClient(fields) {
    const { data, error } = await supabase
      .from('clients')
      .insert({ ...fields, pt_id: user.id, status: 'Engaged' })
      .select()
      .single()
    if (error) return { error: error.message, client: null }
    setClients((prev) => [data, ...prev])
    return { error: null, client: data }
  }

  // Welcomed back (or ended early): the pause comes off.
  async function endPause(clientId) {
    // pause_until stays: the day the break ended counts as activity (breakEnd in lib.js).
    const { data, error } = await supabase.from('clients').update({ paused_at: null }).eq('id', clientId).select().single()
    if (error) { console.error('End pause error:', error); return }
    setClients((prev) => prev.map((c) => (c.id === clientId ? data : c)))
  }

  const latestReach = latestByClient(reachOuts)
  const enriched = clients.map((c) => {
    const own = checkins.filter((ci) => ci.client_id === c.id)
    const lastCheckIn = own[0]?.submitted_at ?? null
    const logs = workoutLogs.filter((w) => w.client_id === c.id)
    const sched = scheduled.filter((sw) => sw.client_id === c.id)
    const paused = isPaused(c)
    const since = breakEnd(c)
    const assignment = assignments.find((a) => a.client_id === c.id) ?? null
    // A message the client sent counts as activity (the latest in the thread, when it's theirs).
    const m = latestMsg[c.id]
    const lastMessageAt = c.user_id && m && m.sender_id === c.user_id ? m.created_at : null
    const ownTasks = tasks.filter((t) => t.client_id === c.id)
    const lastAppDay = appDays[c.id]?.last ?? null
    return {
      ...c,
      lastCheckIn,
      ownCheckins: own,
      logs,
      scheduledWorkouts: sched,
      breakSince: since,
      lastMessageAt,
      appDays: appDays[c.id] ?? null,
      assignment,
      // Only their latest check-in is owed a reply (shared rule with the profile).
      awaitingCheckin: awaitingReply(own),
      lastActive: lastActivity({ lastCheckIn, workoutLogs: logs, since, lastMessageAt, lastAppDay }),
      missed: missedInARow({ scheduledWorkouts: sched, workoutLogs: logs, since }),
      unreadMessages: unread[c.id] || 0,
      sessions: sessionsLast7(logs),
      status: paused ? 'Paused' : clientStatus({ lastCheckIn, workoutLogs: logs, scheduledWorkouts: sched, since, lastMessageAt, lastAppDay }),
      paused,
      breakOver: pauseEnded(c),
      reach: latestReach[c.id] ?? null,
      checkinLate: checkinDaysLate(own, undefined, since),
      lastCheckinDay: dayOf(lastCheckIn),
      programEnd: programEnding({ assignment, days: assignment?.days }),
      // On a program that still runs, with sessions to give, but nothing on the calendar.
      nothingPlanned: !!assignment && !assignment.hasUpcoming && (assignment.days?.length ?? 0) > 0 && (!assignment.end_date || assignment.end_date >= toLocalDateStr()),
      queued: queued.find((a) => a.client_id === c.id) ?? null,
      tasks: ownTasks,
      // The check-in task most overdue, for Needs you.
      lateTask: ownTasks.filter((t) => t.st.state === 'late').sort((a, b) => b.st.late - a.st.late)[0] ?? null,
      // Same rule as the client's Home card (latestPB), over the last 3 days.
      newPb: latestPB(personalBests.filter((p) => p.client_id === c.id), 3),
    }
  })
  // Archived clients leave every count and list, and only show under Archived.
  const active = enriched.filter((c) => !c.archived_at)
  const archived = enriched.filter((c) => c.archived_at)

  return {
    loading, clients, enriched, active, archived, checkins, personalBests, latestMsg, setLatestMsg,
    reachOuts, setReachOuts, addClient, addImported, endPause,
  }
}

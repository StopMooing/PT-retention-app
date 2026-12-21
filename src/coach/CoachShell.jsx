// The frame around every coach page: a floating rail on the left on desktop, a floating
// tab bar on phones. Pages render their own PageTitle inside the frame.
// Phone tabs follow what a coach does daily: Overview, Clients, Messages, Insights, Tools
// (Programs, Exercises, Nutrition, Habits, with a switcher on top). Account and appearance open from
// the photo on the Overview (useOutletContext().openSettings) or the rail.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { House, Users, ClipboardList, Dumbbell, Utensils, Heart, LogOut, MessageSquare, LibraryBig, ListChecks, ChevronRight, ChartNoAxesColumn } from 'lucide-react'
import CheckinQuestionsSheet from './CheckinQuestionsSheet'
import { NotificationSettingsRow } from '../lib/Notifications'
import { supabase } from '../supabase'
import { fetchUnreadCounts } from '../lib/messages'
import { Avatar, Sheet, ThemeSwitch, Button, TabBar, SideRail, StatusBarCover } from '../ui'
import { totalUnread } from './lib'
import { emit, useMessageEvent, READ, INCOMING } from './messages/events'

const OVERVIEW = { label: 'Overview', icon: House, path: '/dashboard' }
const CLIENTS = { label: 'Clients', icon: Users, path: '/clients', also: ['/clients'] }
const MESSAGES = { label: 'Messages', icon: MessageSquare, path: '/messages', also: ['/messages'], badge: true }
const INSIGHTS = { label: 'Insights', icon: ChartNoAxesColumn, path: '/insights' }
const PROGRAMS = { label: 'Programs', icon: ClipboardList, path: '/program-builder' }
const EXERCISES = { label: 'Exercises', icon: Dumbbell, path: '/exercise-library' }
const NUTRITION = { label: 'Nutrition', icon: Utensils, path: '/nutrition' }
const HABITS = { label: 'Habits', icon: Heart, path: '/habits' }

// Desktop rail: the daily three and Insights, then the Library (what a coach builds once
// and reuses). Phones have the same five, the Library as Tools.
const SIDEBAR = [OVERVIEW, CLIENTS, MESSAGES, INSIGHTS]
const LIBRARY = [PROGRAMS, EXERCISES, NUTRITION, HABITS]

function isActive(item, pathname) {
  return pathname === item.path || (item.also ?? []).some((p) => pathname.startsWith(p + '/'))
}

// Account, appearance and sign out. Desktop opens it from the photo on the rail, phones from "You".
function SettingsSheet({ open, onClose, userId, email, onSignOut }) {
  const [questionsOpen, setQuestionsOpen] = useState(false)
  // Your name as clients see it ("A few questions from Luke", their Messages header).
  const [name, setName] = useState('')
  const [saved, setSaved] = useState('')
  const [nameState, setNameState] = useState(null) // 'saving' | 'saved' | 'error'
  // Your photo, also shown to clients (Messages, Profile).
  const [photo, setPhoto] = useState(null)
  const [photoState, setPhotoState] = useState(null) // 'uploading' | 'error'
  const fileRef = useRef(null)
  useEffect(() => {
    if (!open || !userId) return
    let live = true
    supabase.from('profiles').select('full_name, photo_url').eq('id', userId).maybeSingle().then(({ data }) => {
      if (live) { setName(data?.full_name ?? ''); setSaved(data?.full_name ?? ''); setPhoto(data?.photo_url ?? null) }
    })
    return () => { live = false }
  }, [open, userId])
  async function uploadPhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) { setPhotoState('error'); return }
    setPhotoState('uploading')
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
    const path = `${userId}/coach.${ext}`
    const { error: upErr } = await supabase.storage.from('profile-photos').upload(path, file, { upsert: true })
    if (upErr) { console.error('Coach photo upload error:', upErr); setPhotoState('error'); return }
    // Same path each time: a version on the end makes phones load the new one.
    const url = `${supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
    const { error } = await supabase.from('profiles').update({ photo_url: url }).eq('id', userId)
    if (error) { console.error('Coach photo save error:', error); setPhotoState('error'); return }
    setPhoto(url)
    setPhotoState(null)
  }
  async function saveName() {
    const next = name.trim().slice(0, 80)
    if (!next || next === saved) return
    setNameState('saving')
    const { error } = await supabase.from('profiles').update({ full_name: next }).eq('id', userId)
    if (error) { console.error('Save name error:', error); setNameState('error'); return }
    setSaved(next)
    setNameState('saved')
  }
  if (questionsOpen) return <CheckinQuestionsSheet open onClose={() => setQuestionsOpen(false)} />
  return (
    <Sheet open={open} onClose={onClose} title="You">
      <div className="flex items-center gap-3 py-2">
        <Avatar name={saved || email} src={photo} size={56} />
        <div className="min-w-0">
          {saved && <p className="font-bold text-ink truncate">{saved}</p>}
          <p className="text-[13px] text-muted truncate">{email}</p>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={uploadPhoto} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={photoState === 'uploading'} className="text-[13px] font-semibold text-ink underline underline-offset-2 mt-1">
            {photoState === 'uploading' ? 'Uploading...' : photo ? 'Change photo' : 'Add a photo'}
          </button>
          {photoState === 'error' && <p role="alert" className="text-[13px] text-bad font-semibold">Couldn't save that photo. Try a JPG or PNG.</p>}
        </div>
      </div>
      <label className="block mt-3">
        <span className="text-sm font-semibold text-ink">Your name</span>
        <span className="block text-[13px] text-muted mb-1.5">Clients see this in their app.</span>
        <span className="flex gap-2">
          <input
            value={name}
            onChange={(e) => { setName(e.target.value); setNameState(null) }}
            onKeyDown={(e) => { if (e.key === 'Enter') saveName() }}
            className="flex-1 min-w-0 h-11 px-4 rounded-full border border-line-strong bg-surface text-ink outline-none focus:border-accent"
          />
          <Button variant="secondary" onClick={saveName} disabled={!name.trim() || name.trim() === saved || nameState === 'saving'}>{nameState === 'saving' ? 'Saving' : 'Save'}</Button>
        </span>
        {nameState === 'saved' && <span className="block text-[13px] text-accent font-semibold mt-1">Saved</span>}
        {nameState === 'error' && <span role="alert" className="block text-[13px] text-bad font-semibold mt-1">Couldn't save your name. Try again.</span>}
      </label>
      <p className="text-sm font-semibold text-ink mt-5 mb-2">Coaching</p>
      <button onClick={() => setQuestionsOpen(true)} className="w-full flex items-center gap-3 px-4 py-3 rounded-[16px] bg-surface-2 text-left hover:brightness-95">
        <ListChecks size={18} className="text-muted shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-bold text-ink">Check-in questions</span>
          <span className="block text-[13px] text-muted">Add your own to every client's weekly check-in</span>
        </span>
        <ChevronRight size={18} className="text-faint shrink-0" />
      </button>
      <div className="mt-2"><NotificationSettingsRow role="coach" /></div>
      <p className="text-sm font-semibold text-ink mt-5 mb-2">Appearance</p>
      <ThemeSwitch />
      <Button variant="secondary" block className="mt-6" onClick={onSignOut}>
        <LogOut size={18} /> Sign out
      </Button>
    </Sheet>
  )
}

// Phone only: the four parts of the Library, one tap apart.
function LibrarySwitch({ pathname, navigate }) {
  return (
    <div className="md:hidden flex p-1 rounded-full bg-surface-2 mb-5" role="tablist" aria-label="Library">
      {LIBRARY.map((item) => {
        const active = isActive(item, pathname)
        return (
          <button
            key={item.path}
            role="tab"
            aria-selected={active}
            onClick={() => navigate(item.path)}
            className={`flex-1 min-w-0 h-9 px-1 rounded-full text-[13px] font-bold truncate transition-colors ${active ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

export default function CoachShell({ user }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const email = user?.email ?? ''
  const name = user?.user_metadata?.full_name ?? ''
  const userId = user?.id

  // Your photo on the rail, same one clients see.
  const [photo, setPhoto] = useState(null)
  useEffect(() => {
    if (!userId) return
    let live = true
    supabase.from('profiles').select('photo_url').eq('id', userId).maybeSingle().then(({ data }) => { if (live) setPhoto(data?.photo_url ?? null) })
    return () => { live = false }
  }, [userId, settingsOpen])

  const refreshUnread = useCallback(() => {
    if (!userId) return
    fetchUnreadCounts({ readerId: userId }).then((c) => setUnread(totalUnread(c)))
  }, [userId])

  // Unread badge: on load, on every page change, when a thread is read, and live.
  useEffect(() => { refreshUnread() }, [refreshUnread, pathname])
  useMessageEvent(READ, refreshUnread)
  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel('coach-inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'coach_messages' }, (payload) => {
        if (payload.new) emit(INCOMING, payload.new)
        refreshUnread()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [userId, refreshUnread])

  async function signOut() {
    await supabase.auth.signOut()
    navigate('/')
  }

  const inLibrary = LIBRARY.some((i) => isActive(i, pathname))

  return (
    <div className="flex h-dvh bg-bg text-ink overflow-hidden">

      <div className="flex-1 min-w-0 flex flex-col">
        <StatusBarCover />
        <main className="flex-1 min-h-0 overflow-y-auto max-md:pb-[var(--tabbar-space)] md:pl-[var(--rail-space)]">
          {/* min-h-full, not h-full: a page taller than the screen has to grow this box, or
              the bottom padding above sits at screen height and the tab bar covers the end
              of the page. Messages fills the screen exactly, so it keeps h-full. */}
          <div className={`mx-auto w-full max-w-[1200px] ${pathname.startsWith('/messages') ? 'h-full' : 'min-h-full'} px-4 md:px-6 pt-[max(env(safe-area-inset-top),20px)] md:pt-8 pb-6`}>
            {inLibrary && <LibrarySwitch pathname={pathname} navigate={navigate} />}
            <Outlet context={{ openSettings: () => setSettingsOpen(true) }} />
          </div>
        </main>

        {/* Desktop: floating rail on the left. The daily three, then the library. */}
        <SideRail
          items={[...SIDEBAR, 'divider', ...LIBRARY].map((item) => item === 'divider' ? item : ({
            key: item.path, label: item.label, icon: item.icon, active: !settingsOpen && isActive(item, pathname),
            badge: item.badge ? unread : 0, onClick: () => navigate(item.path),
          }))}
          footer={(
            <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Your account and settings" className="block rounded-full focus-visible:outline-2 focus-visible:outline-accent">
              <Avatar name={name || email} src={photo} size={42} />
            </button>
          )}
        />

        {/* Phone tab bar */}
        <TabBar
          className="md:hidden"
          items={[
            { key: 'overview', label: OVERVIEW.label, icon: House, active: !settingsOpen && isActive(OVERVIEW, pathname), onClick: () => navigate(OVERVIEW.path) },
            { key: 'clients', label: CLIENTS.label, icon: Users, active: !settingsOpen && isActive(CLIENTS, pathname), onClick: () => navigate(CLIENTS.path) },
            { key: 'messages', label: MESSAGES.label, icon: MessageSquare, active: !settingsOpen && isActive(MESSAGES, pathname), badge: unread, onClick: () => navigate(MESSAGES.path) },
            { key: 'insights', label: INSIGHTS.label, icon: ChartNoAxesColumn, active: !settingsOpen && isActive(INSIGHTS, pathname), onClick: () => navigate(INSIGHTS.path) },
            { key: 'library', label: 'Tools', icon: LibraryBig, active: !settingsOpen && inLibrary, onClick: () => navigate(inLibrary ? pathname : PROGRAMS.path) },
          ]}
        />
      </div>

      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} userId={user?.id} email={email} onSignOut={signOut} />
    </div>
  )
}

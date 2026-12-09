import {
  BadgeCheck, Bell, Clock, ShieldCheck, CalendarDays, CheckSquare, Compass, FileText, Home, Info, LayoutGrid, LogOut, MessageSquare, Mic, MicOff, Moon, Newspaper,
  PhoneOff, Search, Settings2, Sparkle, Sun, User as UserIcon, UserPlus, Users, Wallet, Megaphone, GitPullRequest, Images, ListMusic, Phone,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { REMOTE } from '../core/backend'
import { usePrefs } from '../core/prefs'
import { nameFor, useMe, useStore } from '../core/store'
import type { Addon, Community, ID, View } from '../core/types'
import { timeAgo } from '../core/util'
import { Avatar, CBadge, Confirm, useClickOutside } from '../shared/ui'

export interface NavItem { view: View; label: string; icon: ReactNode; hint: string; addon?: Addon }

export const GLOBAL_NAV: NavItem[] = [
  { view: 'home', label: 'Home', icon: <Home size={20} />, hint: 'Your day and posts from your communities' },
  { view: 'mytasks', label: 'My tasks', icon: <CheckSquare size={20} />, hint: 'Everything assigned to you' },
  { view: 'friends', label: 'Friends', icon: <UserPlus size={20} />, hint: 'Friends and direct messages' },
  { view: 'discover', label: 'Discover', icon: <Compass size={20} />, hint: 'Find clubs and hangouts' },
]

export const ADMIN_NAV: NavItem = { view: 'review', label: 'Verification queue', icon: <ShieldCheck size={20} />, hint: 'Review clubs asking to be verified' }

export const COMMUNITY_NAV: NavItem[] = [
  { view: 'c:about', label: 'About', icon: <Info size={18} />, hint: 'Overview of the community' },
  { view: 'c:tasks', label: 'Tasks', icon: <LayoutGrid size={18} />, hint: 'The task board' },
  { view: 'c:chat', label: 'Chat', icon: <MessageSquare size={18} />, hint: 'Channels' },
  { view: 'c:calls', label: 'Calls', icon: <Phone size={18} />, hint: 'Voice rooms' },
  { view: 'c:posts', label: 'Posts', icon: <Newspaper size={18} />, hint: 'The community feed' },
  { view: 'c:docs', label: 'Documents', icon: <FileText size={18} />, hint: 'Shared files and notes' },
  { view: 'c:events', label: 'Events', icon: <CalendarDays size={18} />, hint: 'Meetups and RSVPs' },
  { view: 'c:budget', label: 'Budget', icon: <Wallet size={18} />, hint: 'Money in and out, sponsors and expense claims' },
  { view: 'c:recruit', label: 'Recruitment', icon: <Megaphone size={18} />, hint: 'Application forms, interviews and results' },
  { view: 'c:reviews', label: 'Code reviews', icon: <GitPullRequest size={18} />, hint: 'Pull requests waiting for a reviewer', addon: 'code_review' },
  { view: 'c:gallery', label: 'Gallery', icon: <Images size={18} />, hint: "Members' work", addon: 'portfolio' },
  { view: 'c:setlists', label: 'Setlists', icon: <ListMusic size={18} />, hint: 'Songs in order for each gig', addon: 'setlists' },
  { view: 'c:members', label: 'Members', icon: <Users size={18} />, hint: 'People, roles and join requests' },
  { view: 'c:settings', label: 'Settings', icon: <Settings2 size={18} />, hint: 'Roles, permissions, channels and settings' },
]

export const viewLabel = (v: View) => [...GLOBAL_NAV, ...COMMUNITY_NAV, ADMIN_NAV, { view: 'profile', label: 'Profile' } as NavItem].find((n) => n.view === v)?.label ?? ''

/** Display name as the signed-in user should see it, inside an optional community. */
export function useName(userId: ID, cid?: ID | null) {
  return useStore((s) => {
    const n = nameFor(s, s.meId, userId, cid)
    return n.display + '\u0000' + (n.real ?? '')
  }).split('\u0000') as [string, string]
}

export function Name({ id, cid, showReal = true }: { id: ID; cid?: ID | null; showReal?: boolean }) {
  const [display, real] = useName(id, cid)
  return (
    <span>
      {display}
      {showReal && real && real !== display && <span className="faint" style={{ fontWeight: 500 }}> · {real}</span>}
    </span>
  )
}

export function UserAvatar({ id, size }: { id: ID; size?: number }) {
  const u = useStore((s) => s.users.find((x) => x.id === id))
  return <Avatar user={u} size={size} />
}

/* ---------- search (Ctrl+K) ---------- */
export function GlobalSearch() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useClickOutside<HTMLDivElement>(open, () => setOpen(false))
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); setOpen(true) } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return []
    const s = useStore.getState() // read on each keystroke; no need to redraw the top bar on every store change
    const { communities, tasks, memberships, meId, events, posts, docs, messages, go, openItem, openChannel } = s
    const mine = new Set(memberships.filter((m) => m.userId === meId).map((m) => m.communityId))
    const cname = (id: string) => communities.find((c) => c.id === id)?.name ?? ''
    const has = (x: string) => x.toLowerCase().includes(t)
    type R = { key: string; title: string; sub: string; act: () => void }
    const out: R[] = []
    for (const c of communities) if (has(c.name) || c.tags.some(has)) out.push({ key: c.id, title: c.name, sub: mine.has(c.id) ? 'Community · joined' : 'Community', act: () => (mine.has(c.id) ? go('c:about', c.id) : s.preview(c.id)) })
    for (const m of memberships) if (mine.has(m.communityId) && m.userId !== meId && has(m.alias)) out.push({ key: 'p' + m.communityId + m.userId, title: m.alias, sub: 'Person · ' + cname(m.communityId), act: () => go('c:members', m.communityId) })
    for (const x of tasks) if (mine.has(x.communityId) && has(x.title)) out.push({ key: x.id, title: x.title, sub: 'Task · ' + cname(x.communityId), act: () => openItem('task', x.id, x.communityId) })
    for (const e of events) if (mine.has(e.communityId) && (has(e.title) || has(e.place))) out.push({ key: e.id, title: e.title, sub: 'Event · ' + cname(e.communityId), act: () => openItem('event', e.id, e.communityId) })
    for (const p of posts) if (mine.has(p.communityId) && has(p.text)) out.push({ key: p.id, title: p.text.slice(0, 70), sub: (p.kind === 'announcement' ? 'Announcement · ' : 'Post · ') + cname(p.communityId), act: () => openItem('post', p.id, p.communityId) })
    for (const d of docs) if (mine.has(d.communityId) && has(d.name)) out.push({ key: d.id, title: d.name, sub: 'Document · ' + cname(d.communityId), act: () => go('c:docs', d.communityId) })
    for (const m of messages) if (!m.deleted && has(m.text) && !m.channelId.startsWith('dm:')) {
      const c = communities.find((x) => x.channels.some((ch) => ch.id === m.channelId))
      if (c && mine.has(c.id)) out.push({ key: m.id, title: m.text.slice(0, 70), sub: 'Message · #' + (c.channels.find((ch) => ch.id === m.channelId)?.name ?? '') + ' · ' + c.name, act: () => { go('c:chat', c.id); openChannel(m.channelId) } })
    }
    return out.slice(0, 12)
  }, [q])
  return (
    <div className="search" ref={ref}>
      <Search size={17} />
      <input ref={input} className="input" id="global-search" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} placeholder="Search (Ctrl+K)" aria-label="Search people, tasks, events, posts, documents and messages" />
      {open && q.trim() && (
        <div className="search-results glass glass-strong scroll">
          {results.length === 0 && <div className="faint" style={{ padding: 10 }}>Nothing matches "{q}".</div>}
          {results.map((r) => (
            <button key={r.key} className="menu-item" onClick={() => { r.act(); setOpen(false); setQ('') }}>
              <div style={{ minWidth: 0 }}><div className="li-title clip">{r.title}</div><div className="li-sub">{r.sub}</div></div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- notifications ---------- */
export function Notifications() {
  const [open, setOpen] = useState(false)
  const ref = useClickOutside<HTMLDivElement>(open, () => setOpen(false))
  const all = useStore((s) => s.notices)
  const meId = useStore((s) => s.meId)
  const communities = useStore((s) => s.communities)
  const mine = useMemo(() => all.filter((n) => n.userId === meId).sort((a, b) => b.at - a.at), [all, meId])
  const unread = mine.filter((n) => !n.read).length
  // grouped by club, newest group first
  const groups = useMemo(() => {
    const m = new Map<string, typeof mine>()
    for (const n of mine) { const k = n.link?.communityId ?? ''; m.set(k, [...(m.get(k) ?? []), n]) }
    return [...m.entries()]
  }, [mine])
  const { markAllRead, readNotice, clearNotices, go, openItem, openChannel, openDM } = useStore.getState()
  const openNotice = (n: (typeof mine)[number]) => {
    readNotice(n.id)
    const l = n.link ?? {}
    if (l.communityId && l.taskId) openItem('task', l.taskId, l.communityId)
    else if (l.communityId && l.eventId) openItem('event', l.eventId, l.communityId)
    else if (l.communityId && l.postId) openItem('post', l.postId, l.communityId)
    else if (l.communityId && l.channelId) { go('c:chat', l.communityId); openChannel(l.channelId) }
    else if (l.dm) openDM(l.dm)
    else if (l.view) go(l.view as View, l.communityId ?? null)
    setOpen(false)
  }
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="icon-btn" aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen(!open)} id="notif-btn">
        <Bell size={20} />
        {unread > 0 && <span style={{ position: 'absolute', top: 5, right: 5, minWidth: 16, height: 16, borderRadius: 8, background: 'var(--bad)', color: '#fff', fontSize: 10, fontWeight: 800, display: 'grid', placeItems: 'center', padding: '0 4px' }}>{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="menu glass glass-strong" style={{ right: 0, top: 46, width: 360 }}>
          <div className="spread" style={{ padding: '6px 8px 8px' }}>
            <strong>Notifications</strong>
            <div className="row" style={{ gap: 4 }}>
              {unread > 0 && <button className="btn sm ghost" onClick={markAllRead}>Mark all read</button>}
              {mine.some((n) => n.read) && <button className="btn sm ghost" onClick={clearNotices}>Clear read</button>}
            </div>
          </div>
          <div className="scroll" style={{ maxHeight: 420, display: 'grid', gap: 2 }}>
            {mine.length === 0 && <div className="faint" style={{ padding: 10 }}>You are all caught up.</div>}
            {groups.map(([cid, list]) => (
              <div key={cid || 'you'} style={{ display: 'grid', gap: 2 }}>
                <div className="faint" style={{ padding: '6px 10px 2px', fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.04em' }}>{cid ? communities.find((c) => c.id === cid)?.name ?? 'Community' : 'You'}</div>
                {list.map((n) => (
                  <button key={n.id} className="menu-item" style={{ alignItems: 'flex-start' }} onClick={() => openNotice(n)}>
                    <span className="dot" style={{ marginTop: 7, background: n.read ? 'transparent' : 'var(--accent)' }} />
                    <div><div style={{ fontSize: 14 }}>{n.text}</div><div className="faint">{timeAgo(n.at)}</div></div>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function ModeToggle() {
  const mode = usePrefs((s) => s.mode)
  const toggle = usePrefs((s) => s.toggleMode)
  return (
    <button className="icon-btn" onClick={toggle} aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to night mode'} title={mode === 'dark' ? 'Light mode' : 'Night mode'}>
      {mode === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  )
}

export function ProfileMenu() {
  const me = useMe()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const ref = useClickOutside<HTMLDivElement>(open, () => setOpen(false))
  const { go, logout, resetDemo } = useStore.getState()
  const calm = usePrefs((p) => p.calm)
  if (!me) return null
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="icon-btn" style={{ width: 'auto', padding: '0 6px', gap: 8, display: 'inline-flex' }} onClick={() => setOpen(!open)} aria-label="Your profile menu" id="profile-btn">
        <Avatar user={me} size={30} />
        <span className="hide-sm" style={{ fontWeight: 600, color: 'var(--ink)' }}>{me.nickname}</span>
      </button>
      {open && (
        <div className="menu glass glass-strong" style={{ right: 0, top: 46 }}>
          <div style={{ padding: '6px 10px 10px' }}><strong>{me.name}</strong><div className="faint">@{me.nickname}</div></div>
          <button className="menu-item" onClick={() => { go('profile', null); setOpen(false) }}><UserIcon size={17} /> Profile and privacy</button>
          <button className="menu-item" onClick={() => { usePrefs.getState().setPref({ calm: !usePrefs.getState().calm }); setOpen(false) }}><Sparkle size={17} /> {calm ? 'Turn on cursor glow and buddy chatter' : 'Calm mode (no glow, quiet buddy)'}</button>
          {!REMOTE && <button className="menu-item" onClick={() => { setConfirm(true); setOpen(false) }}><Settings2 size={17} /> Reset demo data</button>}
          <button className="menu-item danger" onClick={logout} id="logout-btn"><LogOut size={17} /> Sign out</button>
        </div>
      )}
      {confirm && <Confirm title="Reset demo data?" body="This puts every community, task, message and account back to the starting sample data, and signs you out. Accounts you registered are removed." action="Reset" danger onYes={resetDemo} onClose={() => setConfirm(false)} />}
    </div>
  )
}

/** Small floating bar while you are in a call. */
export function CallPill() {
  const call = useStore((s) => s.call)
  const c = useStore((s) => s.communities.find((x) => x.id === s.call?.communityId))
  const { toggleCall, leaveCall, go } = useStore.getState()
  if (!call || !c) return null
  const ch = c.channels.find((x) => x.id === call.channelId)
  return (
    <div className="call-pill glass" style={{ background: 'color-mix(in srgb, var(--ok) 16%, var(--glass))' }}>
      <span className="dot" style={{ background: 'var(--ok)' }} />
      <button className="btn ghost sm" style={{ padding: '0 4px' }} onClick={() => go('c:calls', c.id)}>
        <span className="clip" style={{ maxWidth: 160 }}>{ch?.name} · {c.name}</span>
      </button>
      <button className={'icon-btn sm' + (call.muted ? ' on' : '')} onClick={() => toggleCall('muted')} aria-label={call.muted ? 'Unmute' : 'Mute'}>{call.muted ? <MicOff size={16} /> : <Mic size={16} />}</button>
      <button className="icon-btn sm" style={{ color: 'var(--bad)' }} onClick={leaveCall} aria-label="Leave call"><PhoneOff size={16} /></button>
    </div>
  )
}

export function CommunityTitle() {
  const c = useStore((s) => s.communities.find((x) => x.id === s.communityId))
  const view = useStore((s) => s.view)
  const domainId = useStore((s) => s.domainId)
  const domain = c?.domains.find((d) => d.id === domainId)
  if (view.startsWith('c:') && c) {
    return (
      <div className="title">
        <CBadge c={c} size={36} />
        <div style={{ minWidth: 0 }}>
          <h2 className="row" style={{ gap: 6 }}><span className="clip">{c.name}</span><VerifyBadge c={c} compact /></h2>
          <div className="faint clip">{c.kind === 'club' ? 'Club' : 'Hangout'}{domain ? ` · ${domain.name}` : ''} · {viewLabel(view)}</div>
        </div>
      </div>
    )
  }
  return <div className="title"><h2>{viewLabel(view)}</h2></div>
}

/** Verified (by an institution), under review, or not verified. */
export function VerifyBadge({ c, compact }: { c: Pick<Community, 'verification' | 'kind'>; compact?: boolean }) {
  const v = c.verification
  if (v.status === 'verified') {
    return compact
      ? <span className="vbadge" title={`Verified by ${v.institution}`} aria-label={`Verified by ${v.institution}`}><BadgeCheck size={16} /></span>
      : <span className="tag verified"><BadgeCheck size={13} /> Verified · {v.institution}</span>
  }
  if (compact) return null
  if (v.status === 'pending') return <span className="tag warn"><Clock size={12} /> Verification under review</span>
  return <span className="tag">{c.kind === 'club' ? 'Not verified' : 'Community'}</span>
}

/** Shown on a community page while a domain is selected in the sidebar. */
export function DomainBar() {
  const c = useStore((s) => s.communities.find((x) => x.id === s.communityId))
  const domainId = useStore((s) => s.domainId)
  const memberships = useStore((s) => s.memberships)
  const meId = useStore((s) => s.meId)
  const { setDomain, toggleDomainMembership } = useStore.getState()
  const d = c?.domains.find((x) => x.id === domainId)
  if (!c || !d) return null
  const people = memberships.filter((m) => m.communityId === c.id && m.domainIds.includes(d.id))
  const mine = people.some((m) => m.userId === meId)
  return (
    <div className="domain-bar glass" style={{ borderLeft: `4px solid ${d.color}` }}>
      <span className="dot" style={{ background: d.color, width: 10, height: 10 }} />
      <strong>{d.name}</strong>
      <span className="faint">{d.description || 'Domain'} · {people.length} {people.length === 1 ? 'person' : 'people'}</span>
      <div className="grow" />
      <button className={'btn sm' + (mine ? '' : ' primary')} onClick={() => toggleDomainMembership(c.id, d.id)}>{mine ? 'Leave domain' : 'Join domain'}</button>
      <button className="btn sm ghost" onClick={() => setDomain(null)}>Show whole {c.kind === 'club' ? 'club' : 'community'}</button>
    </div>
  )
}

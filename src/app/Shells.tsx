import { Menu, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { usePrefs } from '../core/prefs'
import { useStore } from '../core/store'
import type { View } from '../core/types'
import { CAbout } from '../pages/CAbout'
import { CCalls } from '../pages/CCalls'
import { CDocs } from '../pages/CDocs'
import { CEvents } from '../pages/CEvents'
import { CChat } from '../pages/Chat'
import { CMembers } from '../pages/CMembers'
import { CSettings } from '../pages/CSettings'
import { Discover, CreateCommunityModal } from '../pages/Discover'
import { Friends } from '../pages/Friends'
import { Home, useMyCommunityIds } from '../pages/Home'
import { Feed } from '../pages/Posts'
import { Profile } from '../pages/Profile'
import { CTasks, MyTasks } from '../pages/Tasks'
import { CBadge } from '../shared/ui'
import { CallPill, COMMUNITY_NAV, CommunityTitle, GLOBAL_NAV, GlobalSearch, ModeToggle, Notifications, ProfileMenu } from './common'

function CPosts() {
  const cid = useStore((s) => s.communityId)
  const name = useStore((s) => s.communities.find((c) => c.id === s.communityId)?.name)
  if (!cid) return null
  return (
    <div className="page">
      <div className="page-head"><div><h1>Posts</h1><p>Updates from {name}. Pinned posts stay on top.</p></div></div>
      <Feed communityIds={[cid]} />
    </div>
  )
}

const PAGES: Record<View, () => React.ReactElement | null> = {
  home: Home, mytasks: MyTasks, friends: Friends, discover: Discover, profile: Profile,
  'c:about': CAbout, 'c:tasks': CTasks, 'c:chat': CChat, 'c:posts': CPosts, 'c:calls': CCalls,
  'c:docs': CDocs, 'c:events': CEvents, 'c:members': CMembers, 'c:settings': CSettings,
}

function Content() {
  const view = useStore((s) => s.view)
  const cid = useStore((s) => s.communityId)
  const joined = useStore((s) => !!s.memberships.find((m) => m.communityId === s.communityId && m.userId === s.meId))
  // a community page for a community you are no longer in falls back to Home
  const v: View = view.startsWith('c:') && (!cid || !joined) ? 'home' : view
  const Page = PAGES[v] ?? Home
  const full = v === 'c:chat' || v === 'friends'
  return (
    <main className={'main' + (full ? '' : ' scroll')} style={full ? { overflow: 'hidden' } : undefined} id="main">
      <Page key={v + ':' + (v.startsWith('c:') ? cid : '')} />
    </main>
  )
}

function useJoinRequestBadge(cid: string) {
  return useStore((s) => {
    const m = s.memberships.find((x) => x.communityId === cid && x.userId === s.meId)
    const role = s.communities.find((c) => c.id === cid)?.roles.find((r) => r.id === m?.roleId)
    if (!role?.perms.includes('approve_members')) return 0
    return s.joinRequests.filter((r) => r.communityId === cid).length
  })
}

function RailCommunity({ id }: { id: string }) {
  const c = useStore((s) => s.communities.find((x) => x.id === id))
  const active = useStore((s) => s.communityId === id && s.view.startsWith('c:'))
  const n = useJoinRequestBadge(id)
  const go = useStore((s) => s.go)
  if (!c) return null
  return (
    <button className={'rail-item tip' + (active ? ' on' : '')} data-tip={c.name} onClick={() => go('c:about', id)} aria-label={c.name} aria-current={active ? 'page' : undefined}>
      <CBadge c={c} size={38} />
      <span className="rail-label">{c.name}</span>
      {n > 0 && <span className="badge-n">{n}</span>}
    </button>
  )
}

/* ================= Design A: slim icon rail, top bar with tabs, 2x2 cards ================= */
export function ShellA() {
  const view = useStore((s) => s.view)
  const go = useStore((s) => s.go)
  const ids = useMyCommunityIds()
  const open = usePrefs((s) => s.railOpen)
  const toggle = usePrefs((s) => s.toggleRail)
  const inCommunity = view.startsWith('c:')
  const [creating, setCreating] = useState(false)
  const friendReqs = useStore((s) => s.friendRequests.filter((r) => r.to === s.meId).length)

  return (
    <div className="app shell-a">
      <nav className={'rail glass' + (open ? ' open' : '')} aria-label="Main">
        <button className="rail-item tip" data-tip={open ? 'Collapse' : 'Expand'} onClick={toggle} aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'} aria-expanded={open}>
          {open ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}<span className="rail-label">dax</span>
        </button>
        {GLOBAL_NAV.map((n) => (
          <button key={n.view} className={'rail-item tip' + (view === n.view ? ' on' : '')} data-tip={n.label} onClick={() => go(n.view, null)} aria-label={n.label} aria-current={view === n.view ? 'page' : undefined}>
            {n.icon}<span className="rail-label">{n.label}</span>
            {n.view === 'friends' && friendReqs > 0 && <span className="badge-n">{friendReqs}</span>}
          </button>
        ))}
        <div className="rail-sep" />
        <div className="rail-list">
          {ids.map((id) => <RailCommunity key={id} id={id} />)}
          <button className="rail-item tip" data-tip="Start a community" onClick={() => setCreating(true)} aria-label="Start a community" style={{ color: 'var(--accent)' }}>
            <Plus size={22} /><span className="rail-label">Start a community</span>
          </button>
        </div>
      </nav>
      <div className="right">
        <header className="topbar glass">
          <CommunityTitle />
          <div className="grow" />
          <CallPill />
          <GlobalSearch />
          <ModeToggle />
          <Notifications />
          <ProfileMenu />
          {inCommunity && (
            <div className="tabs" style={{ flexBasis: '100%', marginTop: 4, marginLeft: -6 }} role="tablist" aria-label="Community sections">
              {COMMUNITY_NAV.map((n) => (
                <button key={n.view} role="tab" aria-selected={view === n.view} className={'tab' + (view === n.view ? ' on' : '')} onClick={() => go(n.view)}>
                  {n.icon}{n.label}
                </button>
              ))}
            </div>
          )}
        </header>
        <Content />
      </div>
      {creating && <CreateCommunityModal onClose={() => setCreating(false)} />}
    </div>
  )
}

/* ================= Design B: full labelled sidebar, top bar, 3-up cards ================= */
export function ShellB() {
  const view = useStore((s) => s.view)
  const cid = useStore((s) => s.communityId)
  const go = useStore((s) => s.go)
  const ids = useMyCommunityIds()
  const communities = useStore((s) => s.communities)
  const friendReqs = useStore((s) => s.friendRequests.filter((r) => r.to === s.meId).length)
  const myPending = useStore((s) => s.joinRequests.filter((r) => r.userId === s.meId).length)
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const mine = useMemo(() => ids.map((id) => communities.find((c) => c.id === id)!).filter(Boolean), [ids, communities])
  const nav = (v: View, c?: string | null) => { go(v, c); setOpen(false) }

  return (
    <div className="app shell-b">
      <header className="topbar glass">
        <button className="icon-btn menu-toggle-b" onClick={() => setOpen(!open)} aria-label="Open menu" aria-expanded={open}><Menu size={20} /></button>
        <div className="logo hide-sm" style={{ marginRight: 8 }}><b>d</b>dax</div>
        <CommunityTitle />
        <div className="grow" />
        <CallPill />
        <GlobalSearch />
        <ModeToggle />
        <Notifications />
        <ProfileMenu />
      </header>
      <div className={'side-scrim' + (open ? ' open' : '')} onClick={() => setOpen(false)} />
      <nav className={'sidebar glass' + (open ? ' open' : '')} aria-label="Main">
        <div className="scroll" style={{ flex: 1, minHeight: 0 }}>
          <div className="side-group">
            {GLOBAL_NAV.map((n) => (
              <button key={n.view} className={'side-item' + (view === n.view ? ' on' : '')} onClick={() => nav(n.view, null)} aria-current={view === n.view ? 'page' : undefined}>
                {n.icon}{n.label}
                {n.view === 'friends' && friendReqs > 0 && <span className="n" style={{ color: 'var(--bad)' }}>{friendReqs}</span>}
              </button>
            ))}
          </div>
          <div className="side-head">Communities <button className="icon-btn sm" onClick={() => setCreating(true)} aria-label="Start a community"><Plus size={16} /></button></div>
          <div className="side-group">
            {mine.map((c) => {
              const here = cid === c.id && view.startsWith('c:')
              return (
                <div key={c.id}>
                  <button className={'side-item side-comm' + (here && view === 'c:about' ? ' on' : '')} onClick={() => nav('c:about', c.id)} aria-expanded={here}>
                    <CBadge c={c} size={28} /><span className="clip" style={{ fontWeight: here ? 700 : 500 }}>{c.name}</span>
                  </button>
                  {here && COMMUNITY_NAV.filter((n) => n.view !== 'c:about').map((n) => (
                    <button key={n.view} className={'side-item sub' + (view === n.view ? ' on' : '')} onClick={() => nav(n.view)} aria-current={view === n.view ? 'page' : undefined}>
                      {n.icon}{n.label}
                    </button>
                  ))}
                </div>
              )
            })}
            {mine.length === 0 && <div className="faint" style={{ padding: '4px 10px' }}>Nothing joined yet.</div>}
            {myPending > 0 && <div className="faint" style={{ padding: '4px 10px' }}>{myPending} request{myPending > 1 ? 's' : ''} waiting for approval</div>}
          </div>
        </div>
        <div className="side-foot">
          <button className="side-item" onClick={() => setCreating(true)}><Plus size={18} /> Start a community</button>
        </div>
      </nav>
      <Content />
      {creating && <CreateCommunityModal onClose={() => setCreating(false)} />}
    </div>
  )
}

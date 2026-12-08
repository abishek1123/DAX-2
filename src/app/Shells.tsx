import { Layers, Menu, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import { AssistantButton } from '../features/ai/AssistantButton'
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePrefs } from '../core/prefs'
import { wallpaperCss } from '../shared/wallpaper'
import { useStore } from '../core/store'
import type { View } from '../core/types'
import { CAbout } from '../pages/CAbout'
import { CCalls } from '../pages/CCalls'
import { CDocs } from '../pages/CDocs'
import { CEvents } from '../pages/CEvents'
import { CBudget } from '../features/budget/CBudget'
import { CChat } from '../pages/Chat'
import { CMembers } from '../pages/CMembers'
import { CSettings } from '../pages/CSettings'
import { Discover, CreateCommunityModal } from '../pages/Discover'
import { Friends } from '../pages/Friends'
import { Home, useMyCommunityIds } from '../pages/Home'
import { Feed } from '../pages/Posts'
import { Profile } from '../pages/Profile'
import { Review } from '../pages/Review'
import { MyTasks } from '../pages/MyTasks'
import { CTasks } from '../pages/Tasks'
import { CBadge } from '../shared/ui'
import { ADMIN_NAV, CallPill, COMMUNITY_NAV, CommunityTitle, GLOBAL_NAV, GlobalSearch, ModeToggle, Notifications, ProfileMenu, VerifyBadge } from './common'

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
  home: Home, mytasks: MyTasks, friends: Friends, discover: Discover, profile: Profile, review: Review,
  'c:about': CAbout, 'c:tasks': CTasks, 'c:chat': CChat, 'c:posts': CPosts, 'c:calls': CCalls,
  'c:docs': CDocs, 'c:events': CEvents, 'c:budget': CBudget, 'c:members': CMembers, 'c:settings': CSettings,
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

/* Full labelled sidebar, top bar, 3-up cards */
export function Shell() {
  const view = useStore((s) => s.view)
  const cid = useStore((s) => s.communityId)
  const go = useStore((s) => s.go)
  const ids = useMyCommunityIds()
  const communities = useStore((s) => s.communities)
  const friendReqs = useStore((s) => s.friendRequests.filter((r) => r.to === s.meId).length)
  const myPending = useStore((s) => s.joinRequests.filter((r) => r.userId === s.meId).length)
  const isAdmin = useStore((s) => !!s.users.find((u) => u.id === s.meId)?.isAdmin)
  const pendingReviews = useStore((s) => s.communities.filter((c) => c.verification.status === 'pending').length)
  const domainId = useStore((s) => s.domainId)
  const setDomain = useStore((s) => s.setDomain)
  const memberships = useStore((s) => s.memberships)
  const meId = useStore((s) => s.meId)
  const pickDomain = (cidX: string, d: string | null) => {
    if (cid !== cidX) go('c:about', cidX)
    setDomain(d)
    go('c:about')
    setOpen(false)
  }
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const collapsed = usePrefs((p) => p.sideCollapsed)
  const toggleSide = usePrefs((p) => p.toggleSide)
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null)
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => { if (!collapsed) setTip(null) }, [collapsed])
  const here$ = view.startsWith('c:') ? communities.find((c) => c.id === cid) : undefined
  const wall = here$?.wallpaper ? wallpaperCss(here$.wallpaper, here$.color) : null
  useEffect(() => {
    const open = () => setCreating(true)
    window.addEventListener('dax:create', open)
    return () => window.removeEventListener('dax:create', open)
  }, [])
  const mine = useMemo(() => ids.map((id) => communities.find((c) => c.id === id)!).filter(Boolean), [ids, communities])
  const nav = (v: View, c?: string | null) => { go(v, c); setOpen(false) }

  return (
    <div className={'app shell-b' + (collapsed ? ' collapsed' : '')}>
      {wall && <div key={here$!.id + here$!.wallpaper!.slice(0, 40)} className="wall-img" style={{ background: wall }} aria-hidden />}
      <header className="topbar glass">
        <button className="icon-btn menu-toggle-b" onClick={() => setOpen(!open)} aria-label="Open menu" aria-expanded={open}><Menu size={20} /></button>
        <button className="icon-btn side-toggle" id="side-toggle" onClick={toggleSide} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}>
          {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        </button>
        <div className="logo hide-sm" style={{ marginRight: 8 }}><b>d</b>dax</div>
        <CommunityTitle />
        <div className="grow" />
        <CallPill />
        <GlobalSearch />
        <AssistantButton />
        <ModeToggle />
        <Notifications />
        <ProfileMenu />
      </header>
      <div className={'side-scrim' + (open ? ' open' : '')} onClick={() => setOpen(false)} />
      <nav ref={navRef} className={'sidebar glass' + (open ? ' open' : '')} aria-label="Main"
        onMouseOver={(e) => {
          if (!collapsed) return
          const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]')
          if (!el || !navRef.current?.contains(el)) { setTip(null); return }
          const r = el.getBoundingClientRect()
          setTip({ text: el.dataset.tip!, top: r.top + r.height / 2, left: r.right + 10 })
        }}
        onMouseLeave={() => setTip(null)}>
        <div className="scroll" style={{ flex: 1, minHeight: 0 }}>
          <div className="side-group">
            {GLOBAL_NAV.map((n) => (
              <button key={n.view} data-tip={n.label} className={'side-item' + (view === n.view ? ' on' : '')} onClick={() => nav(n.view, null)} aria-current={view === n.view ? 'page' : undefined}>
                {n.icon}<span className="lbl">{n.label}</span>
                {n.view === 'friends' && friendReqs > 0 && <span className="n" style={{ color: 'var(--bad)' }}>{friendReqs}</span>}
              </button>
            ))}
            {isAdmin && (
              <button data-tip={ADMIN_NAV.label} className={'side-item' + (view === 'review' ? ' on' : '')} onClick={() => nav('review', null)} id="nav-review">
                {ADMIN_NAV.icon}<span className="lbl">{ADMIN_NAV.label}</span>{pendingReviews > 0 && <span className="n" style={{ color: 'var(--warn)' }}>{pendingReviews}</span>}
              </button>
            )}
          </div>
          <div className="side-head"><span className="lbl">Communities</span><button className="icon-btn sm" onClick={() => setCreating(true)} aria-label="Start a community"><Plus size={16} /></button></div>
          <div className="side-group">
            {mine.map((c) => {
              const here = cid === c.id && view.startsWith('c:')
              return (
                <div key={c.id}>
                  <button data-tip={c.name} className={'side-item side-comm' + (here && view === 'c:about' && !domainId ? ' on' : '')} onClick={() => { nav('c:about', c.id); setDomain(null) }} aria-expanded={here}>
                    <CBadge c={c} size={28} /><span className="clip lbl" style={{ fontWeight: here ? 700 : 500 }}>{c.name}</span><span className="lbl"><VerifyBadge c={c} compact /></span>
                  </button>
                  {here && c.domains.length > 0 && (
                    <div className="domain-block" role="group" aria-label="Domains">
                      <div className="domain-head"><Layers size={13} /> Domains</div>
                      <button className={'domain-item' + (!domainId ? ' on' : '')} onClick={() => pickDomain(c.id, null)}>
                        <span className="dot" style={{ background: 'var(--ink-3)' }} />All of {c.kind === 'club' ? 'the club' : 'the community'}
                      </button>
                      {c.domains.map((d) => {
                        const mine = memberships.some((m) => m.communityId === c.id && m.userId === meId && m.domainIds.includes(d.id))
                        return (
                          <button key={d.id} className={'domain-item' + (domainId === d.id ? ' on' : '')} onClick={() => pickDomain(c.id, d.id)} aria-pressed={domainId === d.id}>
                            <span className="dot" style={{ background: d.color }} />{d.name}{mine && <span className="n">yours</span>}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {here && COMMUNITY_NAV.filter((n) => n.view !== 'c:about').map((n) => (
                    <button key={n.view} data-tip={n.label} className={'side-item sub' + (view === n.view ? ' on' : '')} onClick={() => nav(n.view)} aria-current={view === n.view ? 'page' : undefined}>
                      {n.icon}<span className="lbl">{n.label}</span>
                    </button>
                  ))}
                </div>
              )
            })}
            {mine.length === 0 && <div className="faint lbl-block" style={{ padding: '4px 10px' }}>Nothing joined yet.</div>}
            {myPending > 0 && <div className="faint lbl-block" style={{ padding: '4px 10px' }}>{myPending} request{myPending > 1 ? 's' : ''} waiting for approval</div>}
          </div>
        </div>
        <div className="side-foot">
          <button className="side-item" data-tip="Start a community" onClick={() => setCreating(true)}><Plus size={18} /><span className="lbl">Start a community</span></button>
        </div>
      </nav>
      <Content />
      {tip && collapsed && <div className="side-tip glass glass-strong" role="tooltip" style={{ top: tip.top, left: tip.left }}>{tip.text}</div>}
      {creating && <CreateCommunityModal onClose={() => setCreating(false)} />}
    </div>
  )
}

import { ChevronLeft, ChevronRight, Copy, LogOut, Pause, Play, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { COMMUNITY_NAV, DomainBar, Name, UserAvatar, VerifyBadge } from '../app/common'
import { can, levelOf, pointsOf, roleOf, useCommunity, useStore } from '../core/store'
import type { View } from '../core/types'
import { eventWhen } from '../core/util'
import { Confirm, toast } from '../shared/ui'
import { PostCard } from './Posts'

function useMedia(q: string) {
  const get = () => { try { return window.matchMedia(q).matches } catch { return false } }
  const [m, setM] = useState(get)
  useEffect(() => {
    let mq: MediaQueryList
    try { mq = window.matchMedia(q) } catch { return }
    const h = () => setM(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [q])
  return m
}

interface RingItem { view: View; label: string; icon: ReactNode; text: string; stat: string }

/** "Rotational floating options": the community's functions on a slowly turning ring. */
export function Ring({ items, onOpen }: { items: RingItem[]; onOpen: (v: View) => void }) {
  const reduce = useMedia('(prefers-reduced-motion: reduce)')
  const narrow = useMedia('(max-width: 640px)')
  const [idx, setIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hover, setHover] = useState(false)
  const [drag, setDrag] = useState<{ x: number; base: number; dx: number } | null>(null)
  const moved = useRef(false)
  const n = items.length
  const step = 360 / n
  const radius = Math.round(118 / Math.tan(Math.PI / n)) + 30

  useEffect(() => {
    if (reduce || paused || hover || drag || narrow) return
    const t = setInterval(() => setIdx((i) => i + 1), 3600)
    return () => clearInterval(t)
  }, [reduce, paused, hover, drag, narrow])

  if (narrow) {
    return (
      <div className="ring-flat">
        {items.map((it) => <RingCard key={it.view} it={it} onClick={() => onOpen(it.view)} />)}
      </div>
    )
  }

  const angle = -idx * step + (drag ? drag.dx / 3 : 0)
  const front = ((Math.round(-angle / step) % n) + n) % n

  return (
    <div className="ring-wrap glass"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest('.ring-ctrl')) return; moved.current = false; setDrag({ x: e.clientX, base: idx, dx: 0 }) }}
      onPointerMove={(e) => { if (drag) { const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) moved.current = true; setDrag({ ...drag, dx }) } }}
      onPointerUp={() => { if (drag) { setIdx(drag.base - Math.round(drag.dx / 3 / step)); setDrag(null) } }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') setIdx(idx - 1); if (e.key === 'ArrowRight') setIdx(idx + 1) }}
      role="region" aria-roledescription="carousel" aria-label="Community functions">
      <div className="ring-floor" />
      <div className="ring-float">
        <div className={'ring' + (drag ? ' dragging' : '')} style={{ transform: `translateZ(-${radius}px) rotateY(${angle}deg)` }}>
          {items.map((it, i) => (
            <RingCard key={it.view} it={it} front={i === front}
              style={{ transform: `rotateY(${i * step}deg) translateZ(${radius}px)` }}
              onClick={() => {
                if (moved.current) return
                if (i === front) onOpen(it.view)
                else {
                  // rotate the shortest way to the clicked card
                  let d = i - front
                  if (d > n / 2) d -= n
                  if (d < -n / 2) d += n
                  setIdx(idx + d)
                }
              }} />
          ))}
        </div>
      </div>
      <div className="ring-ctrl">
        <button className="icon-btn glass" onClick={() => setIdx(idx - 1)} aria-label="Previous"><ChevronLeft size={18} /></button>
        <button className="btn sm glass" onClick={() => onOpen(items[front]!.view)}>Open {items[front]!.label}</button>
        {!reduce && <button className="icon-btn glass" onClick={() => setPaused(!paused)} aria-label={paused ? 'Resume rotation' : 'Pause rotation'}>{paused ? <Play size={16} /> : <Pause size={16} />}</button>}
        <button className="icon-btn glass" onClick={() => setIdx(idx + 1)} aria-label="Next"><ChevronRight size={18} /></button>
      </div>
    </div>
  )
}

function RingCard({ it, onClick, style, front }: { it: RingItem; onClick: () => void; style?: React.CSSProperties; front?: boolean }) {
  return (
    <button className="ring-card" style={{ ...style, opacity: front === false ? 0.82 : 1 }} onClick={onClick} tabIndex={front === false ? -1 : 0} aria-label={`${it.label}: ${it.stat}`}>
      <span className="rc-icon">{it.icon}</span>
      <h3>{it.label}</h3>
      <p>{it.text}</p>
      <div className="rc-stat"><span>{it.stat}</span><ChevronRight size={16} /></div>
    </button>
  )
}

export function CAbout() {
  const c = useCommunity()
  const s = useStore()
  const [leaving, setLeaving] = useState(false)
  const meId = s.meId!
  const data = useMemo(() => {
    if (!c) return null
    const members = s.memberships.filter((m) => m.communityId === c.id)
    const tasks = s.tasks.filter((t) => t.communityId === c.id)
    return {
      members,
      open: tasks.filter((t) => t.status !== 'done').length,
      mine: tasks.filter((t) => t.status !== 'done' && t.assigneeIds.includes(meId)).length,
      msgs: s.messages.filter((m) => c.channels.some((ch) => ch.id === m.channelId)).length,
      posts: s.posts.filter((p) => p.communityId === c.id),
      docs: s.docs.filter((d) => d.communityId === c.id).length,
      events: s.events.filter((e) => e.communityId === c.id && e.start > Date.now()).sort((a, b) => a.start - b.start),
      requests: s.joinRequests.filter((r) => r.communityId === c.id).length,
      voice: c.channels.filter((ch) => ch.kind === 'voice').length,
    }
  }, [c, s.memberships, s.tasks, s.messages, s.posts, s.docs, s.events, s.joinRequests, meId])
  if (!c || !data) return null
  const role = roleOf(s, c.id, meId)
  const canApprove = can(s, c.id, meId, 'approve_members')
  const text: Record<string, [string, string]> = {
    'c:tasks': ['The board of who is doing what.', `${data.open} open · ${data.mine} yours`],
    'c:chat': ['Channels for every team.', `${c.channels.filter((x) => x.kind === 'text').length} channels · ${data.msgs} messages`],
    'c:posts': ['Updates and announcements.', `${data.posts.length} posts`],
    'c:calls': ['Drop in voice rooms.', `${data.voice} room${data.voice === 1 ? '' : 's'}`],
    'c:docs': ['Notes, files and links in one place.', `${data.docs} item${data.docs === 1 ? '' : 's'}`],
    'c:events': ['Meetups with RSVPs.', `${data.events.length} upcoming`],
    'c:members': ['People, roles and requests.', `${data.members.length} members${canApprove && data.requests ? ` · ${data.requests} waiting` : ''}`],
    'c:settings': ['Roles, permissions and settings.', `You are ${role?.name ?? 'a guest'}`],
  }
  const items: RingItem[] = COMMUNITY_NAV.filter((x) => x.view !== 'c:about').map((x) => ({ view: x.view, label: x.label, icon: x.icon, text: text[x.view]![0], stat: text[x.view]![1] }))
  const pinned = data.posts.filter((p) => p.pinned)[0]
  const board = data.members.map((m) => ({ userId: m.userId, pts: pointsOf(s, m.userId, c.id) })).filter((b) => b.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 5)
  const heads = data.members.filter((m) => m.roleId === 'head')

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ maxWidth: 640 }}>
          <h1>{c.name}</h1>
          <p>{c.tagline} {c.description}</p>
        </div>
        <div className="row wrap">
          <span className="tag accent">{role?.name}</span>
          <button className="btn sm" onClick={() => { try { navigator.clipboard.writeText(c.inviteCode).then(() => toast('Invite code copied'), () => toast('Invite code: ' + c.inviteCode, 'info')) } catch { toast('Invite code: ' + c.inviteCode, 'info') } }}>
            <Copy size={14} /> Invite code {c.inviteCode}
          </button>
          <button className="btn sm ghost" onClick={() => setLeaving(true)}><LogOut size={14} /> Leave</button>
        </div>
      </div>

      <DomainBar />
      <Ring items={items} onOpen={(v) => s.go(v)} />

      <div className="cards">
        <section className="card glass">
          <div className="card-head"><h3>Heads</h3><span className="faint">{data.members.length} members</span></div>
          <div className="list">
            {heads.map((m) => <div key={m.userId} className="li"><UserAvatar id={m.userId} size={30} /><div className="grow li-title"><Name id={m.userId} cid={c.id} /></div><span className="tag warn">Head</span></div>)}
          </div>
          {canApprove && data.requests > 0 && <button className="btn sm primary" onClick={() => s.go('c:members')}><UserPlus size={14} /> {data.requests} join request{data.requests > 1 ? 's' : ''} waiting</button>}
        </section>
        <section className="card glass">
          <div className="card-head"><h3>Next up</h3></div>
          <div className="list">
            {data.events.slice(0, 3).map((e) => <button key={e.id} className="li" onClick={() => s.go('c:events')}><div className="grow"><div className="li-title">{e.title}</div><div className="li-sub">{eventWhen(e.start)} · {e.place}</div></div><span className="faint nowrap">{e.going.length} going</span></button>)}
            {data.events.length === 0 && <div className="faint">No events planned.</div>}
          </div>
        </section>
        <section className="card glass" id="leaderboard">
          <div className="card-head"><h3>Top contributors</h3><span className="faint">points</span></div>
          <div className="list">
            {board.map((b, i) => (
              <div key={b.userId} className="li">
                <span className={'rank r' + (i + 1)}>{i + 1}</span>
                <UserAvatar id={b.userId} size={28} />
                <div className="grow"><div className="li-title"><Name id={b.userId} cid={c.id} showReal={false} /></div><div className="li-sub">Level {levelOf(b.pts).level}</div></div>
                <span className="tag pts">{b.pts} pts</span>
              </div>
            ))}
            {board.length === 0 && <div className="faint">Finish a task to get on the board.</div>}
          </div>
        </section>
        {c.domains.length > 0 && (
          <section className="card glass">
            <div className="card-head"><h3>Domains</h3><span className="faint">{c.domains.length}</span></div>
            <div className="list">
              {c.domains.map((d) => (
                <button key={d.id} className="li" onClick={() => { s.setDomain(d.id); s.go('c:tasks') }}>
                  <span className="dot" style={{ background: d.color, width: 10, height: 10 }} />
                  <div className="grow"><div className="li-title">{d.name}</div><div className="li-sub">{d.description || 'Open tasks, chat and docs for this team'}</div></div>
                  <span className="faint nowrap">{data.members.filter((m) => m.domainIds.includes(d.id)).length} people</span>
                </button>
              ))}
            </div>
          </section>
        )}
        <section className="card glass">
          <div className="card-head"><h3>About</h3></div>
          <VerifyBadge c={c} />
          <div className="chips">{c.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>
          <div className="faint">{c.kind === 'club' ? 'Club' : 'Hangout'} · {c.joinPolicy === 'open' ? 'anyone can join' : 'heads approve new members'}</div>
        </section>
      </div>
      {pinned && <div className="feed" style={{ maxWidth: 'none' }}><div className="section-title">Pinned</div><PostCard post={pinned} /></div>}
      {leaving && <Confirm title={`Leave ${c.name}?`} body="You lose access to its chat, tasks and documents. You can ask to join again later." action="Leave" danger
        onYes={() => { const r = s.leaveCommunity(c.id); toast(r.ok ? `You left ${c.name}` : r.error, r.ok ? 'ok' : 'bad') }} onClose={() => setLeaving(false)} />}
    </div>
  )
}

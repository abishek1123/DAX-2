import { Award, CalendarDays, Check, CheckSquare, ChevronRight, Compass, Sparkles, UserCog, Users, X } from 'lucide-react'
import { useMemo } from 'react'
import { levelOf, pointsOf, useMe, useStore } from '../core/store'
import type { ID } from '../core/types'
import { dueLabel, eventWhen } from '../core/util'
import { CBadge, toast } from '../shared/ui'
import { Feed } from './Posts'

export function useMyCommunityIds(): ID[] {
  const memberships = useStore((s) => s.memberships)
  const meId = useStore((s) => s.meId)
  return useMemo(() => memberships.filter((m) => m.userId === meId).map((m) => m.communityId), [memberships, meId])
}

export function Home() {
  const me = useMe()
  const ids = useMyCommunityIds()
  const tasks = useStore((s) => s.tasks)
  const events = useStore((s) => s.events)
  const communities = useStore((s) => s.communities)
  const friendRequests = useStore((s) => s.friendRequests)
  const joinRequests = useStore((s) => s.joinRequests)
  const go = useStore((s) => s.go)
  const welcomeDismissed = useStore((s) => s.welcomeDismissed)
  const awards = useStore((s) => s.awards)
  const pts = useMemo(() => (me ? pointsOf({ awards } as Parameters<typeof pointsOf>[0], me.id) : 0), [awards, me])
  const lvl = levelOf(pts)

  const myTasks = useMemo(() => tasks.filter((t) => me && t.assigneeIds.includes(me.id) && t.status !== 'done')
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')), [tasks, me])
  const upcoming = useMemo(() => events.filter((e) => ids.includes(e.communityId) && e.start > Date.now()).sort((a, b) => a.start - b.start).slice(0, 3), [events, ids])
  const myComms = useMemo(() => communities.filter((c) => ids.includes(c.id)), [communities, ids])
  const suggest = useMemo(() => communities.filter((c) => !ids.includes(c.id))
    .map((c) => ({ c, score: c.tags.filter((t) => me?.interests.includes(t)).length }))
    .sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name)).slice(0, 3).map((x) => x.c), [communities, ids, me])
  const incoming = friendRequests.filter((r) => r.to === me?.id).length
  const pending = joinRequests.filter((r) => r.userId === me?.id)
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const cname = (id: ID) => communities.find((c) => c.id === id)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{greet}, {me?.nickname}</h1>
          <p>{myTasks.length ? `${myTasks.length} open task${myTasks.length === 1 ? '' : 's'} and ${upcoming.length} upcoming event${upcoming.length === 1 ? '' : 's'}.` : 'Nothing assigned to you right now.'}</p>
        </div>
        <button className="points-chip glass" onClick={() => go('mytasks', null)} title="Points from finished tasks">
          <Award size={18} /><strong>{pts}</strong> pts <span className="faint">· Level {lvl.level}</span>
        </button>
      </div>

      {!welcomeDismissed && me && <Welcome joined={myComms.length} profileDone={!!me.bio || me.interests.length > 0} />}

      <div className="cards">
        <section className="card glass">
          <div className="card-head">
            <h3><span className="card-icon"><CheckSquare size={18} /></span> My tasks</h3>
            <button className="btn sm ghost" onClick={() => go('mytasks', null)}>All <ChevronRight size={14} /></button>
          </div>
          <div className="list">
            {myTasks.slice(0, 4).map((t) => {
              const d = dueLabel(t.due)
              const c = cname(t.communityId)
              return (
                <button key={t.id} className="li" onClick={() => go('c:tasks', t.communityId)}>
                  <span className={'prio ' + t.priority} />
                  <div className="grow"><div className="li-title">{t.title}</div><div className="li-sub">{c?.name}</div></div>
                  {d && <span className={'tag ' + d.tone}>{d.text}</span>}
                </button>
              )
            })}
            {myTasks.length === 0 && <div className="faint">You are free. Nice.</div>}
          </div>
        </section>

        <section className="card glass">
          <div className="card-head">
            <h3><span className="card-icon"><CalendarDays size={18} /></span> Coming up</h3>
          </div>
          <div className="list">
            {upcoming.map((e) => {
              const c = cname(e.communityId)
              return (
                <button key={e.id} className="li" onClick={() => go('c:events', e.communityId)}>
                  {c && <CBadge c={c} size={30} />}
                  <div className="grow"><div className="li-title">{e.title}</div><div className="li-sub">{eventWhen(e.start)} · {e.place}</div></div>
                  {me && e.going.includes(me.id) && <span className="tag ok">Going</span>}
                </button>
              )
            })}
            {upcoming.length === 0 && <div className="faint">No events planned in your communities.</div>}
          </div>
        </section>

        <section className="card glass">
          <div className="card-head">
            <h3><span className="card-icon"><Users size={18} /></span> My communities</h3>
            <span className="faint">{myComms.length}</span>
          </div>
          <div className="list">
            {myComms.slice(0, 4).map((c) => (
              <button key={c.id} className="li" onClick={() => go('c:about', c.id)}>
                <CBadge c={c} size={30} />
                <div className="grow"><div className="li-title">{c.name}</div><div className="li-sub">{c.tagline}</div></div>
              </button>
            ))}
            {pending.map((r) => <div key={r.id} className="li"><span className="tag warn">Waiting</span><div className="li-title grow">{cname(r.communityId)?.name}</div></div>)}
            {myComms.length === 0 && pending.length === 0 && <div className="faint">You have not joined anything yet.</div>}
            {myComms.length > 4 && <div className="faint">and {myComms.length - 4} more in the sidebar</div>}
          </div>
        </section>

        <section className="card glass">
          <div className="card-head">
            <h3><span className="card-icon"><Compass size={18} /></span> Find your people</h3>
          </div>
          <p className="muted">Clubs that match what you like. Or start a hangout with friends.</p>
          <div className="list">
            {suggest.map((c) => {
              const requested = joinRequests.some((r) => r.communityId === c.id && r.userId === me?.id)
              return (
                <div key={c.id} className="li">
                  <CBadge c={c} size={30} />
                  <div className="grow"><div className="li-title">{c.name}</div><div className="li-sub">{c.tagline}</div></div>
                  <button className="btn sm" disabled={requested} onClick={() => {
                    const r = useStore.getState().joinCommunity(c.id)
                    toast(r === 'joined' ? `You joined ${c.name}` : `Request sent to ${c.name}'s heads`)
                  }}>{requested ? 'Requested' : c.joinPolicy === 'open' ? 'Join' : 'Ask'}</button>
                </div>
              )
            })}
          </div>
          <div className="row wrap">
            <button className="btn primary sm" onClick={() => go('discover', null)}>Discover communities</button>
            <button className="btn sm" onClick={() => go('friends', null)}>Friends{incoming ? ` · ${incoming} request${incoming > 1 ? 's' : ''}` : ''}</button>
          </div>
        </section>
      </div>

      <div className="spread" style={{ marginTop: 8 }}>
        <h2>From your communities</h2>
      </div>
      {ids.length ? <Feed communityIds={ids} showCommunity /> : <div className="glass card"><p className="muted">Join a community to see posts here.</p></div>}
    </div>
  )
}

function Welcome({ joined, profileDone }: { joined: number; profileDone: boolean }) {
  const go = useStore((s) => s.go)
  const dismiss = useStore((s) => s.dismissWelcome)
  const steps = [
    { done: profileDone, icon: <UserCog size={18} />, title: 'Set up your profile', text: 'Pick what you like and choose who sees your real name.', act: 'Open profile', on: () => go('profile', null) },
    { done: joined > 0, icon: <Compass size={18} />, title: 'Join your clubs', text: 'Browse clubs and communities. A blue tick means a college verified it.', act: 'Discover', on: () => go('discover', null) },
    { done: false, icon: <CheckSquare size={18} />, title: 'Spin your task wheel', text: 'Swipe through what is on your plate and hand in work for points.', act: 'My tasks', on: () => go('mytasks', null) },
    { done: false, icon: <Users size={18} />, title: 'Start something', text: 'Run a club? Create it and ask us to verify it with your college.', act: 'Create', on: () => go('discover', null) },
  ]
  return (
    <section className="welcome glass" id="welcome">
      <div className="spread">
        <div className="row"><span className="card-icon"><Sparkles size={18} /></span><div><h2 style={{ margin: 0 }}>Welcome to dax</h2><div className="faint">Four quick ways to get going. Everything is in the left sidebar too.</div></div></div>
        <button className="icon-btn sm" onClick={dismiss} aria-label="Hide the welcome guide"><X size={16} /></button>
      </div>
      <div className="welcome-steps">
        {steps.map((st, i) => (
          <button key={i} className={'welcome-step' + (st.done ? ' done' : '')} onClick={st.on}>
            <span className="ws-num">{st.done ? <Check size={16} /> : i + 1}</span>
            <span className="ws-icon">{st.icon}</span>
            <strong>{st.title}</strong>
            <span className="muted">{st.text}</span>
            <span className="ws-act">{st.act} <ChevronRight size={14} /></span>
          </button>
        ))}
      </div>
    </section>
  )
}

import { Award, CalendarDays, Check, CheckSquare, ChevronRight, Compass, Sparkles, UserCog, Users, X } from 'lucide-react'
import { useMemo } from 'react'
import { levelOf, pointsOf, useMe, useStore } from '../core/store'
import type { ID } from '../core/types'
import { dueLabel, eventWhen } from '../core/util'
import { CBadge } from '../shared/ui'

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
  const go = useStore((s) => s.go)
  const welcomeDismissed = useStore((s) => s.welcomeDismissed)
  const awards = useStore((s) => s.awards)
  const pts = useMemo(() => (me ? pointsOf({ awards } as Parameters<typeof pointsOf>[0], me.id) : 0), [awards, me])
  const lvl = levelOf(pts)

  const myTasks = useMemo(() => tasks.filter((t) => me && t.assigneeIds.includes(me.id) && t.status !== 'done')
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')), [tasks, me])
  const upcoming = useMemo(() => events.filter((e) => ids.includes(e.communityId) && e.start > Date.now()).sort((a, b) => a.start - b.start), [events, ids])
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

      {!welcomeDismissed && me && <Welcome joined={ids.length} profileDone={!!me.bio || me.interests.length > 0} />}

      <section className="hrow-block" id="home-tasks">
        <div className="hrow-head">
          <h2><CheckSquare size={20} /> My tasks</h2>
          <button className="btn sm ghost" onClick={() => go('mytasks', null)}>All <ChevronRight size={14} /></button>
        </div>
        <div className="hrow scroll">
          {myTasks.map((t) => {
            const d = dueLabel(t.due)
            const c = cname(t.communityId)
            return (
              <button key={t.id} className="hcard glass" onClick={() => go('c:tasks', t.communityId)}>
                <div className="row" style={{ gap: 8 }}>
                  {c && <CBadge c={c} size={26} />}
                  <span className="faint clip grow">{c?.name}</span>
                  <span className={'prio ' + t.priority} />
                </div>
                <div className="hcard-title">{t.title}</div>
                <div className="row wrap" style={{ gap: 6, marginTop: 'auto' }}>
                  {d && <span className={'tag ' + d.tone}>{d.text}</span>}
                  <span className="tag pts"><Award size={12} />{t.points}</span>
                </div>
              </button>
            )
          })}
          {myTasks.length === 0 && <div className="hcard glass empty">You are free. Nice.</div>}
        </div>
      </section>

      <section className="hrow-block" id="home-events">
        <div className="hrow-head">
          <h2><CalendarDays size={20} /> Coming up</h2>
        </div>
        <div className="hrow scroll">
          {upcoming.map((e) => {
            const c = cname(e.communityId)
            return (
              <button key={e.id} className="hcard glass" onClick={() => go('c:events', e.communityId)}>
                <div className="row" style={{ gap: 8 }}>
                  {c && <CBadge c={c} size={26} />}
                  <span className="faint clip grow">{c?.name}</span>
                  {me && e.going.includes(me.id) && <span className="tag ok">Going</span>}
                </div>
                <div className="hcard-title">{e.title}</div>
                <div className="faint" style={{ marginTop: 'auto' }}>{eventWhen(e.start)}<br />{e.place}</div>
              </button>
            )
          })}
          {upcoming.length === 0 && <div className="hcard glass empty">No events planned in your communities.</div>}
        </div>
      </section>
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
    { done: false, icon: <Users size={18} />, title: 'Start something', text: 'Run a club? Create it and ask us to verify it with your college.', act: 'Create', on: () => window.dispatchEvent(new Event('dax:create')) },
  ]
  return (
    <section className="welcome glass" id="welcome">
      <div className="spread">
        <div className="row"><span className="card-icon"><Sparkles size={18} /></span><h2 style={{ margin: 0 }}>Welcome to dax</h2></div>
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

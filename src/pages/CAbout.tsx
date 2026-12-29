import { Activity, CalendarDays, CheckSquare, Copy, Crown, Layers, LogOut, Trophy, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DomainBar, Name, UserAvatar, VerifyBadge } from '../app/common'
import { REMOTE } from '../core/backend'
import { can, levelOf, roleOf, useCommunity, useStore } from '../core/store'
import type { ID } from '../core/types'
import { dueLabel, eventWhen } from '../core/util'
import { Confirm, toast } from '../shared/ui'
import { EditMyAnswers } from './JoinForm'
import { wallpaperCss } from '../shared/wallpaper'
import { STATUSES, TaskModal } from './Tasks'

/** Club (or domain) overview: what is moving, who is leading, who is on top. */
export function CAbout() {
  const c = useCommunity()
  const s = useStore()
  const [leaving, setLeaving] = useState(false)
  const [task, setTask] = useState<ID | null>(null)
  const [profile, setProfile] = useState(false)
  const meId = s.meId!
  const domainId = s.domainId
  const domain = c?.domains.find((d) => d.id === domainId) ?? null

  const data = useMemo(() => {
    if (!c) return null
    const allMembers = s.memberships.filter((m) => m.communityId === c.id)
    const members = domain ? allMembers.filter((m) => m.domainIds.includes(domain.id)) : allMembers
    const tasks = s.tasks.filter((t) => t.communityId === c.id && (!domain || t.domainId === domain.id))
    const taskIds = new Set(tasks.map((t) => t.id))
    const pts = new Map<ID, number>()
    // with the backend the server keeps each member's club total; per-domain totals come from loaded awards
    if (REMOTE && !domain) for (const m of allMembers) { if (m.points) pts.set(m.userId, m.points) }
    else for (const a of s.awards) if (a.communityId === c.id && (!domain || taskIds.has(a.taskId))) pts.set(a.userId, (pts.get(a.userId) ?? 0) + a.points)
    const rank = (roleId: ID) => c.roles.find((r) => r.id === roleId)?.rank ?? 99
    return {
      allMembers,
      members,
      active: tasks.filter((t) => t.status === 'doing' || t.status === 'review').length,
      // what is moving first, then what is lined up next
      ongoing: tasks.filter((t) => t.status !== 'done').sort((a, b) => Number(a.status === 'todo') - Number(b.status === 'todo') || (a.due ?? '9999').localeCompare(b.due ?? '9999')),
      todo: tasks.filter((t) => t.status === 'todo').length,
      done: tasks.filter((t) => t.status === 'done').length,
      mine: tasks.filter((t) => t.status !== 'done' && t.assigneeIds.includes(meId)).length,
      board: [...pts.entries()].filter(([u]) => allMembers.some((m) => m.userId === u)).map(([userId, p]) => ({ userId, pts: p })).sort((a, b) => b.pts - a.pts).slice(0, 6),
      leads: (domain ? allMembers.filter((m) => rank(m.roleId) <= 1 || m.domainIds.includes(domain.id)) : allMembers).filter((m) => rank(m.roleId) <= 2).sort((a, b) => rank(a.roleId) - rank(b.roleId)).slice(0, 8),
      events: s.events.filter((e) => e.communityId === c.id && e.start > Date.now()).sort((a, b) => a.start - b.start),
      requests: s.joinRequests.filter((r) => r.communityId === c.id && (r.status ?? 'pending') === 'pending').length,
    }
  }, [c, domain, s.memberships, s.tasks, s.awards, s.events, s.joinRequests, meId])
  if (!c || !data) return null
  const role = roleOf(s, c.id, meId)
  const canApprove = can(s, c.id, meId, 'approve_members')
  const canInvite = canApprove
  const go = s.go
  const roleName = (id: ID) => c.roles.find((r) => r.id === data.allMembers.find((m) => m.userId === id)?.roleId)

  return (
    <div className="page overview">
      <section className="ov-hero glass" style={{ ['--wp' as string]: wallpaperCss(c.wallpaper, c.color) }}>
        <div className="ov-hero-text">
          <h1>{domain ? domain.name : c.name}</h1>
          <p>{domain ? domain.description || `The ${domain.name} team in ${c.name}.` : `${c.tagline} ${c.description}`}</p>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <VerifyBadge c={c} compact={false} />
            <span className="tag accent">{role?.name}</span>
          </div>
        </div>
        <div className="row wrap ov-actions">
          {canInvite && <button className="btn sm" onClick={() => { go('c:members', c.id); setTimeout(() => document.getElementById('invites')?.scrollIntoView({ behavior: 'smooth' }), 150) }}>
            <Copy size={14} /> Invite people
          </button>}
          <button className="btn sm" onClick={() => setLeaving(true)}><LogOut size={14} /> Leave</button>
        </div>
      </section>

      {(c.questions ?? []).length > 0 && !Object.keys(s.memberships.find((m) => m.communityId === c.id && m.userId === meId)?.answers ?? {}).length && (
        <div className="profile-nudge glass" id="profile-nudge">
          <div className="grow"><strong>Fill in your {c.name} profile</strong><div className="faint">{c.questions!.length} quick questions the heads ask everyone. Only they can see your answers.</div></div>
          <button className="btn sm primary" onClick={() => setProfile(true)}>Fill in</button>
        </div>
      )}
      <DomainBar />

      <div className="stat-row">
        <button className="stat glass" onClick={() => s.go('c:tasks')}><Activity size={18} /><strong>{data.active}</strong><span>in progress</span></button>
        <button className="stat glass" onClick={() => s.go('c:tasks')}><CheckSquare size={18} /><strong>{data.todo}</strong><span>to do</span></button>
        <button className="stat glass" onClick={() => s.go('c:tasks')}><Trophy size={18} /><strong>{data.done}</strong><span>done</span></button>
        <button className="stat glass" onClick={() => s.go('c:members')}><Users size={18} /><strong>{data.members.length}</strong><span>{domain ? 'in this domain' : 'members'}</span></button>
        <button className="stat glass" onClick={() => s.go('c:events')}><CalendarDays size={18} /><strong>{data.events.length}</strong><span>upcoming</span></button>
      </div>

      <section className="hrow-block" id="ongoing">
        <div className="hrow-head">
          <h2><Activity size={20} /> Ongoing work</h2>
          <button className="btn sm" onClick={() => s.go('c:tasks')}>All tasks{data.mine ? ` · ${data.mine} yours` : ''}</button>
        </div>
        <div className="hrow scroll">
          {data.ongoing.map((t) => {
            const st = STATUSES.find((x) => x.key === t.status)!
            const d = dueLabel(t.due)
            const done = t.checklist.filter((x) => x.done).length
            const dom = c.domains.find((x) => x.id === t.domainId)
            return (
              <button key={t.id} className="hcard glass" onClick={() => setTask(t.id)} style={dom ? { boxShadow: `inset 3px 0 0 ${dom.color}` } : undefined}>
                <div className="row" style={{ gap: 8 }}>
                  <span className="tag" style={{ color: st.color }}>{st.label}</span>
                  {!domain && dom && <span className="faint clip">{dom.name}</span>}
                  <span className="grow" />
                  {d && <span className={'tag ' + d.tone}>{d.text}</span>}
                </div>
                <div className="hcard-title">{t.title}</div>
                {t.checklist.length > 0 && <div className="progress"><i style={{ width: `${(done / t.checklist.length) * 100}%` }} /></div>}
                <div className="row" style={{ marginTop: 'auto' }}>
                  <div className="avstack">{t.assigneeIds.slice(0, 4).map((a) => <UserAvatar key={a} id={a} size={26} />)}</div>
                  <span className="grow" />
                  <span className="tag pts">{t.points} pts</span>
                </div>
              </button>
            )
          })}
          {data.ongoing.length === 0 && <div className="hcard glass empty">No open tasks right now.</div>}
        </div>
      </section>

      <div className="cards">
        <section className="card glass" id="leaderboard">
          <div className="card-head"><h3><Trophy size={17} /> Leaderboard</h3><span className="faint">{domain ? domain.name : 'all domains'}</span></div>
          <div className="list">
            {data.board.map((b, i) => (
              <div key={b.userId} className="li">
                <span className={'rank r' + (i + 1)}>{i + 1}</span>
                <UserAvatar id={b.userId} size={30} />
                <div className="grow"><div className="li-title"><Name id={b.userId} cid={c.id} showReal={false} /></div><div className="li-sub">Level {levelOf(b.pts).level}</div></div>
                <span className="tag pts">{b.pts} pts</span>
              </div>
            ))}
            {data.board.length === 0 && <div className="faint">Finish a task to get on the board.</div>}
          </div>
        </section>
        <section className="card glass">
          <div className="card-head"><h3><Crown size={17} /> {domain ? 'Leads and team' : 'Heads and core'}</h3><span className="faint">{data.members.length} {domain ? 'in domain' : 'members'}</span></div>
          <div className="list">
            {data.leads.map((m) => {
              const r = roleName(m.userId)
              return (
                <div key={m.userId} className="li">
                  <UserAvatar id={m.userId} size={30} />
                  <div className="grow li-title"><Name id={m.userId} cid={c.id} showReal={false} /></div>
                  {r && <span className="tag" style={{ color: r.color }}>{r.name}</span>}
                </div>
              )
            })}
          </div>
          {canApprove && data.requests > 0 && <button className="btn sm primary" onClick={() => s.go('c:members')}><UserPlus size={14} /> {data.requests} join request{data.requests > 1 ? 's' : ''} waiting</button>}
        </section>
        <section className="card glass">
          <div className="card-head"><h3><CalendarDays size={17} /> Next up</h3></div>
          <div className="list">
            {data.events.slice(0, 4).map((e) => <button key={e.id} className="li" onClick={() => s.go('c:events')}><div className="grow"><div className="li-title">{e.title}</div><div className="li-sub">{eventWhen(e.start)} · {e.place}</div></div><span className="faint nowrap">{e.going.length} going</span></button>)}
            {data.events.length === 0 && <div className="faint">No events planned.</div>}
          </div>
        </section>
        {!domain && c.domains.length > 0 && (
          <section className="card glass">
            <div className="card-head"><h3><Layers size={17} /> Domains</h3><span className="faint">{c.domains.length}</span></div>
            <div className="list">
              {c.domains.map((d) => {
                const open = s.tasks.filter((t) => t.communityId === c.id && t.domainId === d.id && t.status !== 'done').length
                return (
                  <button key={d.id} className="li" onClick={() => s.setDomain(d.id)}>
                    <span className="dot" style={{ background: d.color, width: 10, height: 10 }} />
                    <div className="grow"><div className="li-title">{d.name}</div><div className="li-sub">{open} open task{open === 1 ? '' : 's'} · {data.allMembers.filter((m) => m.domainIds.includes(d.id)).length} people</div></div>
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>
      {profile && <EditMyAnswers c={c} onClose={() => setProfile(false)} />}
      {task && <TaskModal taskId={task} onClose={() => setTask(null)} />}
      {leaving && <Confirm title={`Leave ${c.name}?`} body="You lose access to its chat, tasks and documents. You can ask to join again later." action="Leave" danger
        onYes={() => { const r = s.leaveCommunity(c.id); toast(r.ok ? `You left ${c.name}` : r.error, r.ok ? 'ok' : 'bad') }} onClose={() => setLeaving(false)} />}
    </div>
  )
}

import { Award, Dices, Hand } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { UserAvatar } from '../app/common'
import { levelOf, pointsOf, useMe, useStore } from '../core/store'
import type { Community, ID, Task } from '../core/types'
import { dueLabel } from '../core/util'
import { CBadge, Empty } from '../shared/ui'
import { Wheel, type WheelControl } from '../shared/Wheel'
import { STATUSES, TaskModal } from './Tasks'

function TaskFace({ t, communities }: { t: Task; communities: Community[] }) {
  const c = communities.find((x) => x.id === t.communityId)
  const dom = c?.domains.find((x) => x.id === t.domainId)
  const due = dueLabel(t.due)
  const st = STATUSES.find((x) => x.key === t.status)!
  const done = t.checklist.filter((x) => x.done).length
  return (
    <>
      <div className="wc-top">
        {c && <CBadge c={c} size={26} />}
        <span className="clip faint">{c?.name}</span>
        <span className="tag pts"><Award size={12} />{t.points}</span>
      </div>
      <div className="wc-title">{t.title}</div>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="tag" style={{ color: st.color }}>{st.label}</span>
        {dom && <span className="tag" style={{ color: dom.color }}>{dom.name}</span>}
        {due && t.status !== 'done' && <span className={'tag ' + due.tone}>{due.text}</span>}
      </div>
      <div className="wc-foot">
        {t.checklist.length > 0
          ? <div className="progress grow"><i style={{ width: `${(done / t.checklist.length) * 100}%` }} /></div>
          : <div className="grow" />}
        <div className="avstack">{t.assigneeIds.slice(0, 3).map((a) => <UserAvatar key={a} id={a} size={22} />)}</div>
      </div>
    </>
  )
}

type Filter = 'open' | 'review' | 'done'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'open', label: 'To do' },
  { key: 'review', label: 'In review' },
  { key: 'done', label: 'Done' },
]

const DAY = 86400000
/** Weighted random pick: the closer (or more overdue) a task's deadline, the likelier it comes up. */
export function pickTask(list: Task[], rnd = Math.random): number {
  if (list.length === 0) return -1
  const today = new Date(new Date().toDateString()).getTime()
  const w = list.map((t) => {
    if (!t.due) return 0.15
    const days = (new Date(t.due + 'T00:00:00').getTime() - today) / DAY
    return days <= 0 ? 8 : 4 / Math.pow(days + 1, 1.3)
  })
  // the soonest deadline always gets the biggest share
  const soonest = w.indexOf(Math.max(...w))
  w[soonest] = w[soonest]! * 2
  let r = rnd() * w.reduce((a, b) => a + b, 0)
  for (let i = 0; i < w.length; i++) { r -= w[i]!; if (r <= 0) return i }
  return soonest
}

export function MyTasks() {
  const me = useMe()
  const tasks = useStore((s) => s.tasks)
  const communities = useStore((s) => s.communities)
  const awards = useStore((s) => s.awards)
  const [filter, setFilter] = useState<Filter>('open')
  const [open, setOpen] = useState<ID | null>(null)
  const [rolling, setRolling] = useState(false)
  const control = useRef<WheelControl | null>(null)

  const mine = useMemo(() => tasks.filter((t) => me && t.assigneeIds.includes(me.id)), [tasks, me])
  const groups = useMemo(() => {
    const byDue = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999')
    return {
      open: mine.filter((t) => t.status === 'todo' || t.status === 'doing').sort(byDue),
      review: mine.filter((t) => t.status === 'review').sort(byDue),
      done: mine.filter((t) => t.status === 'done').sort(byDue),
    }
  }, [mine])
  const list = groups[filter]
  const pts = useMemo(() => (me ? pointsOf({ awards } as Parameters<typeof pointsOf>[0], me.id) : 0), [awards, me])
  const lvl = levelOf(pts)
  const open$ = groups.open.reduce((n, t) => n + t.points, 0)

  const random = () => {
    const i = pickTask(list)
    if (i < 0 || !control.current) return
    setRolling(true)
    control.current.spinTo(i, 2)
  }

  return (
    <div className="page mytasks">
      <section className="mt-hero">
        <div className="mt-hero-text">
          <h1>My tasks</h1>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <div className="tabs glass" role="tablist" style={{ display: 'inline-flex' }}>
              {FILTERS.map((f) => (
                <button key={f.key} role="tab" aria-selected={filter === f.key} className={'tab' + (filter === f.key ? ' on' : '')} onClick={() => setFilter(f.key)}>
                  {f.label} <span className="n">{groups[f.key].length}</span>
                </button>
              ))}
            </div>
            {list.length > 1 && (
              <button className="btn primary" id="random-task" onClick={random} disabled={rolling} title="Spins the wheel. Tasks due soonest are the most likely to come up.">
                <Dices size={17} /> {rolling ? 'Rolling…' : 'Random task'}
              </button>
            )}
          </div>
        </div>
        <div className="mt-score glass" id="my-points">
          <div className="score-ring" style={{ ['--p' as string]: `${lvl.into}%` }}>
            <div><strong>{lvl.level}</strong><span>level</span></div>
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <div className="row" style={{ gap: 6 }}><Award size={18} style={{ color: 'var(--warn)' }} /><strong style={{ fontSize: 22 }}>{pts}</strong><span className="faint">points</span></div>
            <div className="faint">{lvl.next - lvl.into} to level {lvl.level + 1}</div>
            <div className="faint">{open$} more waiting in your open tasks</div>
          </div>
        </div>
      </section>

      {list.length === 0 ? (
        <div className="glass"><Empty icon={<Hand size={28} />} title={filter === 'open' ? 'Nothing to do' : filter === 'review' ? 'Nothing waiting for review' : 'Nothing finished yet'} /></div>
      ) : (
        <Wheel
          key={filter + list.length}
          id="task-wheel"
          label="Your tasks"
          count={list.length}
          control={control}
          onIndex={() => {}}
          onOpen={(i) => setOpen(list[i]!.id)}
          onSettle={(i) => { setRolling(false); setOpen(list[i]!.id) }}
          cardStyle={(i) => ({ ['--cc' as string]: communities.find((x) => x.id === list[i]!.communityId)?.color ?? 'var(--accent)' })}
          render={(i) => <TaskFace t={list[i]!} communities={communities} />}
        />
      )}
      {open && <TaskModal taskId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

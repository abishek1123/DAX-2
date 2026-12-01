import { Award, FileUp, Hand, Volume2, VolumeX } from 'lucide-react'
import { useMemo, useState } from 'react'
import { UserAvatar } from '../app/common'
import { usePrefs } from '../core/prefs'
import { levelOf, pointsOf, useMe, useStore } from '../core/store'
import type { Community, ID, Task } from '../core/types'
import { dueLabel } from '../core/util'
import { CBadge, Empty } from '../shared/ui'
import { Wheel } from '../shared/Wheel'
import { STATUSES, TaskModal } from './Tasks'

type WheelProps = { tasks: Task[]; communities: Community[]; onIndex: (i: number) => void; onOpen: (id: ID) => void }

function TaskWheel({ tasks, communities, onIndex, onOpen }: WheelProps) {
  return (
    <Wheel
      id="task-wheel"
      label="Your tasks. Swipe or use the arrow keys to roll, Enter to open."
      count={tasks.length}
      onIndex={onIndex}
      onOpen={(i) => onOpen(tasks[i]!.id)}
      cardStyle={(i) => ({ ['--cc' as string]: communities.find((x) => x.id === tasks[i]!.communityId)?.color ?? 'var(--accent)' })}
      render={(i) => {
        const t = tasks[i]!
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
      }}
    />
  )
}

/* ---------- page ---------- */

type Filter = 'open' | 'review' | 'done'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'open', label: 'To do' },
  { key: 'review', label: 'In review' },
  { key: 'done', label: 'Done' },
]

export function MyTasks() {
  const me = useMe()
  const tasks = useStore((s) => s.tasks)
  const communities = useStore((s) => s.communities)
  const awards = useStore((s) => s.awards)
  const sound = usePrefs((p) => p.sound)
  const setSound = usePrefs((p) => p.setSound)
  const [filter, setFilter] = useState<Filter>('open')
  const [sel, setSel] = useState(0)
  const [open, setOpen] = useState<ID | null>(null)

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
  const cur = list[Math.min(sel, list.length - 1)]
  const curC = cur && communities.find((c) => c.id === cur.communityId)
  const pending = cur?.submissions.some((x) => x.status === 'pending' && x.userId === me?.id)

  return (
    <div className="page mytasks">
      <section className="mt-hero">
        <div className="mt-hero-text">
          <h1>My tasks</h1>
          <p className="muted">Swipe the wheel to roll through what is on your plate. Tap the front card to open it.</p>
          <div className="tabs glass" role="tablist" style={{ display: 'inline-flex', marginTop: 6 }}>
            {FILTERS.map((f) => (
              <button key={f.key} role="tab" aria-selected={filter === f.key} className={'tab' + (filter === f.key ? ' on' : '')} onClick={() => { setFilter(f.key); setSel(0) }}>
                {f.label} <span className="n">{groups[f.key].length}</span>
              </button>
            ))}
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
        <div className="glass"><Empty icon={<Hand size={28} />} title={filter === 'open' ? 'Nothing to do' : filter === 'review' ? 'Nothing waiting for review' : 'Nothing finished yet'}>
          {filter === 'open' ? 'When a head assigns you something it lands on this wheel.' : 'Hand in work from a task to see it here.'}
        </Empty></div>
      ) : (
        <>
          <TaskWheel key={filter + list.length} tasks={list} communities={communities} onIndex={setSel} onOpen={setOpen} />
          <div className="wheel-hint faint">
            <span>Swipe or drag sideways, scroll, or use ← → keys</span>
            <span className="dots" aria-hidden>{list.map((t, i) => <i key={t.id} className={i === sel ? 'on' : ''} />)}</span>
            <button className="btn sm ghost" onClick={() => setSound(!sound)} aria-pressed={sound} id="wheel-sound">
              {sound ? <Volume2 size={15} /> : <VolumeX size={15} />} Tick sound {sound ? 'on' : 'off'}
            </button>
          </div>
          {cur && (
            <section className="glass mt-detail" aria-live="polite">
              {curC && <CBadge c={curC} size={44} />}
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="faint">{curC?.name} · {sel + 1} of {list.length}</div>
                <h2 style={{ margin: '2px 0 4px' }}>{cur.title}</h2>
                <div className="muted clip2">{cur.description || 'No details yet.'}</div>
              </div>
              <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
                <span className="tag pts"><Award size={12} /> {cur.points} pts</span>
                {pending && <span className="tag warn">Waiting for review</span>}
                <button className="btn" onClick={() => setOpen(cur.id)}>Open</button>
                {cur.status !== 'done' && !pending && <button className="btn primary" id="wheel-submit" onClick={() => setOpen(cur.id)}><FileUp size={16} /> Hand in work</button>}
              </div>
            </section>
          )}
        </>
      )}
      {open && <TaskModal taskId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

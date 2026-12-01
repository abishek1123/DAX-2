import { CheckSquare, Lock, MessageCircle, Plus, Send, Trash2 } from 'lucide-react'
import { useMemo, useState, type DragEvent } from 'react'
import { Name, UserAvatar } from '../app/common'
import { can, useCommunity, useStore } from '../core/store'
import type { ID, Priority, Task, TaskStatus } from '../core/types'
import { dueLabel, timeAgo } from '../core/util'
import { CBadge, Confirm, Empty, Modal, toast } from '../shared/ui'

export const STATUSES: { key: TaskStatus; label: string; color: string }[] = [
  { key: 'todo', label: 'To do', color: 'var(--ink-3)' },
  { key: 'doing', label: 'In progress', color: 'var(--accent-2)' },
  { key: 'review', label: 'Review', color: 'var(--warn)' },
  { key: 'done', label: 'Done', color: 'var(--ok)' },
]
const PRIOS: Priority[] = ['high', 'medium', 'low']

function canEditTask(s: ReturnType<typeof useStore.getState>, t: Task) {
  return t.assigneeIds.includes(s.meId!) || t.createdBy === s.meId || can(s, t.communityId, s.meId, 'manage_tasks')
}

export function TaskCard({ t, onOpen, draggable, showCommunity }: { t: Task; onOpen: () => void; draggable?: boolean; showCommunity?: boolean }) {
  const d = dueLabel(t.due)
  const c = useStore((s) => s.communities.find((x) => x.id === t.communityId))
  const done = t.checklist.filter((x) => x.done).length
  const [dragging, setDragging] = useState(false)
  return (
    <button
      className={'task' + (dragging ? ' dragging' : '')}
      onClick={onOpen}
      draggable={draggable}
      onDragStart={(e) => { e.dataTransfer.setData('text/task', t.id); e.dataTransfer.effectAllowed = 'move'; setDragging(true) }}
      onDragEnd={() => setDragging(false)}
      style={{ cursor: draggable ? 'grab' : 'pointer' }}
    >
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className={'prio ' + t.priority} title={t.priority + ' priority'} />
        {showCommunity && c && <span className="tag"><CBadge c={c} size={14} /> {c.name}</span>}
        {t.labels.map((l) => <span key={l} className="tag">{l}</span>)}
      </div>
      <div className="task-title">{t.title}</div>
      {t.checklist.length > 0 && (
        <div className="row" style={{ gap: 8 }}>
          <div className="progress grow"><i style={{ width: `${(done / t.checklist.length) * 100}%` }} /></div>
          <span className="faint">{done}/{t.checklist.length}</span>
        </div>
      )}
      <div className="spread">
        <div className="avstack">{t.assigneeIds.slice(0, 3).map((a) => <UserAvatar key={a} id={a} size={24} />)}</div>
        <div className="row" style={{ gap: 6 }}>
          {t.comments.length > 0 && <span className="faint row" style={{ gap: 3 }}><MessageCircle size={13} />{t.comments.length}</span>}
          {d && t.status !== 'done' && <span className={'tag ' + d.tone}>{d.text}</span>}
        </div>
      </div>
    </button>
  )
}

export function TaskModal({ taskId, onClose }: { taskId: ID; onClose: () => void }) {
  const s = useStore()
  const t = s.tasks.find((x) => x.id === taskId)
  const [comment, setComment] = useState('')
  const [item, setItem] = useState('')
  const [confirm, setConfirm] = useState(false)
  if (!t) return null
  const editable = canEditTask(s, t)
  const canAssign = can(s, t.communityId, s.meId, 'assign_tasks')
  const canDelete = t.createdBy === s.meId || can(s, t.communityId, s.meId, 'manage_tasks')
  const members = s.memberships.filter((m) => m.communityId === t.communityId)
  const c = s.communities.find((x) => x.id === t.communityId)

  return (
    <Modal wide title={editable ? 'Task' : <span className="row"><Lock size={16} /> Task (view only)</span>} onClose={onClose}
      footer={<>
        {canDelete && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => setConfirm(true)}><Trash2 size={16} /> Delete</button>}
        <button className="btn primary" onClick={onClose}>Done</button>
      </>}>
      <input className="input" style={{ fontSize: 18, fontWeight: 700 }} value={t.title} disabled={!editable} aria-label="Task title"
        onChange={(e) => s.updateTask(t.id, { title: e.target.value })} onBlur={(e) => !e.target.value.trim() && s.updateTask(t.id, { title: 'Untitled task' })} />
      <div className="faint">In {c?.name} · created by <Name id={t.createdBy} cid={t.communityId} showReal={false} /> {timeAgo(t.createdAt)}</div>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label className="field"><span>Status</span>
          <select className="select input sm" value={t.status} disabled={!editable} onChange={(e) => s.updateTask(t.id, { status: e.target.value as TaskStatus })}>
            {STATUSES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        </label>
        <label className="field"><span>Priority</span>
          <select className="select input sm" value={t.priority} disabled={!editable} onChange={(e) => s.updateTask(t.id, { priority: e.target.value as Priority })}>
            {PRIOS.map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>)}
          </select>
        </label>
        <label className="field"><span>Due date</span>
          <input type="date" className="input sm" value={t.due ?? ''} disabled={!editable} onChange={(e) => s.updateTask(t.id, { due: e.target.value || null })} />
        </label>
      </div>
      <label className="field"><span>Description</span>
        <textarea className="textarea" value={t.description} disabled={!editable} onChange={(e) => s.updateTask(t.id, { description: e.target.value })} placeholder="Add details, links or context" />
      </label>
      <div className="field">
        <span>Assigned to {!canAssign && <span className="faint">(only people who can assign tasks can change this)</span>}</span>
        <div className="chips">
          {members.map((m) => {
            const on = t.assigneeIds.includes(m.userId)
            if (!canAssign && !on) return null
            return (
              <button key={m.userId} className={'chip' + (on ? ' on' : '')} disabled={!canAssign} aria-pressed={on}
                onClick={() => s.updateTask(t.id, { assigneeIds: on ? t.assigneeIds.filter((a) => a !== m.userId) : [...t.assigneeIds, m.userId] })}>
                <UserAvatar id={m.userId} size={20} /> {m.alias}
              </button>
            )
          })}
          {t.assigneeIds.length === 0 && !canAssign && <span className="faint">Nobody yet</span>}
        </div>
      </div>
      <div className="field">
        <span>Checklist</span>
        {t.checklist.map((i) => (
          <label key={i.id} className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={i.done} disabled={!editable} onChange={() => s.toggleChecklistItem(t.id, i.id)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
            <span style={{ textDecoration: i.done ? 'line-through' : 'none', color: i.done ? 'var(--ink-3)' : undefined }}>{i.text}</span>
          </label>
        ))}
        {editable && (
          <form className="row" onSubmit={(e) => { e.preventDefault(); s.addChecklistItem(t.id, item); setItem('') }}>
            <input className="input sm grow" value={item} onChange={(e) => setItem(e.target.value)} placeholder="Add a step" aria-label="Add checklist step" />
            <button className="btn sm" type="submit" disabled={!item.trim()}><Plus size={14} /> Add</button>
          </form>
        )}
      </div>
      <div className="field">
        <span>Comments</span>
        {t.comments.map((cm) => (
          <div key={cm.id} className="comment">
            <UserAvatar id={cm.authorId} size={28} />
            <div className="bubble"><strong style={{ fontSize: 13 }}><Name id={cm.authorId} cid={t.communityId} showReal={false} /></strong> <span className="faint">{timeAgo(cm.at)}</span><div>{cm.text}</div></div>
          </div>
        ))}
        <form className="row" onSubmit={(e) => { e.preventDefault(); s.addTaskComment(t.id, comment); setComment('') }}>
          <input className="input sm grow" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" aria-label="Write a task comment" />
          <button className="icon-btn" type="submit" disabled={!comment.trim()} aria-label="Send comment"><Send size={17} /></button>
        </form>
      </div>
      {confirm && <Confirm title="Delete this task?" body={`"${t.title}" will be removed for everyone.`} action="Delete" danger onYes={() => { s.deleteTask(t.id); onClose(); toast('Task deleted') }} onClose={() => setConfirm(false)} />}
    </Modal>
  )
}

export function NewTaskModal({ communityId, onClose, status = 'todo' }: { communityId: ID; onClose: () => void; status?: TaskStatus }) {
  const s = useStore()
  const canAssign = can(s, communityId, s.meId, 'assign_tasks')
  const members = s.memberships.filter((m) => m.communityId === communityId)
  const [f, setF] = useState({ title: '', description: '', priority: 'medium' as Priority, due: '', labels: '', assignees: [s.meId!] })
  const [err, setErr] = useState('')
  const save = () => {
    if (!f.title.trim()) return setErr('Give the task a title.')
    s.addTask({
      communityId, title: f.title, description: f.description, priority: f.priority, due: f.due || null, status,
      labels: f.labels.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4), assigneeIds: f.assignees,
    })
    toast(f.assignees.some((a) => a !== s.meId) ? 'Task created and assigned' : 'Task created')
    onClose()
  }
  return (
    <Modal title="New task" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} id="task-save">Create task</button></>}>
      <label className="field"><span>Title</span><input id="task-title" className="input" autoFocus value={f.title} onChange={(e) => { setF({ ...f, title: e.target.value }); setErr('') }} placeholder="What needs doing?" maxLength={120} /></label>
      <label className="field"><span>Description</span><textarea className="textarea" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Optional details" /></label>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label className="field"><span>Priority</span>
          <select className="select input sm" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>
            {PRIOS.map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>)}
          </select>
        </label>
        <label className="field"><span>Due date</span><input type="date" className="input sm" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
        <label className="field"><span>Labels</span><input className="input sm" value={f.labels} onChange={(e) => setF({ ...f, labels: e.target.value })} placeholder="e.g. Mech, Finance" /></label>
      </div>
      <div className="field">
        <span>Assign to</span>
        {canAssign ? (
          <div className="chips">
            {members.map((m) => {
              const on = f.assignees.includes(m.userId)
              return (
                <button key={m.userId} className={'chip' + (on ? ' on' : '')} aria-pressed={on}
                  onClick={() => setF({ ...f, assignees: on ? f.assignees.filter((a) => a !== m.userId) : [...f.assignees, m.userId] })}>
                  <UserAvatar id={m.userId} size={20} /> {m.alias}
                </button>
              )
            })}
          </div>
        ) : <div className="faint"><Lock size={13} /> Your role can only create tasks for yourself. Ask a head for the "Assign tasks" permission.</div>}
      </div>
      {err && <div className="err">{err}</div>}
    </Modal>
  )
}

export function CTasks() {
  const c = useCommunity()
  const tasks = useStore((s) => s.tasks)
  const meId = useStore((s) => s.meId)!
  const [filter, setFilter] = useState<'all' | 'mine'>('all')
  const [open, setOpen] = useState<ID | null>(null)
  const [creating, setCreating] = useState<TaskStatus | null>(null)
  const [over, setOver] = useState<TaskStatus | null>(null)
  const list = useMemo(() => tasks.filter((t) => t.communityId === c?.id && (filter === 'all' || t.assigneeIds.includes(meId))), [tasks, c?.id, filter, meId])
  if (!c) return null

  const drop = (status: TaskStatus) => (e: DragEvent) => {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData('text/task')
    const t = useStore.getState().tasks.find((x) => x.id === id)
    if (!t || t.status === status) return
    if (!canEditTask(useStore.getState(), t)) return toast('You can only move your own tasks', 'bad')
    useStore.getState().updateTask(id, { status })
    toast(`Moved to ${STATUSES.find((x) => x.key === status)!.label}`)
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Assigned tasks</h1>
          <p>Drag cards between columns, or open one to change it. {list.filter((t) => t.status !== 'done').length} open.</p>
        </div>
        <div className="row wrap">
          <div className="chips">
            <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>Everyone</button>
            <button className={'chip' + (filter === 'mine' ? ' on' : '')} onClick={() => setFilter('mine')}>Assigned to me</button>
          </div>
          <button className="btn primary" onClick={() => setCreating('todo')} id="new-task"><Plus size={16} /> New task</button>
        </div>
      </div>
      <div className="board">
        {STATUSES.map((st) => {
          const col = list.filter((t) => t.status === st.key)
          return (
            <section key={st.key} className={'col glass' + (over === st.key ? ' drop' : '')} aria-label={st.label}
              onDragOver={(e) => { e.preventDefault(); setOver(st.key) }} onDragLeave={() => setOver(null)} onDrop={drop(st.key)}>
              <div className="col-head"><span className="dot" style={{ background: st.color }} />{st.label}<span className="count">{col.length}</span></div>
              {col.map((t) => <TaskCard key={t.id} t={t} draggable onOpen={() => setOpen(t.id)} />)}
              {col.length === 0 && <div className="faint" style={{ textAlign: 'center', padding: '14px 0' }}>Nothing here</div>}
              <button className="btn ghost sm" onClick={() => setCreating(st.key)}><Plus size={14} /> Add</button>
            </section>
          )
        })}
      </div>
      {open && <TaskModal taskId={open} onClose={() => setOpen(null)} />}
      {creating && <NewTaskModal communityId={c.id} status={creating} onClose={() => setCreating(null)} />}
    </div>
  )
}

export function MyTasks() {
  const tasks = useStore((s) => s.tasks)
  const meId = useStore((s) => s.meId)!
  const [open, setOpen] = useState<ID | null>(null)
  const [showDone, setShowDone] = useState(false)
  const mine = useMemo(() => tasks.filter((t) => t.assigneeIds.includes(meId) && (showDone || t.status !== 'done'))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')), [tasks, meId, showDone])
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>My tasks</h1><p>Everything assigned to you, across all your communities, soonest first.</p></div>
        <button className={'chip' + (showDone ? ' on' : '')} onClick={() => setShowDone(!showDone)} aria-pressed={showDone}>Show done</button>
      </div>
      {mine.length === 0 ? <div className="glass"><Empty icon={<CheckSquare size={28} />} title="Nothing assigned to you">When a head assigns you a task it shows up here.</Empty></div> : (
        <div className="board" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', overflow: 'visible' }}>
          {mine.map((t) => <TaskCard key={t.id} t={t} showCommunity onOpen={() => setOpen(t.id)} />)}
        </div>
      )}
      {open && <TaskModal taskId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

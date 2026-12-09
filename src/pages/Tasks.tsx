import { Award as AwardIcon, Check, CheckSquare, Columns3, Disc3, List, Pencil, FileUp, Lock, MessageCircle, Paperclip, Plus, RotateCcw, Send, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { REMOTE } from '../core/backend'
import { usePrefs } from '../core/prefs'
import { useFileUrl } from '../shared/files'
import { DomainBar, Name, UserAvatar } from '../app/common'
import { can, canReview, defaultPoints, useCommunity, useStore } from '../core/store'
import type { Community, FileRef, ID, Priority, Task, TaskStatus } from '../core/types'
import { dueLabel, fmtSize, timeAgo } from '../core/util'
import { CBadge, Confirm, Empty, Modal, toast } from '../shared/ui'
import { Wheel } from '../shared/Wheel'
import { Select } from '../shared/Select'

export const STATUSES: { key: TaskStatus; label: string; color: string }[] = [
  { key: 'todo', label: 'To do', color: 'var(--ink-3)' },
  { key: 'doing', label: 'In progress', color: 'var(--accent-2)' },
  { key: 'review', label: 'Review', color: 'var(--warn)' },
  { key: 'done', label: 'Done', color: 'var(--ok)' },
]
const PRIOS: Priority[] = ['high', 'medium', 'low']
// With the backend files go to storage (10 MB). The offline demo keeps them in the browser, so they stay small.
export const MAX_FILE = REMOTE ? 10 * 1024 * 1024 : 700 * 1024

function canEditTask(s: ReturnType<typeof useStore.getState>, t: Task) {
  return t.assigneeIds.includes(s.meId!) || t.createdBy === s.meId || can(s, t.communityId, s.meId, 'manage_tasks')
}

/** Read picked files into data URLs, skipping anything too big. */
export async function readFiles(list: FileList | File[]): Promise<FileRef[]> {
  const out: FileRef[] = []
  for (const f of Array.from(list)) {
    if (f.size > MAX_FILE) { toast(`${f.name} is over ${fmtSize(MAX_FILE)}.`, 'bad'); continue }
    const content = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f) }).catch(() => '')
    if (content) out.push({ name: f.name, mime: f.type || 'application/octet-stream', size: f.size, content })
  }
  return out
}

export function FileChip({ f, onRemove }: { f: FileRef; onRemove?: () => void }) {
  const url = useFileUrl(f.content, f.name)
  return (
    <span className="file-chip">
      <Paperclip size={13} />
      <a href={url ?? undefined} download={f.name} target="_blank" rel="noreferrer" className="clip" style={{ maxWidth: 220 }}>{f.name}</a>
      <span className="faint">{fmtSize(f.size)}</span>
      {onRemove && <button type="button" className="icon-btn sm" style={{ width: 22, height: 22 }} onClick={onRemove} aria-label={`Remove ${f.name}`}><X size={12} /></button>}
    </span>
  )
}

/** Big card face used on the task wheels. */
export function TaskFace({ t, communities, inClub }: { t: Task; communities: Community[]; inClub?: boolean }) {
  const c = communities.find((x) => x.id === t.communityId)
  const dom = c?.domains.find((x) => x.id === t.domainId)
  const due = dueLabel(t.due)
  const st = STATUSES.find((x) => x.key === t.status)!
  const done = t.checklist.filter((x) => x.done).length
  return (
    <>
      <div className="wc-top">
        {inClub ? <><span className="dot" style={{ background: dom?.color ?? 'var(--ink-3)', width: 10, height: 10 }} /><span className="clip faint">{dom?.name ?? 'Whole club'}</span></>
          : <>{c && <CBadge c={c} size={26} />}<span className="clip faint">{c?.name}</span></>}
        <span className="tag pts"><AwardIcon size={12} />{t.points}</span>
      </div>
      <div className="wc-title">{t.title}</div>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="tag" style={{ color: st.color }}>{st.label}</span>
        {dom && !inClub && <span className="tag" style={{ color: dom.color }}>{dom.name}</span>}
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

export function TaskCard({ t, onOpen, draggable, showCommunity }: { t: Task; onOpen: () => void; draggable?: boolean; showCommunity?: boolean }) {
  const d = dueLabel(t.due)
  const c = useStore((s) => s.communities.find((x) => x.id === t.communityId))
  const filtered = useStore((s) => !!s.domainId)
  const domain = c?.domains.find((x) => x.id === t.domainId)
  const done = t.checklist.filter((x) => x.done).length
  const pending = t.submissions.some((x) => x.status === 'pending')
  const [dragging, setDragging] = useState(false)
  return (
    <button
      className={'task' + (dragging ? ' dragging' : '')}
      onClick={onOpen}
      draggable={draggable}
      onDragStart={(e) => { e.dataTransfer.setData('text/task', t.id); e.dataTransfer.effectAllowed = 'move'; setDragging(true) }}
      onDragEnd={() => setDragging(false)}
      style={{ ['--dc' as string]: domain?.color ?? 'transparent' }}
      title={domain ? `${domain.name}${t.labels.length ? ' · ' + t.labels.join(', ') : ''}` : t.labels.join(', ') || undefined}
    >
      {(showCommunity || (domain && !filtered)) && (
        <div className="task-kicker clip">
          {showCommunity && c ? <><CBadge c={c} size={14} /> {c.name}{domain ? ' · ' + domain.name : ''}</> : domain?.name}
        </div>
      )}
      <div className="task-top">
        <div className="task-title">{t.title}</div>
        <span className="tag pts"><AwardIcon size={12} />{t.points}</span>
      </div>
      {t.checklist.length > 0 && t.status !== 'done' && (
        <div className="row" style={{ gap: 8 }}>
          <div className="progress grow"><i style={{ width: `${(done / t.checklist.length) * 100}%` }} /></div>
          <span className="faint" style={{ fontSize: 12 }}>{done}/{t.checklist.length}</span>
        </div>
      )}
      <div className="task-meta">
        <div className="avstack">{t.assigneeIds.slice(0, 3).map((a) => <UserAvatar key={a} id={a} size={24} />)}</div>
        <span className="grow" />
        {pending && <span className="task-ico warn" title="Submission to review"><FileUp size={14} /></span>}
        {t.comments.length > 0 && <span className="task-ico" title={`${t.comments.length} comments`}><MessageCircle size={14} />{t.comments.length}</span>}
        {d && t.status !== 'done' ? <span className={'task-due ' + d.tone}><span className={'prio ' + t.priority} />{d.text}</span> : <span className={'prio ' + t.priority} title={t.priority + ' priority'} />}
      </div>
    </button>
  )
}

/** Hand in work: a note plus files. */
function SubmitBox({ t }: { t: Task }) {
  const submit = useStore((s) => s.submitTask)
  const [note, setNote] = useState('')
  const [files, setFiles] = useState<FileRef[]>([])
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const add = async (list: FileList | null) => { if (list) { const f = await readFiles(list); setFiles((x) => [...x, ...f].slice(0, 5)) } }
  return (
    <div className={'submit-box' + (over ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}>
      <div className="row"><FileUp size={18} /><strong>Hand in your work</strong><span className="faint">· earns {t.points} points when approved</span></div>
      <textarea className="textarea" id="submit-note" style={{ minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you do? Add links or notes for the reviewer" maxLength={1000} />
      {files.length > 0 && <div className="row wrap">{files.map((f, i) => <FileChip key={i} f={f} onRemove={() => setFiles(files.filter((_, j) => j !== i))} />)}</div>}
      <div className="spread" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn sm" onClick={() => input.current?.click()}><Paperclip size={14} /> Attach files</button>
        <span className="faint">or drop files here, up to {fmtSize(MAX_FILE)} each</span>
        <input ref={input} type="file" multiple hidden id="submit-files" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        <button type="button" className="btn sm primary" id="submit-work" disabled={!note.trim() && files.length === 0} onClick={() => {
          const r = submit(t.id, note, files)
          if (!r.ok) return toast(r.error, 'bad')
          setNote(''); setFiles([])
          toast('Submitted for review')
        }}><Send size={14} /> Submit</button>
      </div>
    </div>
  )
}

function Submissions({ t }: { t: Task }) {
  const s = useStore()
  const [feedback, setFeedback] = useState<Record<string, string>>({})
  if (t.submissions.length === 0) return null
  const reviewer = canReview(s, t, s.meId)
  return (
    <div className="field">
      <span>Submissions</span>
      {[...t.submissions].reverse().map((sub) => (
        <div key={sub.id} className="sub-card">
          <div className="row">
            <UserAvatar id={sub.userId} size={28} />
            <strong><Name id={sub.userId} cid={t.communityId} showReal={false} /></strong>
            <span className="faint">{timeAgo(sub.at)}</span>
            <div className="grow" />
            {sub.status === 'pending' && <span className="tag warn">Waiting for review</span>}
            {sub.status === 'approved' && <span className="tag ok"><Check size={12} /> Approved</span>}
            {sub.status === 'changes' && <span className="tag bad"><RotateCcw size={12} /> Changes asked</span>}
          </div>
          {sub.note && <div style={{ whiteSpace: 'pre-wrap' }}>{sub.note}</div>}
          {sub.files.length > 0 && <div className="row wrap">{sub.files.map((f, i) => <FileChip key={i} f={f} />)}</div>}
          {sub.feedback && <div className="faint">Reviewer: {sub.feedback}</div>}
          {sub.status === 'pending' && reviewer && (
            <div className="row wrap">
              <input className="input sm grow" style={{ minWidth: 180 }} value={feedback[sub.id] ?? ''} onChange={(e) => setFeedback({ ...feedback, [sub.id]: e.target.value })} placeholder="Feedback (optional)" aria-label="Feedback" />
              <button className="btn sm" onClick={() => { s.reviewSubmission(t.id, sub.id, false, feedback[sub.id] ?? ''); toast('Asked for changes') }}><RotateCcw size={14} /> Ask for changes</button>
              <button className="btn sm primary" id="approve-sub" onClick={() => { s.reviewSubmission(t.id, sub.id, true, feedback[sub.id] ?? ''); toast(`Approved. +${t.points} points each to ${t.assigneeIds.length === 1 ? 'the assignee' : 'the assignees'}`) }}><Check size={14} /> Approve</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export function TaskModal({ taskId, onClose }: { taskId: ID; onClose: () => void }) {
  const s = useStore()
  const t = s.tasks.find((x) => x.id === taskId)
  const [comment, setComment] = useState('')
  const [item, setItem] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState('')
  const [editingComment, setEditingComment] = useState<{ id: ID; text: string } | null>(null)
  if (!t) return <Modal title="Task" onClose={onClose}><Empty icon={<CheckSquare size={28} />} title="This task is gone or you can't see it" /></Modal>
  const editable = canEditTask(s, t)
  const canAssign = can(s, t.communityId, s.meId, 'assign_tasks')
  const reviewer = canReview(s, t, s.meId)
  const manager = t.createdBy === s.meId || can(s, t.communityId, s.meId, 'manage_tasks') || reviewer
  const canDelete = t.createdBy === s.meId || can(s, t.communityId, s.meId, 'manage_tasks')
  const members = s.memberships.filter((m) => m.communityId === t.communityId)
  const c = s.communities.find((x) => x.id === t.communityId)
  const assignee = t.assigneeIds.includes(s.meId!)
  const awarded = s.awards.filter((a) => a.taskId === t.id)
  const upd = (patch: Parameters<typeof s.updateTask>[1]) => { const r = s.updateTask(t.id, patch); if (!r.ok) toast(r.error, 'bad') }

  const st = STATUSES.find((x) => x.key === t.status)!
  const due = dueLabel(t.due)
  const dom = c?.domains.find((d) => d.id === t.domainId)

  return (
    <Modal wide title={editing ? 'Edit task' : editable ? 'Task' : <span className="row"><Lock size={16} /> Task</span>} onClose={onClose}
      footer={editing ? <>
        {canDelete && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => setConfirm(true)}><Trash2 size={16} /> Delete</button>}
        <button className="btn primary" id="task-edit-done" onClick={() => setEditing(false)}><Check size={16} /> Done editing</button>
      </> : <>
        {(editable || canAssign) && <button className="btn" id="task-edit" style={{ marginRight: 'auto' }} onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>}
        <button className="btn primary" onClick={onClose}>Close</button>
      </>}>
      {!editing ? (
        <div className="task-view">
          <div className="tv-head">
            <h2 className="tv-title">{t.title}</h2>
            <div className="faint">{c?.name}{dom ? ` · ${dom.name}` : ''} · set by <Name id={t.createdBy} cid={t.communityId} showReal={false} /> {timeAgo(t.createdAt)}</div>
          </div>
          <div className="tv-facts">
            <div className="tv-fact"><span>Status</span><strong style={{ color: st.color }}>{st.label}</strong></div>
            <div className="tv-fact"><span>Deadline</span><strong className={due && t.status !== 'done' ? 'tone-' + due.tone : ''}>{t.due ? new Date(t.due + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : 'No deadline'}</strong>{due && t.status !== 'done' && <em className={'tone-' + due.tone}>{due.text}</em>}</div>
            <div className="tv-fact"><span>Reward</span><strong><AwardIcon size={15} /> {t.points} pts</strong></div>
            <div className="tv-fact"><span>Assigned to</span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {t.assigneeIds.map((a) => <span key={a} className="row" style={{ gap: 5 }}><UserAvatar id={a} size={22} /><Name id={a} cid={t.communityId} showReal={false} /></span>)}
                {t.assigneeIds.length === 0 && <strong className="faint">Nobody yet</strong>}
              </div>
            </div>
          </div>
          {awarded.length > 0 && <div className="okmsg row"><AwardIcon size={16} /> {awarded[0]!.points} points given to {awarded.length === 1 ? 'the assignee' : `${awarded.length} people`}</div>}
          {t.description && <p className="tv-desc">{t.description}</p>}
          {t.checklist.length > 0 && (
            <div className="field">
              <span>Steps · {t.checklist.filter((i) => i.done).length}/{t.checklist.length}</span>
              {t.checklist.map((i) => (
                <label key={i.id} className="row" style={{ gap: 8 }}>
                  <input type="checkbox" checked={i.done} disabled={!editable} onChange={() => s.toggleChecklistItem(t.id, i.id)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
                  <span style={{ textDecoration: i.done ? 'line-through' : 'none', color: i.done ? 'var(--ink-3)' : undefined }}>{i.text}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      ) : <>
      <input className="input" style={{ fontSize: 18, fontWeight: 700 }} value={t.title} disabled={!editable} aria-label="Task title"
        onChange={(e) => upd({ title: e.target.value })} onBlur={(e) => !e.target.value.trim() && upd({ title: 'Untitled task' })} />
      <div className="faint">In {c?.name} · set by <Name id={t.createdBy} cid={t.communityId} showReal={false} /> {timeAgo(t.createdAt)}</div>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        <label className="field"><span>Status</span>
          <Select className="input sm" value={t.status} disabled={!editable} onChange={(e) => upd({ status: e.target.value as TaskStatus })}>
            {STATUSES.map((x) => {
              const off = !manager && (x.key === 'review' || x.key === 'done') && x.key !== t.status
              return <option key={x.key} value={x.key} disabled={off}>{x.label}{off ? (x.key === 'review' ? ' (hand in work below)' : ' (reviewer marks this)') : ''}</option>
            })}
          </Select>
        </label>
        <label className="field"><span>Priority</span>
          <Select className="input sm" value={t.priority} disabled={!editable} onChange={(e) => upd({ priority: e.target.value as Priority })}>
            {PRIOS.map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>)}
          </Select>
        </label>
        <label className="field"><span>Due date</span>
          <input type="date" className="input sm" value={t.due ?? ''} disabled={!editable} onChange={(e) => upd({ due: e.target.value || null })} />
        </label>
        <label className="field"><span>Reward points</span>
          <input type="number" min={0} max={500} step={5} className="input sm" value={t.points} disabled={!canAssign || t.status === 'done'} onChange={(e) => upd({ points: Number(e.target.value) })} aria-label="Reward points" />
        </label>
        {c && c.domains.length > 0 && (
          <label className="field"><span>Domain</span>
            <Select className="input sm" value={t.domainId ?? ''} disabled={!editable} onChange={(e) => upd({ domainId: e.target.value || null })}>
              <option value="">Whole community</option>
              {c.domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </label>
        )}
      </div>
      {awarded.length > 0 && <div className="okmsg row"><AwardIcon size={16} /> {awarded[0]!.points} points given to {awarded.length === 1 ? 'the assignee' : `${awarded.length} people`}</div>}
      <label className="field"><span>Description</span>
        <textarea className="textarea" value={t.description} disabled={!editable} onChange={(e) => upd({ description: e.target.value })} placeholder="Add details, links or context" />
      </label>
      <div className="field">
        <span>Assigned to {!canAssign && <span className="faint">(only people who can assign tasks can change this)</span>}</span>
        <div className="chips">
          {members.map((m) => {
            const on = t.assigneeIds.includes(m.userId)
            if (!canAssign && !on) return null
            return (
              <button key={m.userId} className={'chip' + (on ? ' on' : '')} disabled={!canAssign} aria-pressed={on}
                onClick={() => upd({ assigneeIds: on ? t.assigneeIds.filter((a) => a !== m.userId) : [...t.assigneeIds, m.userId] })}>
                <UserAvatar id={m.userId} size={20} /> {m.alias}
              </button>
            )
          })}
          {t.assigneeIds.length === 0 && !canAssign && <span className="faint">Nobody yet</span>}
        </div>
      </div>
      <div className="field">
        <span>Labels</span>
        <div className="chips">
          {t.labels.map((l) => <span key={l} className="chip on">{l}{manager && <button type="button" className="icon-btn sm" style={{ width: 18, height: 18 }} onClick={() => upd({ labels: t.labels.filter((x) => x !== l) })} aria-label={`Remove label ${l}`}><X size={11} /></button>}</span>)}
          {t.labels.length === 0 && !manager && <span className="faint">None</span>}
          {manager && t.labels.length < 4 && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); const v = label.trim().slice(0, 24); if (v && !t.labels.includes(v)) upd({ labels: [...t.labels, v] }); setLabel('') }}>
              <input className="input sm" style={{ width: 130 }} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Add a label" aria-label="Add label" />
            </form>
          )}
        </div>
      </div>
      <div className="field">
        <span>Checklist</span>
        {t.checklist.map((i) => (
          <label key={i.id} className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={i.done} disabled={!editable} onChange={() => s.toggleChecklistItem(t.id, i.id)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
            <span className="grow" style={{ textDecoration: i.done ? 'line-through' : 'none', color: i.done ? 'var(--ink-3)' : undefined }}>{i.text}</span>
            {manager && <button type="button" className="icon-btn sm" onClick={(e) => { e.preventDefault(); s.removeChecklistItem(t.id, i.id) }} aria-label={`Remove step ${i.text}`}><X size={13} /></button>}
          </label>
        ))}
        {manager && (
          <form className="row" onSubmit={(e) => { e.preventDefault(); s.addChecklistItem(t.id, item); setItem('') }}>
            <input className="input sm grow" value={item} onChange={(e) => setItem(e.target.value)} placeholder="Add a step" aria-label="Add checklist step" />
            <button className="btn sm" type="submit" disabled={!item.trim()}><Plus size={14} /> Add</button>
          </form>
        )}
      </div>
      </>}
      {!editing && assignee && t.status !== 'done' && <SubmitBox t={t} />}
      {!editing && <Submissions t={t} />}
      {!editing && <div className="field">
        <span>Comments</span>
        {t.comments.map((cm) => (
          <div key={cm.id} className="comment">
            <UserAvatar id={cm.authorId} size={28} />
            <div className="bubble grow"><strong style={{ fontSize: 13 }}><Name id={cm.authorId} cid={t.communityId} showReal={false} /></strong> <span className="faint">{timeAgo(cm.at)}{cm.edited ? ' · edited' : ''}</span>
              {editingComment?.id === cm.id ? (
                <form className="row" onSubmit={(e) => { e.preventDefault(); if (editingComment.text.trim()) s.editTaskComment(t.id, cm.id, editingComment.text); setEditingComment(null) }}>
                  <input className="input sm grow" autoFocus value={editingComment.text} onChange={(e) => setEditingComment({ id: cm.id, text: e.target.value })} aria-label="Edit comment" onKeyDown={(e) => e.key === 'Escape' && setEditingComment(null)} />
                  <button className="btn sm" type="submit"><Check size={14} /></button>
                </form>
              ) : <div>{cm.text}</div>}
            </div>
            {cm.authorId === s.meId && editingComment?.id !== cm.id && <button className="icon-btn sm" onClick={() => setEditingComment({ id: cm.id, text: cm.text })} aria-label="Edit comment"><Pencil size={13} /></button>}
            {(cm.authorId === s.meId || can(s, t.communityId, s.meId, 'manage_tasks')) && <button className="icon-btn sm" onClick={() => s.deleteTaskComment(t.id, cm.id)} aria-label="Delete comment"><Trash2 size={13} /></button>}
          </div>
        ))}
        <form className="row" onSubmit={(e) => { e.preventDefault(); s.addTaskComment(t.id, comment); setComment('') }}>
          <input className="input sm grow" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" aria-label="Write a task comment" />
          <button className="icon-btn" type="submit" disabled={!comment.trim()} aria-label="Send comment"><Send size={17} /></button>
        </form>
      </div>}
      {confirm && <Confirm title="Delete this task?" body={`"${t.title}" will be removed for everyone.`} action="Delete" danger onYes={() => { s.deleteTask(t.id); onClose(); toast('Task deleted') }} onClose={() => setConfirm(false)} />}
    </Modal>
  )
}

export function NewTaskModal({ communityId, onClose, status = 'todo' }: { communityId: ID; onClose: () => void; status?: TaskStatus }) {
  const s = useStore()
  const canAssign = can(s, communityId, s.meId, 'assign_tasks')
  const c = s.communities.find((x) => x.id === communityId)
  const members = s.memberships.filter((m) => m.communityId === communityId)
  const [f, setF] = useState({ title: '', description: '', priority: 'medium' as Priority, due: '', labels: '', assignees: [s.meId!], points: defaultPoints('medium'), pointsTouched: false, domainId: s.domainId ?? '' })
  const [err, setErr] = useState('')
  const save = () => {
    if (!f.title.trim()) return setErr('Give the task a title.')
    s.addTask({
      communityId, title: f.title, description: f.description, priority: f.priority, due: f.due || null, status, points: f.points, domainId: f.domainId || null,
      labels: f.labels.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4), assigneeIds: f.assignees,
    })
    toast(f.assignees.some((a) => a !== s.meId) ? 'Task created and assigned' : 'Task created')
    onClose()
  }
  return (
    <Modal title="New task" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} id="task-save">Create task</button></>}>
      <label className="field"><span>Title</span><input id="task-title" className="input" autoFocus value={f.title} onChange={(e) => { setF({ ...f, title: e.target.value }); setErr('') }} placeholder="What needs doing?" maxLength={120} /></label>
      <label className="field"><span>Description</span><textarea className="textarea" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Optional details" /></label>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        <label className="field"><span>Priority</span>
          <Select className="input sm" value={f.priority} onChange={(e) => { const p = e.target.value as Priority; setF({ ...f, priority: p, points: f.pointsTouched ? f.points : defaultPoints(p) }) }}>
            {PRIOS.map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>)}
          </Select>
        </label>
        <label className="field"><span>Due date</span><input type="date" className="input sm" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
        {canAssign && <label className="field"><span>Reward points</span><input id="task-points" type="number" min={0} max={500} step={5} className="input sm" value={f.points} onChange={(e) => setF({ ...f, points: Number(e.target.value), pointsTouched: true })} /></label>}
        {c && c.domains.length > 0 && (
          <label className="field"><span>Domain</span>
            <Select className="input sm" value={f.domainId} onChange={(e) => setF({ ...f, domainId: e.target.value })}>
              <option value="">Whole community</option>
              {c.domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </label>
        )}
        <label className="field"><span>Labels</span><input className="input sm" value={f.labels} onChange={(e) => setF({ ...f, labels: e.target.value })} placeholder="e.g. CAD, Budget" /></label>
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
  const mode = usePrefs((p) => p.taskView) 
  const setMode = (v: 'wheel' | 'board' | 'list') => usePrefs.getState().setPref({ taskView: v })
  const focus = useStore((s) => s.focus)
  useEffect(() => {
    if (focus?.kind === 'task') { setOpen(focus.id); useStore.setState((s) => { s.focus = null }) }
  }, [focus])
  const [wf, setWf] = useState<'open' | 'review' | 'done'>('open')
  const communities = useStore((s) => s.communities)
  const domainId = useStore((s) => s.domainId)
  const list = useMemo(() => tasks.filter((t) => t.communityId === c?.id && (!domainId || t.domainId === domainId) && (filter === 'all' || t.assigneeIds.includes(meId))), [tasks, c?.id, filter, meId, domainId])
  const wheelList = useMemo(() => {
    const byDue = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999')
    return {
      open: list.filter((t) => t.status === 'todo' || t.status === 'doing').sort(byDue),
      review: list.filter((t) => t.status === 'review').sort(byDue),
      done: list.filter((t) => t.status === 'done').sort(byDue),
    }
  }, [list])
  if (!c) return null
  const wl = wheelList[wf]

  const drop = (status: TaskStatus) => (e: DragEvent) => {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData('text/task')
    const t = useStore.getState().tasks.find((x) => x.id === id)
    if (!t || t.status === status) return
    if (!canEditTask(useStore.getState(), t)) return toast('You can only move your own tasks', 'bad')
    const r = useStore.getState().updateTask(id, { status })
    if (!r.ok) return toast(r.error, 'bad')
    toast(`Moved to ${STATUSES.find((x) => x.key === status)!.label}`)
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Assigned tasks</h1>
          <p>{list.filter((t) => t.status !== 'done').length} open</p>
        </div>
        <div className="row wrap">
          <div className="seg view-seg glass" role="group" aria-label="View">
            <button className={mode === 'board' ? 'on' : ''} aria-pressed={mode === 'board'} onClick={() => setMode('board')} id="view-board"><Columns3 size={15} /> Board</button>
            <button className={mode === 'list' ? 'on' : ''} aria-pressed={mode === 'list'} onClick={() => setMode('list')} id="view-list"><List size={15} /> List</button>
            <button className={mode === 'wheel' ? 'on' : ''} aria-pressed={mode === 'wheel'} onClick={() => setMode('wheel')} id="view-wheel"><Disc3 size={15} /> Wheel</button>
          </div>
          <div className="chips">
            <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>Everyone</button>
            <button className={'chip' + (filter === 'mine' ? ' on' : '')} onClick={() => setFilter('mine')}>Assigned to me</button>
          </div>
          <button className="btn primary" onClick={() => setCreating('todo')} id="new-task"><Plus size={16} /> New task</button>
        </div>
      </div>
      <DomainBar />
      {mode === 'list' ? <TaskList list={list} onOpen={setOpen} /> : mode === 'wheel' ? (
        <>
          <div className="tabs glass" role="tablist" style={{ display: 'inline-flex', justifySelf: 'start' }}>
            {([['open', 'To do'], ['review', 'In review'], ['done', 'Done']] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={wf === k} className={'tab' + (wf === k ? ' on' : '')} onClick={() => setWf(k)}>{l} <span className="n">{wheelList[k].length}</span></button>
            ))}
          </div>
          {wl.length === 0 ? <div className="glass"><Empty icon={<CheckSquare size={28} />} title="No tasks here" /></div> : (
            <Wheel key={wf + wl.length + (domainId ?? '') + filter} id="club-task-wheel" label="Club tasks" count={wl.length}
              onIndex={() => {}} onOpen={(i) => setOpen(wl[i]!.id)}
              cardStyle={(i) => ({ ['--cc' as string]: c.domains.find((d) => d.id === wl[i]!.domainId)?.color ?? c.color })}
              render={(i) => <TaskFace t={wl[i]!} communities={communities} inClub />} />
          )}
        </>
      ) : (
      <div className="board">
        {STATUSES.map((st) => {
          const col = list.filter((t) => t.status === st.key)
          return (
            <section key={st.key} className={'col glass' + (over === st.key ? ' drop' : '')} aria-label={st.label}
              onDragOver={(e) => { e.preventDefault(); setOver(st.key) }} onDragLeave={() => setOver(null)} onDrop={drop(st.key)}>
              <div className="col-head"><span className="dot" style={{ background: st.color }} />{st.label}<span className="count">{col.length}</span></div>
              {col.map((t) => <div key={t.id} className="task-wrap"><TaskCard t={t} draggable onOpen={() => setOpen(t.id)} /><MoveTo t={t} /></div>)}
              {col.length === 0 && <div className="faint" style={{ textAlign: 'center', padding: '14px 0' }}>Nothing here</div>}
              <button className="btn ghost sm" onClick={() => setCreating(st.key)}><Plus size={14} /> Add</button>
            </section>
          )
        })}
      </div>
      )}
      {open && <TaskModal taskId={open} onClose={() => setOpen(null)} />}
      {creating && <NewTaskModal communityId={c.id} status={creating} onClose={() => setCreating(null)} />}
    </div>
  )
}

/** Keyboard and touch friendly way to move a card (drag and drop needs a mouse). */
function MoveTo({ t }: { t: Task }) {
  const s = useStore()
  if (!canEditTask(s, t)) return null
  const reviewer = canReview(s, t, s.meId)
  const manager = reviewer || t.createdBy === s.meId || can(s, t.communityId, s.meId, 'manage_tasks')
  const options = STATUSES.filter((x) => x.key !== t.status && (manager || x.key === 'todo' || x.key === 'doing'))
  if (!options.length) return null
  return (
    <Select className="input sm move-to" value="" aria-label={`Move ${t.title}`} onChange={(e) => {
      const r = s.updateTask(t.id, { status: e.target.value as TaskStatus })
      if (!r.ok) toast(r.error, 'bad'); else toast(`Moved to ${STATUSES.find((x) => x.key === e.target.value)!.label}`)
    }}>
      <option value="" disabled>Move to</option>
      {options.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
    </Select>
  )
}

type SortKey = 'due' | 'priority' | 'points' | 'status' | 'title'
const PRIO_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 }
const STATUS_RANK: Record<TaskStatus, number> = { todo: 0, doing: 1, review: 2, done: 3 }

/** Plain sortable table: the fastest view for a busy club. */
function TaskList({ list, onOpen }: { list: Task[]; onOpen: (id: ID) => void }) {
  const [sort, setSort] = useState<SortKey>('due')
  const [status, setStatus] = useState<TaskStatus | 'open' | 'all'>('open')
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const out = list.filter((t) => (status === 'all' || (status === 'open' ? t.status !== 'done' : t.status === status))
      && (!needle || t.title.toLowerCase().includes(needle) || t.labels.some((l) => l.toLowerCase().includes(needle))))
    const cmp: Record<SortKey, (a: Task, b: Task) => number> = {
      due: (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'),
      priority: (a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority],
      points: (a, b) => b.points - a.points,
      status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
      title: (a, b) => a.title.localeCompare(b.title),
    }
    return out.sort(cmp[sort])
  }, [list, sort, status, q])
  const head = (k: SortKey, label: string) => <th><button className={'linklike' + (sort === k ? ' on' : '')} onClick={() => setSort(k)} aria-pressed={sort === k}>{label}</button></th>
  return (
    <div className="glass" style={{ padding: 12, display: 'grid', gap: 10 }}>
      <div className="row wrap">
        <input className="input sm" style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by title or label" aria-label="Filter tasks" />
        <Select className="input sm" style={{ width: 160 }} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status filter">
          <option value="open">Open</option><option value="all">All</option>
          {STATUSES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
        </Select>
        <span className="faint">{rows.length} tasks</span>
      </div>
      {rows.length === 0 ? <Empty icon={<CheckSquare size={28} />} title="No tasks match" /> : (
        <div className="scroll" style={{ overflowX: 'auto' }}>
          <table className="list-table">
            <thead><tr>{head('title', 'Task')}{head('status', 'Status')}{head('priority', 'Priority')}{head('due', 'Due')}<th>Assigned</th>{head('points', 'Points')}</tr></thead>
            <tbody>
              {rows.map((t) => {
                const st = STATUSES.find((x) => x.key === t.status)!
                const d = dueLabel(t.due)
                return (
                  <tr key={t.id} onClick={() => onOpen(t.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(t.id)}>
                    <td><strong>{t.title}</strong>{t.labels.length > 0 && <span className="faint"> · {t.labels.join(', ')}</span>}</td>
                    <td style={{ color: st.color }}>{st.label}</td>
                    <td><span className={'prio ' + t.priority} /> {t.priority}</td>
                    <td className={d && t.status !== 'done' ? 'tone-' + d.tone : 'faint'}>{t.due ? (d?.text ?? t.due) : '—'}</td>
                    <td><div className="avstack">{t.assigneeIds.slice(0, 4).map((a) => <UserAvatar key={a} id={a} size={22} />)}</div></td>
                    <td>{t.points}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

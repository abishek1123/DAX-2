/** Club → Code reviews: a queue of pull requests and repos that members review for each other. */
import { Check, ExternalLink, GitPullRequest, MessageSquare, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Name } from '../../app/common'
import { can, useCommunity, useStore } from '../../core/store'
import type { ID } from '../../core/types'
import { timeAgo } from '../../core/util'
import { Confirm, Empty, Modal, toast } from '../../shared/ui'
import { REVIEW_STATUS, shortLink, type CodeReview, type ReviewStatus, type Verdict } from './model'
import { useAddons } from './store'

type Filter = 'queue' | 'mine' | 'reviewing' | 'done'
const say = (r: { ok: true } | { ok: false; error: string }, ok: string) => (r.ok ? (toast(ok), true) : (toast(r.error, 'bad'), false))

export function CReviews() {
  const c = useCommunity()
  const meId = useStore((s) => s.meId)!
  const all = useAddons((s) => s.reviews)
  const comments = useAddons((s) => s.comments)
  const [filter, setFilter] = useState<Filter>('queue')
  const [making, setMaking] = useState(false)
  const [open, setOpen] = useState<ID | null>(null)
  if (!c) return null
  const mine = all.filter((r) => r.community_id === c.id)
  const done = (s: ReviewStatus) => s === 'merged' || s === 'closed'
  const groups: Record<Filter, CodeReview[]> = {
    queue: mine.filter((r) => !done(r.status) && r.author_id !== meId && r.reviewer_id !== meId),
    mine: mine.filter((r) => r.author_id === meId && !done(r.status)),
    reviewing: mine.filter((r) => r.reviewer_id === meId && !done(r.status)),
    done: mine.filter((r) => done(r.status)),
  }
  const LABEL: Record<Filter, string> = { queue: 'Needs a reviewer', mine: 'My requests', reviewing: "I'm reviewing", done: 'Done' }
  const list = [...groups[filter]].sort((a, b) => (filter === 'queue' ? a.created_at - b.created_at : b.updated_at - a.updated_at))
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Code reviews</h1><p>Post a pull request, get a second pair of eyes. Oldest first.</p></div>
        <button className="btn primary" id="review-new" onClick={() => setMaking(true)}><Plus size={16} /> Ask for a review</button>
      </div>
      <div className="tabs glass" role="tablist" style={{ display: 'inline-flex', justifySelf: 'start' }}>
        {(Object.keys(LABEL) as Filter[]).map((k) => <button key={k} role="tab" aria-selected={filter === k} className={'tab' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{LABEL[k]} <span className="n">{groups[k].length}</span></button>)}
      </div>
      {!list.length ? <div className="glass"><Empty icon={<GitPullRequest size={28} />} title={filter === 'queue' ? 'Nothing waiting' : 'Nothing here'}>{filter === 'queue' ? 'When members ask for a review, it lands here.' : ''}</Empty></div> : (
        <div className="list review-list">
          {list.map((r) => {
            const n = comments.filter((x) => x.review_id === r.id).length
            return (
              <button key={r.id} className="li glass review-row" onClick={() => setOpen(r.id)} data-review={r.id}>
                <GitPullRequest size={18} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="li-title">{r.title}</div>
                  <div className="faint ellipsis"><Name id={r.author_id} cid={c.id} showReal={false} /> · {shortLink(r.url)} · {timeAgo(r.created_at)}</div>
                </div>
                {r.language && <span className="tag">{r.language}</span>}
                {n > 0 && <span className="faint row" style={{ gap: 4 }}><MessageSquare size={13} /> {n}</span>}
                {r.reviewer_id && <span className="faint">Reviewer: <Name id={r.reviewer_id} cid={c.id} showReal={false} /></span>}
                <span className={'tag ' + REVIEW_STATUS[r.status].cls}>{REVIEW_STATUS[r.status].label}</span>
              </button>
            )
          })}
        </div>
      )}
      {making && <NewReview cid={c.id} onClose={() => setMaking(false)} />}
      {open && <ReviewModal id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function NewReview({ cid, onClose }: { cid: ID; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!
  const [f, setF] = useState({ title: '', url: '', description: '', language: '' })
  return (
    <Modal title="Ask for a review" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" id="review-send" onClick={() => { if (say(useAddons.getState().submitReview({ ...f, community_id: cid, author_id: meId }), 'Added to the queue')) onClose() }}>Add to queue</button></>}>
      <label className="field"><span>Link to the pull request or repo</span><input className="input" autoFocus id="review-url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://github.com/club/rover/pull/12" /></label>
      <label className="field"><span>What is it</span><input className="input" id="review-title" value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. PID tuning for the line follower" /></label>
      <label className="field"><span>Language or stack (optional)</span><input className="input" value={f.language} maxLength={30} onChange={(e) => setF({ ...f, language: e.target.value })} placeholder="C++, Python, React…" /></label>
      <label className="field"><span>What should reviewers look at?</span><textarea className="textarea" value={f.description} maxLength={2000} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Where you're unsure, how to test it." /></label>
    </Modal>
  )
}

function ReviewModal({ id, onClose }: { id: ID; onClose: () => void }) {
  const c = useCommunity()!
  const meId = useStore((s) => s.meId)!
  const mod = useStore((s) => can(s, c.id, s.meId, 'manage_tasks'))
  const a = useAddons()
  const r = a.reviews.find((x) => x.id === id)
  const thread = a.comments.filter((x) => x.review_id === id).sort((x, y) => x.created_at - y.created_at)
  const [body, setBody] = useState('')
  const [del, setDel] = useState(false)
  if (!r) return null
  const mineR = r.author_id === meId
  const finished = r.status === 'merged' || r.status === 'closed'
  const send = (v: Verdict) => { if (say(a.comment(r.id, meId, body || (v === 'approve' ? 'Approved' : ''), v), v === 'approve' ? 'Approved' : v === 'changes' ? 'Changes asked' : 'Comment added')) setBody('') }
  return (
    <Modal wide title={<span className="row"><GitPullRequest size={18} /> {r.title} <span className={'tag ' + REVIEW_STATUS[r.status].cls}>{REVIEW_STATUS[r.status].label}</span></span>} onClose={onClose}
      footer={
        <div className="row wrap" style={{ gap: 6, width: '100%' }}>
          {(mineR || mod) && <button className="icon-btn sm" aria-label="Delete" onClick={() => setDel(true)}><Trash2 size={15} /></button>}
          {mineR && r.status === 'approved' && <button className="btn sm primary" onClick={() => say(a.finish(r.id, 'merged'), 'Marked merged')}><Check size={14} /> Mark merged</button>}
          {(mineR || mod) && !finished && <button className="btn sm ghost" onClick={() => say(a.finish(r.id, 'closed'), 'Closed')}><X size={14} /> Close</button>}
          {(mineR || mod) && finished && <button className="btn sm" onClick={() => say(a.finish(r.id, 'open'), 'Back in the queue')}><RotateCcw size={14} /> Reopen</button>}
          <span className="grow" />
          {!mineR && !finished && r.reviewer_id !== meId && <button className="btn sm primary" id="review-claim" onClick={() => say(a.claim(r.id, meId), "You're the reviewer")}>I'll review this</button>}
        </div>
      }>
      <div className="row wrap" style={{ gap: 8 }}>
        <a className="btn sm" href={r.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /> {shortLink(r.url)}</a>
        {r.language && <span className="tag">{r.language}</span>}
        <span className="faint">by <Name id={r.author_id} cid={c.id} showReal={false} />{r.reviewer_id ? <> · reviewer <Name id={r.reviewer_id} cid={c.id} showReal={false} /></> : ' · no reviewer yet'}</span>
      </div>
      {r.description && <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.description}</p>}
      <div className="stack review-thread" style={{ gap: 8 }}>
        {thread.map((x) => (
          <div key={x.id} className={'glass-soft review-msg v-' + x.verdict}>
            <div className="faint"><b><Name id={x.author_id} cid={c.id} showReal={false} /></b>{x.verdict === 'approve' ? ' approved' : x.verdict === 'changes' ? ' asked for changes' : ''} · {timeAgo(x.created_at)}</div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{x.body}</div>
          </div>
        ))}
      </div>
      <textarea className="textarea" id="review-body" value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} placeholder={mineR ? 'Reply to your reviewer' : 'Line numbers help: "L40: clamp the integral term"'} style={{ minHeight: 70 }} />
      <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
        <button className="btn sm" disabled={!body.trim()} onClick={() => send('comment')}>Comment</button>
        {!mineR && !finished && <button className="btn sm" disabled={!body.trim()} onClick={() => send('changes')} id="review-changes">Ask for changes</button>}
        {!mineR && !finished && <button className="btn sm primary" onClick={() => send('approve')} id="review-approve"><Check size={14} /> Approve</button>}
      </div>
      {del && <Confirm title="Delete this review?" body="The comments go with it." action="Delete" danger onYes={() => { a.removeReview(r.id); onClose() }} onClose={() => setDel(false)} />}
    </Modal>
  )
}

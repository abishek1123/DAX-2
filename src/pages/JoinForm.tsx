import { Check, ClipboardList } from 'lucide-react'
import { useState } from 'react'
import { answerText, checkAnswers } from '../core/questions'
import { useStore } from '../core/store'
import type { Answers, Community, JoinQuestion } from '../core/types'
import { Modal, toast } from '../shared/ui'

/** The club's questions as a form. Used when applying and when a member updates their profile. */
export function AnswerForm({ questions, value, onChange }: { questions: JoinQuestion[]; value: Answers; onChange: (a: Answers) => void }) {
  const set = (id: string, v: string | string[]) => onChange({ ...value, [id]: v })
  return (
    <div className="qa-form">
      {questions.map((q, i) => {
        const v = value[q.id]
        return (
          <div key={q.id} className="qa-field" data-q={q.id}>
            <label className="qa-label" htmlFor={'qa-' + q.id}>
              <span className="qa-n">{i + 1}</span>{q.label}{q.required ? <em className="qa-req" aria-label="required">*</em> : <span className="faint"> (optional)</span>}
            </label>
            {q.hint && <div className="faint qa-hint">{q.hint}</div>}
            {q.kind === 'short' && <input id={'qa-' + q.id} className="input sm" value={(v as string) ?? ''} onChange={(e) => set(q.id, e.target.value)} maxLength={120} placeholder={q.hint ?? ''} />}
            {q.kind === 'number' && <input id={'qa-' + q.id} className="input sm" type="number" min={0} style={{ maxWidth: 160 }} value={(v as string) ?? ''} onChange={(e) => set(q.id, e.target.value)} />}
            {q.kind === 'long' && <textarea id={'qa-' + q.id} className="textarea" value={(v as string) ?? ''} onChange={(e) => set(q.id, e.target.value)} maxLength={600} style={{ minHeight: 76 }} />}
            {(q.kind === 'single' || q.kind === 'multi') && (
              <div className="chips" role={q.kind === 'single' ? 'radiogroup' : 'group'} aria-label={q.label} id={'qa-' + q.id}>
                {q.options.map((o) => {
                  const on = q.kind === 'single' ? v === o : Array.isArray(v) && v.includes(o)
                  return (
                    <button key={o} type="button" role={q.kind === 'single' ? 'radio' : undefined} aria-checked={q.kind === 'single' ? on : undefined} aria-pressed={q.kind === 'multi' ? on : undefined}
                      className={'chip' + (on ? ' on' : '')}
                      onClick={() => {
                        if (q.kind === 'single') set(q.id, on ? '' : o)
                        else { const cur = Array.isArray(v) ? v : []; set(q.id, on ? cur.filter((x) => x !== o) : [...cur, o]) }
                      }}>
                      {on && <Check size={13} />}{o}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Read-only answers, as heads see them. */
export function AnswerList({ questions, answers, compact }: { questions: JoinQuestion[]; answers: Answers | undefined; compact?: boolean }) {
  const a = answers ?? {}
  const rows = questions.filter((q) => !compact || answerText(a[q.id]))
  if (!rows.length) return <div className="faint">No answers yet.</div>
  return (
    <dl className={'qa-list' + (compact ? ' compact' : '')}>
      {rows.map((q) => {
        const v = a[q.id]
        return (
          <div key={q.id} className="qa-row">
            <dt>{q.label}</dt>
            <dd>
              {Array.isArray(v) ? (v.length ? <span className="chips">{v.map((x) => <span key={x} className="tag">{x}</span>)}</span> : <span className="faint">Not answered</span>)
                : v ? v : <span className="faint">Not answered</span>}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

/** The short summary on a join request: year, stay and skills at a glance. */
export function AnswerChips({ questions, answers }: { questions: JoinQuestion[]; answers: Answers | undefined }) {
  const a = answers ?? {}
  const bits: string[] = []
  for (const q of questions.filter((q) => q.kind === 'single' || q.kind === 'multi').slice(0, 4)) {
    const v = a[q.id]
    if (Array.isArray(v)) bits.push(...v.slice(0, 3)); else if (v) bits.push(v)
  }
  if (!bits.length) return null
  return <div className="chips">{bits.slice(0, 7).map((b, i) => <span key={b + i} className="tag">{b}</span>)}</div>
}

/** Apply to (or join) a community: answer its questions, add a note, send. */
export function JoinModal({ c, invite, onClose, onJoined }: { c: Community; invite?: string | null; onClose: () => void; onJoined?: () => void }) {
  const join = useStore((s) => s.joinCommunity)
  const qs = c.questions ?? []
  const direct = c.joinPolicy === 'open' || !!invite
  const [a, setA] = useState<Answers>({})
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    const problem = checkAnswers(qs, a)
    if (problem) { setErr(problem); document.querySelector('.qa-field .qa-req')?.closest('.modal-body')?.scrollTo?.({ top: 0 }); return }
    setBusy(true)
    const r = await join(c.id, note, a, invite)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    toast(r.status === 'requested' ? `Sent to ${c.name}'s heads. You'll hear back here.` : `You joined ${c.name}`)
    onClose()
    if (r.status !== 'requested') onJoined?.()
  }
  return (
    <Modal wide title={<span className="row"><ClipboardList size={18} /> {direct ? 'Join' : 'Apply to'} {c.name}</span>} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" id="join-send" disabled={busy} onClick={send}>{direct ? 'Join' : 'Send application'}</button></>}>
      {invite && <div className="okmsg">You have an invite, so you join straight away once you answer.</div>}
      <p className="muted">{qs.length ? `${c.name} asks everyone a few questions. Your answers become your member profile here. Only you and the people who approve members can see them, and you can change them later. Skip anything optional you'd rather not share.` : `Say a little about yourself.`}</p>
      <AnswerForm questions={qs} value={a} onChange={(x) => { setA(x); setErr('') }} />
      {!direct && (
        <label className="field"><span>Anything else for the heads? <span className="faint">(optional)</span></span>
          <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} style={{ minHeight: 60 }} id="join-note" />
        </label>
      )}
      {err && <div className="err" id="join-err">{err}</div>}
    </Modal>
  )
}

/** A member updating their own answers. */
export function EditMyAnswers({ c, onClose }: { c: Community; onClose: () => void }) {
  const save = useStore((s) => s.saveMyAnswers)
  const mine = useStore((s) => s.memberships.find((m) => m.communityId === c.id && m.userId === s.meId)?.answers)
  const [a, setA] = useState<Answers>(() => ({ ...(mine ?? {}) }))
  const [err, setErr] = useState('')
  return (
    <Modal wide title={`Your profile in ${c.name}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" id="answers-save" onClick={() => { const r = save(c.id, a); if (!r.ok) setErr(r.error); else { toast('Profile saved'); onClose() } }}>Save</button></>}>
      <p className="muted">Only you and the people who approve members can see these.</p>
      <AnswerForm questions={c.questions ?? []} value={a} onChange={(x) => { setA(x); setErr('') }} />
      {err && <div className="err">{err}</div>}
    </Modal>
  )
}

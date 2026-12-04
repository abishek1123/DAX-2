import { ArrowDown, ArrowUp, ClipboardList, Eye, Lock, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { QUESTION_KINDS } from '../core/questions'
import { canEditQs, useStore } from '../core/store'
import type { Answers, Community, JoinQuestion, QuestionKind } from '../core/types'
import { Select } from '../shared/Select'
import { Confirm, Modal, Switch, toast } from '../shared/ui'
import { AnswerForm } from './JoinForm'

const isChoice = (k: QuestionKind) => k === 'single' || k === 'multi'

/** Add options one by one (Enter or comma), remove with the little x. */
function OptionsInput({ options, onChange, disabled, id }: { options: string[]; onChange: (o: string[]) => void; disabled?: boolean; id?: string }) {
  const [v, setV] = useState('')
  const add = () => {
    const parts = v.split(',').map((x) => x.trim()).filter(Boolean)
    if (!parts.length) return
    onChange([...new Set([...options, ...parts])].slice(0, 30))
    setV('')
  }
  return (
    <div className="opt-input">
      {options.map((o) => (
        <span key={o} className="tag opt">
          {o}{!disabled && <button type="button" onClick={() => onChange(options.filter((x) => x !== o))} aria-label={`Remove option ${o}`}><X size={12} /></button>}
        </span>
      ))}
      {!disabled && (
        <input className="opt-new" id={id} value={v} placeholder={options.length ? 'Add option' : 'Type an option, press Enter'} maxLength={40}
          onChange={(e) => setV(e.target.value)} onBlur={add}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() } else if (e.key === 'Backspace' && !v && options.length) onChange(options.slice(0, -1)) }} />
      )}
    </div>
  )
}

function QuestionRow({ c, q, i, n, editable }: { c: Community; q: JoinQuestion; i: number; n: number; editable: boolean }) {
  const s = useStore()
  const [label, setLabel] = useState(q.label)
  const [del, setDel] = useState(false)
  const kind = QUESTION_KINDS.find((k) => k.key === q.kind)?.label
  return (
    <div className="q-row" data-qid={q.id}>
      <span className="qa-n">{i + 1}</span>
      <div className="q-main">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {editable
            ? <input className="input sm grow q-label" value={label} aria-label={`Question ${i + 1}`} maxLength={120} onChange={(e) => setLabel(e.target.value)}
                onBlur={() => { if (label.trim() && label !== q.label) { s.updateQuestion(c.id, q.id, { label }); toast('Question updated') } else setLabel(q.label) }} />
            : <strong className="grow">{q.label}</strong>}
          <span className="tag">{kind}</span>
          <label className="row q-req" style={{ gap: 6 }}>
            <Switch on={q.required} disabled={!editable} label={`Required: ${q.label}`} onChange={() => s.updateQuestion(c.id, q.id, { required: !q.required })} />
            <span className="faint">Required</span>
          </label>
        </div>
        {isChoice(q.kind) && <OptionsInput options={q.options} disabled={!editable} onChange={(o) => { if (o.length < 2) return toast('Keep at least two options', 'bad'); s.updateQuestion(c.id, q.id, { options: o }) }} />}
        {q.hint && <div className="faint">Hint: {q.hint}</div>}
      </div>
      {editable && (
        <div className="q-tools">
          <button className="icon-btn sm" disabled={i === 0} onClick={() => s.moveQuestion(c.id, q.id, -1)} aria-label="Move up"><ArrowUp size={15} /></button>
          <button className="icon-btn sm" disabled={i === n - 1} onClick={() => s.moveQuestion(c.id, q.id, 1)} aria-label="Move down"><ArrowDown size={15} /></button>
          <button className="icon-btn sm" onClick={() => setDel(true)} aria-label={`Remove question ${q.label}`}><Trash2 size={15} /></button>
        </div>
      )}
      {del && <Confirm title="Remove this question?" body="New applicants won't see it. Answers already given stay on member profiles until they update them." action="Remove" danger
        onYes={() => { s.deleteQuestion(c.id, q.id); toast('Question removed') }} onClose={() => setDel(false)} />}
    </div>
  )
}

/** Functions → Join questions: what everyone answers before joining. */
export function QuestionsCard({ c }: { c: Community }) {
  const s = useStore()
  const editable = canEditQs(s, c.id)
  const qs = c.questions ?? []
  const [f, setF] = useState<{ label: string; kind: QuestionKind; options: string[]; required: boolean; hint: string }>({ label: '', kind: 'short', options: [], required: true, hint: '' })
  const [err, setErr] = useState('')
  const [preview, setPreview] = useState(false)
  const [pv, setPv] = useState<Answers>({})
  return (
    <section className="card glass" id="questions-card">
      <div className="card-head">
        <h3 className="row"><ClipboardList size={18} /> Join questions</h3>
        <div className="row" style={{ gap: 8 }}>
          {!editable && <span className="faint"><Lock size={12} /> Heads edit these</span>}
          <button className="btn sm" onClick={() => { setPv({}); setPreview(true) }} id="questions-preview"><Eye size={14} /> Preview</button>
        </div>
      </div>
      <p className="muted">Everyone applying to {c.name} answers these first. The answers become their member profile, which only people who approve members can see.</p>
      <div className="q-list">
        {qs.map((q, i) => <QuestionRow key={q.id + q.label} c={c} q={q} i={i} n={qs.length} editable={editable} />)}
        {qs.length === 0 && <div className="faint">No questions. People can join without answering anything.</div>}
      </div>
      {editable && (
        <form className="q-add" id="question-add" onSubmit={(e) => {
          e.preventDefault()
          const r = s.addQuestion(c.id, { label: f.label, kind: f.kind, options: f.options, required: f.required, hint: f.hint })
          if (!r.ok) return setErr(r.error)
          setErr(''); setF({ label: '', kind: f.kind, options: [], required: true, hint: '' }); toast('Question added')
        }}>
          <div className="section-title">Add a question</div>
          <div className="row wrap" style={{ gap: 8 }}>
            <input className="input sm grow" style={{ minWidth: 220 }} value={f.label} onChange={(e) => { setF({ ...f, label: e.target.value }); setErr('') }} placeholder="e.g. Which hostel block are you in?" maxLength={120} aria-label="New question" id="q-new-label" />
            <Select className="input sm" style={{ width: 'auto' }} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as QuestionKind })} aria-label="Answer type" id="q-new-kind">
              {QUESTION_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </Select>
            <label className="row" style={{ gap: 6 }}><Switch on={f.required} label="Required" onChange={() => setF({ ...f, required: !f.required })} /><span className="faint">Required</span></label>
          </div>
          {isChoice(f.kind) && (
            <div className="field"><span>Options people choose from</span><OptionsInput id="q-new-option" options={f.options} onChange={(o) => { setF({ ...f, options: o }); setErr('') }} /></div>
          )}
          <input className="input sm" value={f.hint} onChange={(e) => setF({ ...f, hint: e.target.value })} placeholder="Hint shown under the question (optional)" maxLength={80} aria-label="Hint" />
          {err && <div className="err">{err}</div>}
          <button className="btn sm primary" type="submit" style={{ justifySelf: 'start' }} disabled={!f.label.trim()}><Plus size={14} /> Add question</button>
        </form>
      )}
      {preview && (
        <Modal wide title={`Applying to ${c.name} (preview)`} onClose={() => setPreview(false)} footer={<button className="btn primary" onClick={() => setPreview(false)}>Close preview</button>}>
          <AnswerForm questions={qs} value={pv} onChange={setPv} />
        </Modal>
      )}
    </section>
  )
}

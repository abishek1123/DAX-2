import { CalendarCheck2, Check, MapPin, X } from 'lucide-react'
import { useState } from 'react'
import { useStore } from '../../core/store'
import { Empty, Modal, toast } from '../../shared/ui'
import { rupees, totals } from '../budget/model'
import { useBudgets } from '../budget/store'
import { approvalOf, useAdvisors } from './store'

/** What the faculty advisor works through: events waiting for approval, across their clubs. */
export function AdvisorInbox({ onClose, as }: { onClose: () => void; as: string }) {
  const events = useStore((s) => s.events)
  const communities = useStore((s) => s.communities)
  const a = useAdvisors()
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [err, setErr] = useState<Record<string, string>>({})
  const pending = events
    .filter((e) => (a.advisors[e.communityId] ?? []).length && approvalOf(a, e.communityId, e.id).status === 'pending')
    .sort((x, y) => x.start - y.start)
  const { budgets, lines } = useBudgets()
  const waiting = budgets.filter((b) => b.status === 'submitted' && (a.advisors[b.community_id] ?? []).length)
  const decideBudget = (id: string, approve: boolean) => {
    const r = useBudgets.getState().decide(id, approve, notes[id] ?? '', as)
    if (!r.ok) return setErr({ ...err, [id]: r.error })
    toast(approve ? 'Budget approved' : 'Budget sent back')
  }

  const decide = (id: string, approve: boolean) => {
    const note = notes[id] ?? ''
    if (!approve && !note.trim()) return setErr({ ...err, [id]: 'Say why, so the club can fix it.' })
    a.decide(id, approve, note, as)
    toast(approve ? 'Approved' : 'Sent back to the club')
  }

  return (
    <Modal title={<span className="row"><CalendarCheck2 size={18} /> Waiting for your approval</span>} onClose={onClose} wide>
      <div className="faint">Seen as {as}, faculty advisor.</div>
      {!pending.length && !waiting.length && <Empty icon={<CalendarCheck2 size={28} />} title="All caught up">Nothing is waiting for you.</Empty>}
      {pending.map((e) => {
        const c = communities.find((x) => x.id === e.communityId)
        return (
          <section key={e.id} className="glass-soft" style={{ padding: 14, display: 'grid', gap: 8 }} id={`approve-${e.id}`}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <div>
                <div className="faint">{c?.name}</div>
                <h3 style={{ margin: '2px 0' }}>{e.title}</h3>
                <div className="faint row" style={{ gap: 6 }}>{new Date(e.start).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · <MapPin size={13} /> {e.place}</div>
              </div>
              <span className="tag">{e.going.length} going</span>
            </div>
            {e.description && <p className="muted" style={{ margin: 0 }}>{e.description}</p>}
            <input className="input" value={notes[e.id] ?? ''} onChange={(x) => { setNotes({ ...notes, [e.id]: x.target.value }); setErr({ ...err, [e.id]: '' }) }} maxLength={300} placeholder="Note for the club (needed if you don't approve)" />
            {err[e.id] && <div className="err">{err[e.id]}</div>}
            <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => decide(e.id, false)}><X size={15} /> Not approved</button>
              <button className="btn primary" onClick={() => decide(e.id, true)}><Check size={15} /> Approve</button>
            </div>
          </section>
        )
      })}
      {waiting.map((b) => {
        const ls = lines.filter((l) => l.budget_id === b.id)
        const t = totals(b, ls)
        return (
          <section key={b.id} className="glass-soft" style={{ padding: 14, display: 'grid', gap: 8 }} id={`approve-${b.id}`}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <div><div className="faint">{communities.find((x) => x.id === b.community_id)?.name} · budget</div><h3 style={{ margin: '2px 0' }}>{b.title}</h3></div>
              <b>{rupees(b.planned)}</b>
            </div>
            <div className="faint">Spent so far {rupees(t.spent)} · raised {rupees(t.sponsors + t.income)} · {ls.length} {ls.length === 1 ? 'line' : 'lines'}</div>
            <input className="input" value={notes[b.id] ?? ''} onChange={(x) => { setNotes({ ...notes, [b.id]: x.target.value }); setErr({ ...err, [b.id]: '' }) }} maxLength={300} placeholder="Note for the club (needed if you don't approve)" />
            {err[b.id] && <div className="err">{err[b.id]}</div>}
            <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => decideBudget(b.id, false)}><X size={15} /> Not approved</button>
              <button className="btn primary" onClick={() => decideBudget(b.id, true)}><Check size={15} /> Approve</button>
            </div>
          </section>
        )
      })}
    </Modal>
  )
}

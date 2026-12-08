import { CalendarCheck2, Check, MapPin, X } from 'lucide-react'
import { useState } from 'react'
import { useStore } from '../../core/store'
import { Empty, Modal, toast } from '../../shared/ui'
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

  const decide = (id: string, approve: boolean) => {
    const note = notes[id] ?? ''
    if (!approve && !note.trim()) return setErr({ ...err, [id]: 'Say why, so the club can fix it.' })
    a.decide(id, approve, note, as)
    toast(approve ? 'Approved' : 'Sent back to the club')
  }

  return (
    <Modal title={<span className="row"><CalendarCheck2 size={18} /> Waiting for your approval</span>} onClose={onClose} wide>
      <div className="faint">Seen as {as}, faculty advisor.</div>
      {!pending.length && <Empty icon={<CalendarCheck2 size={28} />} title="All caught up">Nothing is waiting for you.</Empty>}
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
    </Modal>
  )
}

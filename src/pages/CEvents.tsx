import { CalendarDays, Check, FileCheck2, MapPin, Plus, Trash2, Users } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { Name, UserAvatar } from '../app/common'
import { can, useCommunity, useStore } from '../core/store'
import type { ID } from '../core/types'
import { addDays } from '../core/util'
import { ApprovalBadge } from '../features/advisor/ApprovalBadge'
import { useApprovalOpen } from '../features/advisor/store'
import { localOdSheet } from '../features/od/local'
import { OdSheetModal } from '../features/od/OdSheetModal'
import { Confirm, Empty, Modal, toast } from '../shared/ui'

export function CEvents() {
  const c = useCommunity()
  const events = useStore((s) => s.events)
  const meId = useStore((s) => s.meId)!
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_events'))
  const { addEvent, toggleGoing, deleteEvent } = useStore.getState()
  const [making, setMaking] = useState(false)
  const [del, setDel] = useState<ID | null>(null)
  const [who, setWho] = useState<ID | null>(null)
  const [od, setOd] = useState<ID | null>(null)
  const odLoad = useCallback(() => localOdSheet(od!), [od])
  const [f, setF] = useState({ title: '', date: addDays(3), time: '18:00', place: '', description: '' })
  const [err, setErr] = useState('')
  const list = useMemo(() => events.filter((e) => e.communityId === c?.id).sort((a, b) => a.start - b.start), [events, c?.id])
  if (!c) return null
  const upcoming = list.filter((e) => e.start >= Date.now())
  const past = list.filter((e) => e.start < Date.now())

  const save = () => {
    if (!f.title.trim()) return setErr('Give the event a name.')
    const start = new Date(`${f.date}T${f.time || '18:00'}`).getTime()
    if (Number.isNaN(start)) return setErr('Pick a valid date and time.')
    if (start < Date.now()) return setErr('That time has already passed.')
    addEvent({ communityId: c.id, title: f.title, description: f.description.trim(), start, place: f.place.trim() || 'To be decided' })
    toast('Event created')
    setMaking(false); setErr('')
    setF({ title: '', date: addDays(3), time: '18:00', place: '', description: '' })
  }

  const Card = ({ id }: { id: ID }) => {
    const e = list.find((x) => x.id === id)!
    const d = new Date(e.start)
    const going = e.going.includes(meId)
    const approval = useApprovalOpen(c.id, e.id)
    return (
      <section className="card glass">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="glass-soft" style={{ width: 58, textAlign: 'center', padding: '6px 0', flex: 'none' }}>
            <div className="faint" style={{ fontWeight: 700 }}>{d.toLocaleDateString(undefined, { month: 'short' })}</div>
            <div className="big-num" style={{ fontSize: 26 }}>{d.getDate()}</div>
          </div>
          <div className="grow" style={{ minWidth: 0 }}>
            <h3>{e.title}</h3>
            <div className="faint">{d.toLocaleDateString(undefined, { weekday: 'long' })}, {d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>
            <div className="faint row" style={{ gap: 4 }}><MapPin size={13} /> {e.place}</div>
          </div>
          {canManage && <button className="icon-btn sm" onClick={() => setDel(e.id)} aria-label="Cancel event"><Trash2 size={15} /></button>}
        </div>
        <ApprovalBadge cid={c.id} eventId={e.id} />
        {e.description && <p className="muted">{e.description}</p>}
        <div className="spread">
          <button className="going-btn" onClick={() => setWho(e.id)} aria-label={`See who is going to ${e.title}`} disabled={e.going.length === 0}>
            <div className="avstack">{e.going.slice(0, 5).map((g) => <UserAvatar key={g} id={g} size={26} />)}</div>
            <span>{e.going.length} going</span>
          </button>
          {canManage && e.start < Date.now() && approval.open && <button className="btn sm" onClick={() => setOd(e.id)} id={`od-${e.id}`}><FileCheck2 size={14} /> OD sheet</button>}
          {e.start >= Date.now() && <button className={'btn sm' + (going ? '' : ' primary')} onClick={() => toggleGoing(e.id)} aria-pressed={going}>{going ? <><Check size={14} /> Going</> : 'I\'m going'}</button>}
        </div>
      </section>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Events</h1><p>{upcoming.length} coming up in {c.name}.</p></div>
        {canManage && <button className="btn primary" onClick={() => setMaking(true)} id="new-event"><Plus size={16} /> New event</button>}
      </div>
      {upcoming.length === 0 && <div className="glass"><Empty icon={<CalendarDays size={28} />} title="Nothing planned">{canManage ? 'Create the first event.' : 'Heads and core can create events.'}</Empty></div>}
      <div className="cards">{upcoming.map((e) => <Card key={e.id} id={e.id} />)}</div>
      {past.length > 0 && <><div className="section-title">Past</div><div className="cards" style={{ opacity: 0.75 }}>{past.map((e) => <Card key={e.id} id={e.id} />)}</div></>}
      {making && (
        <Modal title="New event" onClose={() => setMaking(false)} footer={<><button className="btn" onClick={() => setMaking(false)}>Cancel</button><button className="btn primary" onClick={save} id="event-save">Create</button></>}>
          <label className="field"><span>Name</span><input className="input" autoFocus value={f.title} onChange={(e) => { setF({ ...f, title: e.target.value }); setErr('') }} maxLength={80} placeholder="e.g. Saturday build night" /></label>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <label className="field"><span>Date</span><input type="date" className="input" value={f.date} onChange={(e) => { setF({ ...f, date: e.target.value }); setErr('') }} /></label>
            <label className="field"><span>Time</span><input type="time" className="input" value={f.time} onChange={(e) => { setF({ ...f, time: e.target.value }); setErr('') }} /></label>
          </div>
          <label className="field"><span>Place</span><input className="input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder="e.g. TT 4th floor lab, or Online" /></label>
          <label className="field"><span>Details</span><textarea className="textarea" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
          {err && <div className="err">{err}</div>}
        </Modal>
      )}
      {who && (() => {
        const e = list.find((x) => x.id === who)
        if (!e) return null
        const people = [...e.going].sort((a, b) => (a === meId ? -1 : b === meId ? 1 : 0))
        return (
          <Modal title={<span className="row"><Users size={18} /> Going to {e.title}</span>} onClose={() => setWho(null)}>
            <div className="faint">{people.length} {people.length === 1 ? 'person' : 'people'} · {new Date(e.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
            <div className="list" id="going-list">
              {people.map((g) => {
                const m = useStore.getState().memberships.find((x) => x.communityId === c.id && x.userId === g)
                const role = c.roles.find((r) => r.id === m?.roleId)
                return (
                  <div key={g} className="li">
                    <UserAvatar id={g} size={34} />
                    <div className="grow li-title"><Name id={g} cid={c.id} showReal={false} />{g === meId && <span className="faint"> (you)</span>}</div>
                    {role && <span className="tag" style={{ color: role.color }}>{role.name}</span>}
                  </div>
                )
              })}
            </div>
          </Modal>
        )
      })()}
      {od && <OdSheetModal communityId={c.id} load={odLoad} onClose={() => setOd(null)} />}
      {del && <Confirm title="Cancel this event?" body="It is removed for everyone." action="Cancel event" danger onYes={() => { deleteEvent(del); toast('Event cancelled') }} onClose={() => setDel(null)} />}
    </div>
  )
}

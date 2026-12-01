import { CalendarDays, Check, MapPin, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { UserAvatar } from '../app/common'
import { can, useCommunity, useStore } from '../core/store'
import type { ID } from '../core/types'
import { addDays } from '../core/util'
import { Confirm, Empty, Modal, toast } from '../shared/ui'

export function CEvents() {
  const c = useCommunity()
  const events = useStore((s) => s.events)
  const meId = useStore((s) => s.meId)!
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_events'))
  const { addEvent, toggleGoing, deleteEvent } = useStore.getState()
  const [making, setMaking] = useState(false)
  const [del, setDel] = useState<ID | null>(null)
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
        {e.description && <p className="muted">{e.description}</p>}
        <div className="spread">
          <div className="row" style={{ gap: 8 }}><div className="avstack">{e.going.slice(0, 5).map((g) => <UserAvatar key={g} id={g} size={26} />)}</div><span className="faint">{e.going.length} going</span></div>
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
      {del && <Confirm title="Cancel this event?" body="It is removed for everyone." action="Cancel event" danger onYes={() => { deleteEvent(del); toast('Event cancelled') }} onClose={() => setDel(null)} />}
    </div>
  )
}

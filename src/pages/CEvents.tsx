import { CalendarDays, CalendarPlus, Check, Download, FileCheck2, KeyRound, MapPin, Pencil, Plus, QrCode, Trash2, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Name, UserAvatar } from '../app/common'
import { can, useCommunity, useStore } from '../core/store'
import type { ClubEvent, Community, ID } from '../core/types'
import { addDays, copyText, download, toCsv, toIcs } from '../core/util'
import { ApprovalBadge } from '../features/advisor/ApprovalBadge'
import { useApprovalOpen } from '../features/advisor/store'
import { localOdSheet } from '../features/od/local'
import { OdSheetModal } from '../features/od/OdSheetModal'
import { Confirm, Empty, Modal, toast } from '../shared/ui'

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const timeOf = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
const endOf = (e: ClubEvent) => e.end ?? e.start + 6 * 3600e3
/** Same window the server uses: 2 hours before the start until 2 hours after the end. */
const checkInOpen = (e: ClubEvent, now = Date.now()) => now >= e.start - 2 * 3600e3 && now <= endOf(e) + 2 * 3600e3
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'event'

type Form = { title: string; date: string; time: string; endTime: string; place: string; description: string; capacity: string }
const blank = (): Form => ({ title: '', date: addDays(3), time: '18:00', endTime: '20:00', place: '', description: '', capacity: '' })

function EventForm({ c, event, onClose }: { c: Community; event?: ClubEvent; onClose: () => void }) {
  const { addEvent, updateEvent } = useStore.getState()
  const [f, setF] = useState<Form>(event ? {
    title: event.title, date: dayOf(event.start), time: timeOf(event.start), endTime: event.end ? timeOf(event.end) : '',
    place: event.place, description: event.description, capacity: event.capacity ? String(event.capacity) : '',
  } : blank())
  const [err, setErr] = useState('')
  const set = (p: Partial<Form>) => { setF({ ...f, ...p }); setErr('') }
  const save = () => {
    if (!f.title.trim()) return setErr('Give the event a name.')
    const start = new Date(`${f.date}T${f.time || '18:00'}`).getTime()
    if (Number.isNaN(start)) return setErr('Pick a valid date and time.')
    if (!event && start < Date.now()) return setErr('That time has already passed.')
    let end: number | null = null
    if (f.endTime) {
      end = new Date(`${f.date}T${f.endTime}`).getTime()
      if (end <= start) end += 24 * 3600e3 // ends after midnight
    }
    const cap = f.capacity.trim() ? Math.floor(Number(f.capacity)) : null
    if (cap !== null && (!Number.isFinite(cap) || cap < 1 || cap > 100000)) return setErr('Capacity should be a number from 1 up, or empty for no limit.')
    const p = { title: f.title.trim(), description: f.description.trim(), start, end, place: f.place.trim() || 'To be decided', capacity: cap }
    if (event) { updateEvent(event.id, p); toast('Event updated') }
    else { addEvent({ communityId: c.id, ...p }); toast('Event created') }
    onClose()
  }
  return (
    <Modal title={event ? 'Edit event' : 'New event'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} id="event-save">{event ? 'Save' : 'Create'}</button></>}>
      <label className="field"><span>Name</span><input className="input" autoFocus value={f.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} placeholder="e.g. Saturday build night" /></label>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
        <label className="field"><span>Date</span><input type="date" className="input" value={f.date} onChange={(e) => set({ date: e.target.value })} /></label>
        <label className="field"><span>Starts</span><input type="time" className="input" value={f.time} onChange={(e) => set({ time: e.target.value })} /></label>
        <label className="field"><span>Ends</span><input type="time" className="input" value={f.endTime} onChange={(e) => set({ endTime: e.target.value })} /></label>
        <label className="field"><span>Capacity</span><input type="number" min={1} className="input" value={f.capacity} onChange={(e) => set({ capacity: e.target.value })} placeholder="No limit" /></label>
      </div>
      <label className="field"><span>Place</span><input className="input" value={f.place} onChange={(e) => set({ place: e.target.value })} placeholder="e.g. TT 4th floor lab, or Online" /></label>
      <label className="field"><span>Details</span><textarea className="textarea" value={f.description} onChange={(e) => set({ description: e.target.value })} /></label>
      {err && <div className="err">{err}</div>}
    </Modal>
  )
}

function CheckInModal({ e, onClose }: { e: ClubEvent; onClose: () => void }) {
  const checkIn = useStore((s) => s.checkIn)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async () => {
    setBusy(true)
    const r = await checkIn(e.id, code)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    toast("You're checked in")
    onClose()
  }
  return (
    <Modal title={`Check in to ${e.title}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={go} disabled={busy || code.trim().length < 4} id="checkin-go">Check in</button></>}>
      <p className="muted">Type the code the organisers are showing at the venue.</p>
      <input className="input checkin-input" autoFocus value={code} onChange={(ev) => { setCode(ev.target.value.toUpperCase()); setErr('') }} onKeyDown={(ev) => ev.key === 'Enter' && go()} maxLength={12} placeholder="CODE" aria-label="Check-in code" />
      {err && <div className="err">{err}</div>}
    </Modal>
  )
}

/** Organisers put this on a projector or phone screen at the venue. */
function ShowCode({ e, onClose }: { e: ClubEvent; onClose: () => void }) {
  return (
    <Modal title="Check-in code" onClose={onClose}>
      <p className="muted">Show this at the venue. Members open the event and press Check in. It works from 2 hours before the start until 2 hours after the end.</p>
      <div className="qr-code" aria-live="polite">{e.checkinCode ?? 'Loading…'}</div>
      <button className="btn" style={{ justifySelf: 'center' }} onClick={async () => { if (e.checkinCode && await copyText(e.checkinCode)) toast('Code copied') }}>Copy code</button>
    </Modal>
  )
}

function Attendees({ e, c, onClose }: { e: ClubEvent; c: Community; onClose: () => void }) {
  const s = useStore()
  const meId = s.meId!
  const manage = can(s, c.id, meId, 'manage_events')
  const attended = new Set(e.attended ?? [])
  const people = [...e.going].sort((a, b) => (a === meId ? -1 : b === meId ? 1 : 0))
  const exportCsv = () => {
    const rows: (string | number)[][] = [['Name', 'Nickname', 'Role', 'RSVP', 'Attended']]
    for (const g of e.going) {
      const m = s.memberships.find((x) => x.communityId === c.id && x.userId === g)
      const u = s.users.find((x) => x.id === g)
      rows.push([u?.name ?? '', m?.alias ?? u?.nickname ?? '', c.roles.find((r) => r.id === m?.roleId)?.name ?? '', 'Going', attended.has(g) ? 'Yes' : 'No'])
    }
    download(`${slug(e.title)}-attendees.csv`, toCsv(rows), 'text/csv')
  }
  return (
    <Modal title={<span className="row"><Users size={18} /> {e.title}</span>} onClose={onClose}
      footer={manage ? <><button className="btn" onClick={exportCsv} id="attendee-csv"><Download size={15} /> Export CSV</button><button className="btn primary" onClick={onClose}>Done</button></> : undefined}>
      <div className="faint">{people.length} going{e.capacity ? ` of ${e.capacity}` : ''} · {attended.size} checked in · {new Date(e.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
      <div className="list" id="going-list">
        {people.map((g) => {
          const m = s.memberships.find((x) => x.communityId === c.id && x.userId === g)
          const role = c.roles.find((r) => r.id === m?.roleId)
          return (
            <div key={g} className="li">
              <UserAvatar id={g} size={34} />
              <div className="grow li-title"><Name id={g} cid={c.id} showReal={false} />{g === meId && <span className="faint"> (you)</span>}</div>
              {role && <span className="tag" style={{ color: role.color }}>{role.name}</span>}
              {manage ? (
                <label className="row" style={{ gap: 6 }}>
                  <input type="checkbox" checked={attended.has(g)} onChange={(ev) => s.setAttended(e.id, g, ev.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
                  <span className="faint">Attended</span>
                </label>
              ) : attended.has(g) && <span className="tag ok"><Check size={12} /> Attended</span>}
            </div>
          )
        })}
      </div>
    </Modal>
  )
}

function EventCard({ e, c, focused, onEdit, onDelete, onWho, onCheckIn, onCode, onOd }: {
  e: ClubEvent; c: Community; focused: boolean
  onEdit: () => void; onDelete: () => void; onWho: () => void; onCheckIn: () => void; onCode: () => void; onOd: () => void
}) {
  const meId = useStore((s) => s.meId)!
  const manage = useStore((s) => can(s, c.id, s.meId, 'manage_events'))
  const toggleGoing = useStore((s) => s.toggleGoing)
  const d = new Date(e.start)
  const going = e.going.includes(meId)
  const here = (e.attended ?? []).includes(meId)
  const full = !!e.capacity && e.going.length >= e.capacity
  const upcoming = endOf(e) >= Date.now()
  // check-in waits for the faculty advisor when the club asks for event approval
  const approval = useApprovalOpen(c.id, e.id)
  const open = checkInOpen(e) && approval.open
  const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return (
    <section className={'card glass' + (focused ? ' focused' : '')} id={'event-' + e.id} ref={(el) => { if (focused) el?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="glass-soft" style={{ width: 58, textAlign: 'center', padding: '6px 0', flex: 'none' }}>
          <div className="faint" style={{ fontWeight: 700 }}>{d.toLocaleDateString(undefined, { month: 'short' })}</div>
          <div className="big-num" style={{ fontSize: 26 }}>{d.getDate()}</div>
        </div>
        <div className="grow" style={{ minWidth: 0 }}>
          <h3>{e.title}</h3>
          <div className="faint">{d.toLocaleDateString(undefined, { weekday: 'long' })}, {time(e.start)}{e.end ? ` to ${time(e.end)}` : ''}</div>
          <div className="faint row" style={{ gap: 4 }}><MapPin size={13} /> {e.place}</div>
        </div>
        <button className="icon-btn sm" onClick={() => download(`${slug(e.title)}.ics`, toIcs(e), 'text/calendar')} aria-label="Add to calendar" title="Add to calendar"><CalendarPlus size={15} /></button>
        {manage && <button className="icon-btn sm" onClick={onEdit} aria-label="Edit event"><Pencil size={15} /></button>}
        {manage && <button className="icon-btn sm" onClick={onDelete} aria-label="Cancel event"><Trash2 size={15} /></button>}
      </div>
      <ApprovalBadge cid={c.id} eventId={e.id} />
      {e.description && <p className="muted">{e.description}</p>}
      <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="going-btn" onClick={onWho} aria-label={`See who is going to ${e.title}`} disabled={e.going.length === 0}>
          <div className="avstack">{e.going.slice(0, 5).map((g) => <UserAvatar key={g} id={g} size={26} />)}</div>
          <span>{e.going.length}{e.capacity ? `/${e.capacity}` : ''} going{(e.attended?.length ?? 0) > 0 ? ` · ${e.attended!.length} came` : ''}</span>
        </button>
        <div className="row" style={{ gap: 6 }}>
          {manage && e.start < Date.now() && approval.open && <button className="btn sm" onClick={onOd} id={`od-${e.id}`}><FileCheck2 size={14} /> OD sheet</button>}
          {manage && open && <button className="btn sm" onClick={onCode}><QrCode size={14} /> Show code</button>}
          {open && !here && <button className="btn sm primary" onClick={onCheckIn} id={'checkin-' + e.id}><KeyRound size={14} /> Check in</button>}
          {here && <span className="tag ok"><Check size={12} /> Checked in</span>}
          {upcoming && e.start > Date.now() && !here && (
            <button className={'btn sm' + (going ? '' : ' primary')} disabled={!going && full} aria-pressed={going}
              onClick={() => { const r = toggleGoing(e.id); if (!r.ok) toast(r.error, 'bad') }}>
              {going ? <><Check size={14} /> Going</> : full ? 'Full' : "I'm going"}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

export function CEvents() {
  const c = useCommunity()
  const events = useStore((s) => s.events)
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_events'))
  const deleteEvent = useStore((s) => s.deleteEvent)
  const focus = useStore((s) => s.focus)
  const [making, setMaking] = useState(false)
  const [editing, setEditing] = useState<ID | null>(null)
  const [del, setDel] = useState<ID | null>(null)
  const [who, setWho] = useState<ID | null>(null)
  const [checking, setChecking] = useState<ID | null>(null)
  const [code, setCode] = useState<ID | null>(null)
  const [focusId, setFocusId] = useState<ID | null>(null)
  const [od, setOd] = useState<ID | null>(null)
  const odLoad = useCallback(() => localOdSheet(od!), [od])
  useEffect(() => {
    if (focus?.kind !== 'event') return
    setFocusId(focus.id)
    useStore.setState((s) => { s.focus = null })
    const t = setTimeout(() => setFocusId(null), 4000)
    return () => clearTimeout(t)
  }, [focus])
  const list = useMemo(() => events.filter((e) => e.communityId === c?.id).sort((a, b) => a.start - b.start), [events, c?.id])
  if (!c) return null
  const now = Date.now()
  const upcoming = list.filter((e) => endOf(e) >= now)
  const past = list.filter((e) => endOf(e) < now).reverse()
  const find = (id: ID | null) => (id ? list.find((x) => x.id === id) : undefined)
  const card = (e: ClubEvent) => (
    <EventCard key={e.id} e={e} c={c} focused={focusId === e.id}
      onEdit={() => setEditing(e.id)} onDelete={() => setDel(e.id)} onWho={() => setWho(e.id)} onCheckIn={() => setChecking(e.id)} onCode={() => setCode(e.id)} onOd={() => setOd(e.id)} />
  )
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Events</h1><p>{upcoming.length} coming up in {c.name}.</p></div>
        {canManage && <button className="btn primary" onClick={() => setMaking(true)} id="new-event"><Plus size={16} /> New event</button>}
      </div>
      {upcoming.length === 0 && <div className="glass"><Empty icon={<CalendarDays size={28} />} title="Nothing planned">{canManage ? 'Create the first event.' : 'Heads and core can create events.'}</Empty></div>}
      <div className="cards">{upcoming.map(card)}</div>
      {past.length > 0 && <><div className="section-title">Past</div><div className="cards" style={{ opacity: 0.8 }}>{past.map(card)}</div></>}
      {making && <EventForm c={c} onClose={() => setMaking(false)} />}
      {find(editing) && <EventForm c={c} event={find(editing)} onClose={() => setEditing(null)} />}
      {find(who) && <Attendees e={find(who)!} c={c} onClose={() => setWho(null)} />}
      {find(checking) && <CheckInModal e={find(checking)!} onClose={() => setChecking(null)} />}
      {find(code) && <ShowCode e={find(code)!} onClose={() => setCode(null)} />}
      {od && <OdSheetModal communityId={c.id} load={odLoad} onClose={() => setOd(null)} />}
      {del && <Confirm title="Cancel this event?" body="It is removed for everyone." action="Cancel event" danger onYes={() => { deleteEvent(del); toast('Event cancelled') }} onClose={() => setDel(null)} />}
    </div>
  )
}

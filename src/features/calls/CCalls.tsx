/** Club → Calls: voice rooms with real audio. Join a room, talk, leave. */
import { Headphones, HeadphoneOff, Mic, MicOff, PhoneCall, PhoneOff, Plus, Trash2, Volume2, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Name, UserAvatar } from '../../app/common'
import { can, useCommunity, useStore } from '../../core/store'
import type { Community, ID } from '../../core/types'
import { Confirm, Empty, Modal, toast } from '../../shared/ui'
import { MAX_IN_ROOM } from './mesh'
import { joinRoom, useCall, useRoomPeople } from './store'

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.floor((now - since) / 1000))
  const h = Math.floor(s / 3600)
  return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{h ? `${h}:` : ''}{String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')}:{String(s % 60).padStart(2, '0')}</span>
}

function RoomRow({ c, id, name, onDelete }: { c: Community; id: ID; name: string; onDelete?: () => void }) {
  const people = useRoomPeople(id)
  const here = useCall((s) => s.room === id)
  const joining = useCall((s) => s.room === id && s.status === 'joining')
  const users = [...new Set(people.map((p) => p.userId))]
  return (
    <div className={'li room-row' + (here ? ' here' : '')} data-room={id}>
      <span className="card-icon"><Volume2 size={18} /></span>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="li-title">{name}</div>
        <div className="li-sub">{people.length ? `${people.length} in the room` : 'Empty'}</div>
      </div>
      <div className="avstack hide-sm">{users.slice(0, 6).map((u) => <UserAvatar key={u} id={u} size={26} />)}</div>
      {onDelete && !people.length && <button className="icon-btn sm" onClick={onDelete} aria-label={`Delete ${name}`}><Trash2 size={15} /></button>}
      {here ? <span className="tag ok">{joining ? 'Joining…' : 'You are here'}</span>
        : <button className="btn sm primary" id={'join-' + id} disabled={people.length >= MAX_IN_ROOM} onClick={() => void joinRoom(c.id, id)}><PhoneCall size={14} /> {people.length >= MAX_IN_ROOM ? 'Full' : 'Join'}</button>}
    </div>
  )
}

function InCall({ c }: { c: Community }) {
  const call = useCall()
  const room = c.channels.find((x) => x.id === call.room)
  if (!room || call.cid !== c.id) return null
  return (
    <section className="card glass" id="in-call">
      <div className="card-head">
        <h3 className="row"><span className="dot" style={{ background: call.status === 'in' ? 'var(--ok)' : 'var(--warn)' }} /> {room.name}</h3>
        <span className="faint">{call.status === 'in' ? <Elapsed since={call.since} /> : 'Connecting…'}</span>
      </div>
      <div className="call-grid">
        {call.people.map((p) => {
          const mine = p.key === call.myKey
          const st = mine ? 'connected' : call.states[p.key] ?? 'connecting'
          return (
            <div key={p.key} className={'call-tile' + (call.speaking[p.key] && !p.muted ? ' speaking' : '') + (st !== 'connected' ? ' dim' : '')} data-peer={p.key}>
              <UserAvatar id={p.userId} size={64} />
              <div className="who">
                {(mine ? call.muted : p.muted) && <MicOff size={14} color="var(--bad)" aria-label="Muted" />}
                {(mine ? call.deafened : p.deafened) && <HeadphoneOff size={14} color="var(--bad)" aria-label="Deafened" />}
                <Name id={p.userId} cid={c.id} showReal={false} />{mine && ' (you)'}
              </div>
              {st !== 'connected' && <div className="call-state">{st === 'failed' ? <><WifiOff size={13} /> Can't connect</> : st === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}</div>}
            </div>
          )
        })}
      </div>
      {call.people.some((p) => call.states[p.key] === 'failed') && <div className="faint">Someone can't connect. On strict college Wi-Fi, calls need the relay server to be set up (see the PR notes).</div>}
      <div className="row call-controls">
        <button className={'btn' + (call.muted ? ' danger-soft' : '')} id="call-mute" onClick={call.toggleMute} aria-pressed={call.muted}>{call.muted ? <><MicOff size={16} /> Unmute</> : <><Mic size={16} /> Mute</>}</button>
        <button className={'btn' + (call.deafened ? ' danger-soft' : '')} onClick={call.toggleDeafen} aria-pressed={call.deafened}>{call.deafened ? <><HeadphoneOff size={16} /> Undeafen</> : <><Headphones size={16} /> Deafen</>}</button>
        <button className="btn danger" id="call-leave" onClick={call.leave}><PhoneOff size={16} /> Leave</button>
      </div>
    </section>
  )
}

export function CCalls() {
  const c = useCommunity()
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_channels'))
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [del, setDel] = useState<ID | null>(null)
  if (!c) return null
  const rooms = c.channels.filter((x) => x.kind === 'voice')
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Calls</h1><p>Voice rooms for {c.name}. Up to {MAX_IN_ROOM} people per room.</p></div>
        {canManage && <button className="btn" onClick={() => setAdding(true)} id="room-new"><Plus size={16} /> New room</button>}
      </div>
      <InCall c={c} />
      {!rooms.length ? <div className="glass"><Empty icon={<Volume2 size={28} />} title="No voice rooms">{canManage ? 'Add one to start talking.' : 'Heads can add voice rooms.'}</Empty></div> : (
        <section className="card glass">
          <div className="list">{rooms.map((r) => <RoomRow key={r.id} c={c} id={r.id} name={r.name} onDelete={canManage ? () => setDel(r.id) : undefined} />)}</div>
        </section>
      )}
      {adding && (
        <Modal title="New voice room" onClose={() => setAdding(false)} footer={<><button className="btn" onClick={() => setAdding(false)}>Cancel</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => { useStore.getState().addChannel(c.id, name.trim(), 'voice'); setName(''); setAdding(false); toast('Room added') }}>Add room</button></>}>
          <label className="field"><span>Name</span><input className="input" autoFocus value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="e.g. Build night" /></label>
        </Modal>
      )}
      {del && <Confirm title="Delete this room?" body="It is removed for everyone." action="Delete" danger onYes={() => { useStore.getState().deleteChannel(c.id, del); toast('Room deleted') }} onClose={() => setDel(null)} />}
    </div>
  )
}

/** Small bar in the top bar while you are in a call anywhere in the app. */
export function CallBar() {
  const call = useCall()
  const c = useStore((s) => s.communities.find((x) => x.id === call.cid))
  const go = useStore((s) => s.go)
  if (call.status === 'idle' || !c) return null
  const room = c.channels.find((x) => x.id === call.room)
  return (
    <div className="call-pill glass" id="call-bar">
      <span className="dot" style={{ background: call.status === 'in' ? 'var(--ok)' : 'var(--warn)' }} />
      <button className="btn ghost sm" style={{ padding: '0 4px' }} onClick={() => go('c:calls', c.id)}>
        <span className="clip" style={{ maxWidth: 150 }}>{room?.name} · {c.name}</span>
      </button>
      <button className={'icon-btn sm' + (call.muted ? ' on' : '')} onClick={call.toggleMute} aria-label={call.muted ? 'Unmute' : 'Mute'}>{call.muted ? <MicOff size={16} /> : <Mic size={16} />}</button>
      <button className="icon-btn sm" style={{ color: 'var(--bad)' }} onClick={call.leave} aria-label="Leave call"><PhoneOff size={16} /></button>
    </div>
  )
}

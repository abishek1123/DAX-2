import { Headphones, HeadphoneOff, Mic, MicOff, MonitorUp, PhoneCall, PhoneOff, Plus, Trash2, Video, VideoOff, Volume2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Name, UserAvatar } from '../app/common'
import { can, useCommunity, useStore } from '../core/store'
import type { ID } from '../core/types'
import { Confirm, Modal } from '../shared/ui'

/** People shown as already in a room. Sample presence, stable per room, since calls are not live yet. */
function usePresence(cid: ID, channelId: ID) {
  const memberships = useStore((s) => s.memberships)
  const meId = useStore((s) => s.meId)
  return useMemo(() => {
    const others = memberships.filter((m) => m.communityId === cid && m.userId !== meId)
    let h = 0
    for (const ch of channelId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    const k = h % 3 // 0 to 2 people
    return others.filter((_, i) => (i + h) % 3 === 0).slice(0, k).map((m) => m.userId)
  }, [memberships, cid, channelId, meId])
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.floor((now - since) / 1000))
  return <span className="nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>
}

function RoomRow({ cid, id, name, active, onJoin, onDelete, disabled }: { cid: ID; id: ID; name: string; active: boolean; onJoin: () => void; onDelete?: () => void; disabled?: boolean }) {
  const present = usePresence(cid, id)
  return (
    <div className="li" style={{ padding: 12 }}>
      <span className="card-icon"><Volume2 size={18} /></span>
      <div className="grow">
        <div className="li-title">{name}</div>
        <div className="li-sub">{present.length + (active ? 1 : 0)} in the room</div>
      </div>
      <div className="avstack hide-sm">{present.map((p) => <UserAvatar key={p} id={p} size={26} />)}</div>
      {onDelete && <button className="icon-btn sm" onClick={onDelete} aria-label={`Delete ${name}`}><Trash2 size={15} /></button>}
      {active ? <span className="tag ok">You are here</span> : <button className="btn sm primary" onClick={onJoin} disabled={disabled}><PhoneCall size={14} /> Join</button>}
    </div>
  )
}

export function CCalls() {
  const c = useCommunity()
  const call = useStore((s) => s.call)
  const meId = useStore((s) => s.meId)!
  const canStart = useStore((s) => can(s, s.communityId, s.meId, 'start_calls'))
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_channels'))
  const { joinCall, leaveCall, toggleCall, addChannel, deleteChannel } = useStore.getState()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [del, setDel] = useState<ID | null>(null)
  const [speaking, setSpeaking] = useState<ID | null>(null)
  const inHere = call && c && call.communityId === c.id ? call : null
  const room = inHere ? c!.channels.find((x) => x.id === inHere.channelId) : null
  const present = usePresence(c?.id ?? '', inHere?.channelId ?? '')
  const people = inHere ? [meId, ...present] : []

  useEffect(() => {
    if (!inHere) return
    const t = setInterval(() => {
      const pool = [...present, ...(inHere.muted ? [] : [meId])]
      setSpeaking(pool.length && Math.random() > 0.35 ? pool[Math.floor(Math.random() * pool.length)]! : null)
    }, 1400)
    return () => clearInterval(t)
  }, [inHere, present, meId])

  if (!c) return null
  const rooms = c.channels.filter((x) => x.kind === 'voice')

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Calls</h1><p>Drop into a room to talk. Calls are a preview here: audio and video come when we connect the backend.</p></div>
        {canManage && <button className="btn" onClick={() => setAdding(true)}><Plus size={16} /> New room</button>}
      </div>

      {inHere && room && (
        <section className="card glass">
          <div className="card-head"><h3><span className="dot" style={{ background: 'var(--ok)' }} /> {room.name}</h3><span className="faint"><Elapsed since={inHere.since} /></span></div>
          <div className="call-grid">
            {people.map((p) => (
              <div key={p} className={'call-tile' + (speaking === p ? ' speaking' : '')}>
                {p === meId && inHere.camera ? (
                  <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg, var(--blob1), var(--blob3))', display: 'grid', placeItems: 'center' }}>
                    <span className="faint" style={{ color: 'var(--ink)' }}>Camera preview</span>
                  </div>
                ) : <UserAvatar id={p} size={64} />}
                <div className="who">
                  {p === meId && inHere.muted && <MicOff size={14} color="var(--bad)" />}
                  <Name id={p} cid={c.id} showReal={false} />{p === meId && ' (you)'}
                </div>
              </div>
            ))}
            {inHere.sharing && (
              <div className="call-tile" style={{ gridColumn: 'span 2' }}>
                <div style={{ textAlign: 'center' }}><MonitorUp size={28} /><div className="faint">You are sharing your screen</div></div>
              </div>
            )}
          </div>
          <div className="call-bar">
            <button className={'icon-btn' + (inHere.muted ? ' off' : '')} onClick={() => toggleCall('muted')} aria-label={inHere.muted ? 'Unmute' : 'Mute'} aria-pressed={inHere.muted}>{inHere.muted ? <MicOff size={20} /> : <Mic size={20} />}</button>
            <button className={'icon-btn' + (inHere.deafened ? ' off' : '')} onClick={() => toggleCall('deafened')} aria-label={inHere.deafened ? 'Undeafen' : 'Deafen'} aria-pressed={inHere.deafened}>{inHere.deafened ? <HeadphoneOff size={20} /> : <Headphones size={20} />}</button>
            <button className={'icon-btn' + (inHere.camera ? ' on' : '')} onClick={() => toggleCall('camera')} aria-label={inHere.camera ? 'Turn camera off' : 'Turn camera on'} aria-pressed={inHere.camera}>{inHere.camera ? <Video size={20} /> : <VideoOff size={20} />}</button>
            <button className={'icon-btn' + (inHere.sharing ? ' on' : '')} onClick={() => toggleCall('sharing')} aria-label={inHere.sharing ? 'Stop sharing' : 'Share screen'} aria-pressed={inHere.sharing}><MonitorUp size={20} /></button>
            <button className="icon-btn leave" onClick={leaveCall} aria-label="Leave call" id="leave-call"><PhoneOff size={20} /></button>
          </div>
        </section>
      )}

      <section className="card glass">
        <div className="card-head"><h3>Rooms</h3>{!canStart && <span className="faint">Your role cannot start calls</span>}</div>
        <div className="list">
          {rooms.map((r) => (
            <RoomRow key={r.id} cid={c.id} id={r.id} name={r.name} active={inHere?.channelId === r.id}
              disabled={!canStart} onJoin={() => joinCall(c.id, r.id)} onDelete={canManage ? () => setDel(r.id) : undefined} />
          ))}
          {rooms.length === 0 && <div className="faint">No rooms yet.</div>}
        </div>
      </section>

      {adding && (
        <Modal title="New voice room" onClose={() => setAdding(false)} footer={<><button className="btn" onClick={() => setAdding(false)}>Cancel</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => { addChannel(c.id, name, 'voice'); setName(''); setAdding(false) }}>Create</button></>}>
          <label className="field"><span>Room name</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Study room" maxLength={30} /></label>
        </Modal>
      )}
      {del && <Confirm title="Delete this room?" body="Anyone in it is disconnected." action="Delete" danger onYes={() => deleteChannel(c.id, del)} onClose={() => setDel(null)} />}
    </div>
  )
}

/**
 * Call setup channel: who is in a room, and the WebRTC offers/answers/candidates between them.
 * - With the server: a private Supabase Realtime topic per room (call:<room id>), members only (see the
 *   voice_calls migration). Presence lists people; broadcast carries setup messages.
 * - Offline demo: a BroadcastChannel, so two tabs of the same browser can call each other.
 */
import { REMOTE, supabase } from '../../core/backend'
import type { ID } from '../../core/types'

export interface PeerMeta { key: string; userId: ID; muted: boolean; deafened: boolean; at: number }
export type SignalMsg = { from: string; to: string; kind: 'offer' | 'answer' | 'candidate' | 'restart'; data: unknown }

export interface Signal {
  /** Starts listening. With `me`, also shows you in the room. */
  open(me: PeerMeta | null): Promise<void>
  update(meta: PeerMeta): void
  send(msg: SignalMsg): void
  onPeers(cb: (peers: PeerMeta[]) => void): void
  onSignal(cb: (msg: SignalMsg) => void): void
  close(): void
}

export const makeSignal = (room: ID): Signal => (REMOTE ? new SupabaseSignal(room) : new LocalSignal(room))

class SupabaseSignal implements Signal {
  private ch: ReturnType<typeof supabase.channel> | null = null
  private peersCb: (p: PeerMeta[]) => void = () => {}
  private sigCb: (m: SignalMsg) => void = () => {}
  private me: PeerMeta | null = null
  private room: ID
  constructor(room: ID) { this.room = room }
  async open(me: PeerMeta | null) {
    this.me = me
    await supabase.realtime.setAuth()
    const ch = supabase.channel('call:' + this.room, { config: { private: true, broadcast: { self: false }, presence: { key: me?.key ?? '' } } })
    ch.on('presence', { event: 'sync' }, () => {
      const st = ch.presenceState<PeerMeta>()
      this.peersCb(Object.values(st).map((list) => list[0]!).filter(Boolean))
    })
    ch.on('broadcast', { event: 'sig' }, ({ payload }) => {
      const m = payload as SignalMsg
      if (this.me && m.to === this.me.key) this.sigCb(m)
    })
    await new Promise<void>((resolve, reject) => {
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve()
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error("Couldn't reach the call server. Check your connection."))
      })
    })
    this.ch = ch
    if (me) await ch.track(me)
  }
  update(meta: PeerMeta) { this.me = meta; void this.ch?.track(meta) }
  send(msg: SignalMsg) { void this.ch?.send({ type: 'broadcast', event: 'sig', payload: msg }) }
  onPeers(cb: (p: PeerMeta[]) => void) { this.peersCb = cb }
  onSignal(cb: (m: SignalMsg) => void) { this.sigCb = cb }
  close() { if (this.ch) { void this.ch.untrack(); void supabase.removeChannel(this.ch) } this.ch = null }
}

/** Same contract over BroadcastChannel, with a heartbeat standing in for presence. */
class LocalSignal implements Signal {
  private bc: BroadcastChannel | null = null
  private peers = new Map<string, PeerMeta>()
  private me: PeerMeta | null = null
  private timer: number | undefined
  private peersCb: (p: PeerMeta[]) => void = () => {}
  private sigCb: (m: SignalMsg) => void = () => {}
  private room: ID
  constructor(room: ID) { this.room = room }
  private emit() { this.peersCb([...(this.me ? [this.me] : []), ...this.peers.values()]) }
  async open(me: PeerMeta | null) {
    this.me = me
    const bc = new BroadcastChannel('dax-call-' + this.room)
    bc.onmessage = (e) => {
      const m = e.data as { t: 'hi' | 'bye' | 'who' | 'sig'; meta?: PeerMeta; sig?: SignalMsg }
      if (m.t === 'hi' && m.meta && m.meta.key !== this.me?.key) { this.peers.set(m.meta.key, { ...m.meta, at: Date.now() }); this.emit() }
      if (m.t === 'bye' && m.meta) { this.peers.delete(m.meta.key); this.emit() }
      if (m.t === 'who' && this.me) bc.postMessage({ t: 'hi', meta: this.me })
      if (m.t === 'sig' && m.sig && this.me && m.sig.to === this.me.key) this.sigCb(m.sig)
    }
    this.bc = bc
    bc.postMessage({ t: 'who' })
    const beat = () => {
      if (this.me) bc.postMessage({ t: 'hi', meta: this.me })
      const now = Date.now()
      let changed = false
      for (const [k, p] of this.peers) if (now - p.at > 6000) { this.peers.delete(k); changed = true }
      if (changed) this.emit()
    }
    beat()
    this.timer = window.setInterval(beat, 2000)
    this.emit()
  }
  update(meta: PeerMeta) { this.me = meta; this.bc?.postMessage({ t: 'hi', meta }); this.emit() }
  send(msg: SignalMsg) { this.bc?.postMessage({ t: 'sig', sig: msg }) }
  onPeers(cb: (p: PeerMeta[]) => void) { this.peersCb = cb }
  onSignal(cb: (m: SignalMsg) => void) { this.sigCb = cb }
  close() {
    window.clearInterval(this.timer)
    if (this.me) this.bc?.postMessage({ t: 'bye', meta: this.me })
    this.bc?.close(); this.bc = null; this.peers.clear()
  }
}

/** Relay servers for strict networks, from the "turn" edge function; public STUN when offline or not set up. */
export async function iceServers(room: ID): Promise<RTCIceServer[]> {
  const fallback: RTCIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }]
  if (!REMOTE) return fallback
  try {
    const { data, error } = await supabase.functions.invoke('turn', { body: { room } })
    if (error || !data?.iceServers) return fallback
    return data.iceServers as RTCIceServer[]
  } catch { return fallback }
}

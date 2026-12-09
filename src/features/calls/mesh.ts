/**
 * Peer-to-peer voice: every person in a room connects to every other (a "mesh"). Fine for voice up to
 * about 8 people, since each audio stream is only ~40 kbit/s. Bigger rooms would need an SFU server.
 *
 * Who offers: of any two people, the one whose key sorts higher sends the offer, so the two never
 * offer at the same time. Candidates that arrive before the offer/answer are queued.
 */
import type { PeerMeta, Signal, SignalMsg } from './signal'

export const MAX_IN_ROOM = 8

export type PeerState = 'connecting' | 'connected' | 'reconnecting' | 'failed'
export interface MeshEvents {
  peerState: (key: string, s: PeerState) => void
  level: (key: string, level: number) => void   // 0..1, for the speaking ring; key '' is you
}

/** Who sends the offer between two people. */
export const offersTo = (me: string, them: string) => me > them

interface Peer { pc: RTCPeerConnection; audio: HTMLAudioElement; queued: RTCIceCandidateInit[]; stopMeter?: () => void; restarts: number }

export class CallMesh {
  private peers = new Map<string, Peer>()
  private ctx: AudioContext | null = null
  private stopLocalMeter?: () => void
  private deafened = false

  private me: PeerMeta
  private stream: MediaStream
  private signal: Signal
  private ice: RTCIceServer[]
  private on: MeshEvents

  constructor(me: PeerMeta, stream: MediaStream, signal: Signal, ice: RTCIceServer[], on: MeshEvents) {
    this.me = me; this.stream = stream; this.signal = signal; this.ice = ice; this.on = on
    signal.onSignal((m) => void this.handle(m))
    this.ctx = typeof AudioContext !== 'undefined' ? new AudioContext() : null
    this.stopLocalMeter = this.meter(stream, '')
  }

  /** Called with everyone in the room (including you) whenever it changes. */
  sync(people: PeerMeta[]) {
    const others = people.filter((p) => p.key !== this.me.key).slice(0, MAX_IN_ROOM - 1)
    const keys = new Set(others.map((p) => p.key))
    for (const k of [...this.peers.keys()]) if (!keys.has(k)) this.drop(k)
    for (const p of others) if (!this.peers.has(p.key)) {
      this.peer(p.key)
      if (offersTo(this.me.key, p.key)) void this.offer(p.key)
    }
  }

  setMuted(m: boolean) { for (const t of this.stream.getAudioTracks()) t.enabled = !m }
  setDeafened(d: boolean) { this.deafened = d; for (const p of this.peers.values()) p.audio.muted = d }

  close() {
    for (const k of [...this.peers.keys()]) this.drop(k)
    this.stopLocalMeter?.()
    for (const t of this.stream.getTracks()) t.stop()
    void this.ctx?.close()
  }

  private peer(key: string): Peer {
    const existing = this.peers.get(key)
    if (existing) return existing
    const pc = new RTCPeerConnection({ iceServers: this.ice })
    for (const t of this.stream.getAudioTracks()) pc.addTrack(t, this.stream)
    const audio = new Audio()
    audio.autoplay = true
    audio.muted = this.deafened
    const p: Peer = { pc, audio, queued: [], restarts: 0 }
    pc.onicecandidate = (e) => { if (e.candidate) this.send(key, 'candidate', e.candidate.toJSON()) }
    pc.ontrack = (e) => {
      const s = e.streams[0] ?? new MediaStream([e.track])
      audio.srcObject = s
      void audio.play().catch(() => {})
      p.stopMeter?.()
      p.stopMeter = this.meter(s, key)
    }
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState
      if (st === 'connected') { p.restarts = 0; this.on.peerState(key, 'connected') }
      else if (st === 'disconnected') this.on.peerState(key, 'reconnecting')
      else if (st === 'failed') {
        // try a fresh route (for example through the relay) a couple of times before giving up
        if (p.restarts < 2) {
          p.restarts++
          this.on.peerState(key, 'reconnecting')
          if (offersTo(this.me.key, key)) void this.offer(key, true)
          else this.send(key, 'restart', null)
        } else this.on.peerState(key, 'failed')
      }
    }
    this.peers.set(key, p)
    this.on.peerState(key, 'connecting')
    return p
  }

  private async offer(key: string, restart = false) {
    const p = this.peer(key)
    const o = await p.pc.createOffer({ iceRestart: restart })
    await p.pc.setLocalDescription(o)
    this.send(key, 'offer', p.pc.localDescription?.toJSON())
  }

  private async handle(m: SignalMsg) {
    const key = m.from
    if (m.kind === 'restart') { if (offersTo(this.me.key, key) && this.peers.has(key)) await this.offer(key, true); return }
    const p = this.peer(key)
    try {
      if (m.kind === 'offer') {
        await p.pc.setRemoteDescription(m.data as RTCSessionDescriptionInit)
        await this.flush(p)
        const a = await p.pc.createAnswer()
        await p.pc.setLocalDescription(a)
        this.send(key, 'answer', p.pc.localDescription?.toJSON())
      } else if (m.kind === 'answer') {
        if (p.pc.signalingState === 'have-local-offer') { await p.pc.setRemoteDescription(m.data as RTCSessionDescriptionInit); await this.flush(p) }
      } else if (m.kind === 'candidate') {
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(m.data as RTCIceCandidateInit).catch(() => {})
        else p.queued.push(m.data as RTCIceCandidateInit)
      }
    } catch (e) { console.warn('call setup', e) }
  }

  private async flush(p: Peer) {
    const q = p.queued.splice(0)
    for (const c of q) await p.pc.addIceCandidate(c).catch(() => {})
  }

  private send(to: string, kind: SignalMsg['kind'], data: unknown) { this.signal.send({ from: this.me.key, to, kind, data }) }

  private drop(key: string) {
    const p = this.peers.get(key)
    if (!p) return
    p.stopMeter?.()
    p.pc.close()
    p.audio.srcObject = null
    this.peers.delete(key)
  }

  /** Reports how loud a stream is, ~8 times a second. */
  private meter(stream: MediaStream, key: string) {
    const ctx = this.ctx
    if (!ctx || !stream.getAudioTracks().length) return () => {}
    const src = ctx.createMediaStreamSource(stream)
    const an = ctx.createAnalyser()
    an.fftSize = 512
    src.connect(an)
    const buf = new Uint8Array(an.fftSize)
    const t = window.setInterval(() => {
      an.getByteTimeDomainData(buf)
      let sum = 0
      for (const v of buf) { const x = (v - 128) / 128; sum += x * x }
      this.on.level(key, Math.min(1, Math.sqrt(sum / buf.length) * 4))
    }, 120)
    return () => { window.clearInterval(t); src.disconnect() }
  }
}

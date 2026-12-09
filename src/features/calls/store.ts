/** The one call you are in (it stays up while you move around the app), and who is in each room. */
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { REMOTE, supabase } from '../../core/backend'
import { useStore } from '../../core/store'
import type { ID } from '../../core/types'
import { CallMesh, MAX_IN_ROOM, type PeerState } from './mesh'
import { iceServers, makeSignal, type PeerMeta, type Signal } from './signal'

type Status = 'idle' | 'joining' | 'in'
interface S {
  status: Status
  cid: ID | null
  room: ID | null
  myKey: string
  people: PeerMeta[]
  states: Record<string, PeerState>
  speaking: Record<string, boolean>
  muted: boolean
  deafened: boolean
  since: number
  join: (cid: ID, room: ID) => Promise<{ ok: true } | { ok: false; error: string }>
  leave: () => void
  toggleMute: () => void
  toggleDeafen: () => void
}

let mesh: CallMesh | null = null
let signal: Signal | null = null
let logId: string | null = null
const tab = Math.random().toString(36).slice(2, 8)

export function micError(e: unknown): string {
  const n = (e as { name?: string })?.name
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'dax needs your microphone. Allow it in the browser (the icon next to the address bar) and try again.'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No microphone found. Plug one in and try again.'
  if (n === 'NotReadableError') return 'Your microphone is being used by another app.'
  return (e as Error)?.message || 'Could not start the call.'
}

export const useCall = create<S>()((set, get) => ({
  status: 'idle', cid: null, room: null, myKey: '', people: [], states: {}, speaking: {}, muted: false, deafened: false, since: 0,

  join: async (cid, room) => {
    if (get().room === room && get().status !== 'idle') return { ok: true }
    get().leave()
    const meId = useStore.getState().meId
    if (!meId) return { ok: false, error: 'Sign in first.' }
    if (!navigator.mediaDevices?.getUserMedia) return { ok: false, error: 'Calls need a secure (https) page and a recent browser.' }
    set({ status: 'joining', cid, room, people: [], states: {}, speaking: {}, muted: false, deafened: false })
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
    } catch (e) { set({ status: 'idle', cid: null, room: null }); return { ok: false, error: micError(e) } }
    const me: PeerMeta = { key: `${meId}:${tab}`, userId: meId, muted: false, deafened: false, at: Date.now() }
    const sig = makeSignal(room)
    let pending: PeerMeta[] = []
    sig.onPeers((people) => {
      // a full room: the latest arrival steps back out
      const sorted = [...people].sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1))
      if (sorted.length > MAX_IN_ROOM && sorted.findIndex((p) => p.key === me.key) >= MAX_IN_ROOM) {
        get().leave()
        void import('../../shared/ui').then(({ toast }) => toast(`This room is full (${MAX_IN_ROOM} people). Try another room.`, 'bad'))
        return
      }
      set({ people: sorted })
      if (mesh) mesh.sync(sorted); else pending = sorted
    })
    try {
      const [ice] = await Promise.all([iceServers(room), sig.open(me)])
      if (get().room !== room) { sig.close(); for (const t of stream.getTracks()) t.stop(); return { ok: true } } // left while joining
      signal = sig
      mesh = new CallMesh(me, stream, sig, ice, {
        peerState: (key, s) => set((x) => ({ states: { ...x.states, [key]: s } })),
        level: (key, lvl) => {
          const k = key || me.key
          const on = lvl > 0.09 && !(k === me.key && get().muted)
          if (get().speaking[k] !== on) set((x) => ({ speaking: { ...x.speaking, [k]: on } }))
        },
      })
      mesh.sync(pending.length ? pending : get().people)
      set({ status: 'in', myKey: me.key, since: Date.now() })
      if (REMOTE) void supabase.rpc('call_joined', { room }).then(({ data }) => { logId = (data as string) ?? null })
      return { ok: true }
    } catch (e) {
      sig.close(); for (const t of stream.getTracks()) t.stop()
      set({ status: 'idle', cid: null, room: null })
      return { ok: false, error: (e as Error).message }
    }
  },

  leave: () => {
    mesh?.close(); mesh = null
    signal?.close(); signal = null
    if (REMOTE && logId) void supabase.rpc('call_left', { entry: logId })
    logId = null
    set({ status: 'idle', cid: null, room: null, people: [], states: {}, speaking: {}, myKey: '' })
  },

  toggleMute: () => {
    const muted = !get().muted
    mesh?.setMuted(muted)
    set({ muted })
    publish()
  },
  toggleDeafen: () => {
    const deafened = !get().deafened
    mesh?.setDeafened(deafened)
    // deafening also mutes, like most voice apps
    if (deafened && !get().muted) { mesh?.setMuted(true); set({ muted: true }) }
    set({ deafened })
    publish()
  },
}))

function publish() {
  const s = useCall.getState()
  const me = s.people.find((p) => p.key === s.myKey)
  if (me && signal) signal.update({ ...me, muted: s.muted, deafened: s.deafened })
}

// leaving the page ends the call cleanly
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => useCall.getState().leave())

/** Who is in a room right now, without joining it. */
export function useRoomPeople(room: ID, live = true): PeerMeta[] {
  const inRoom = useCall((s) => (s.room === room ? s.people : null))
  const [people, setPeople] = useState<PeerMeta[]>([])
  useEffect(() => {
    if (!live || inRoom) return
    const sig = makeSignal(room)
    sig.onPeers(setPeople)
    void sig.open(null).catch(() => {})
    return () => sig.close()
  }, [room, live, inRoom])
  return inRoom ?? people
}

export async function joinRoom(cid: ID, room: ID) {
  const r = await useCall.getState().join(cid, room)
  if (!r.ok) void import('../../shared/ui').then(({ toast }) => toast(r.error, 'bad'))
}

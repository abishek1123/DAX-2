/**
 * Faculty advisor state for the demo app. Mirrors the backend (advisor_invites, events.approval,
 * communities.require_event_approval); replaced by Supabase reads once the overhaul's sync lands.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { inviteCode } from '../../core/util'

export type Approval = 'none' | 'pending' | 'approved' | 'rejected'
export interface Advisor { name: string; email: string; since: number }
export interface Invite { code: string; email: string; expires: number }
export interface Decision { status: 'approved' | 'rejected'; note: string; by: string; at: number }

interface S {
  advisors: Record<string, Advisor[]> // by club
  invites: Record<string, Invite[]>
  requireApproval: Record<string, boolean>
  decisions: Record<string, Decision> // by event
  invite: (cid: string, email: string) => { ok: true; code: string } | { ok: false; error: string }
  revoke: (cid: string, code: string) => void
  acceptDemo: (cid: string, code: string) => void
  remove: (cid: string, email: string) => void
  setRequire: (cid: string, on: boolean) => void
  decide: (eventId: string, approve: boolean, note: string, by: string) => void
}

export const useAdvisors = create<S>()(persist((set, get) => ({
  advisors: {}, invites: {}, requireApproval: {}, decisions: {},
  invite: (cid, email) => {
    const e = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false, error: 'Enter the advisor\'s email address.' }
    const live = (get().invites[cid] ?? []).filter((i) => i.expires > Date.now())
    if ((get().advisors[cid] ?? []).length + live.length >= 3) return { ok: false, error: 'A club can have up to 3 faculty advisors, including open invites.' }
    const code = inviteCode()
    set((s) => ({ invites: { ...s.invites, [cid]: [...live, { code, email: e, expires: Date.now() + 14 * 864e5 }] } }))
    return { ok: true, code }
  },
  revoke: (cid, code) => set((s) => ({ invites: { ...s.invites, [cid]: (s.invites[cid] ?? []).filter((i) => i.code !== code) } })),
  acceptDemo: (cid, code) => {
    const inv = (get().invites[cid] ?? []).find((i) => i.code === code)
    if (!inv) return
    const name = 'Dr. ' + inv.email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    set((s) => ({
      invites: { ...s.invites, [cid]: (s.invites[cid] ?? []).filter((i) => i.code !== code) },
      advisors: { ...s.advisors, [cid]: [...(s.advisors[cid] ?? []), { name, email: inv.email, since: Date.now() }] },
    }))
  },
  remove: (cid, email) => set((s) => ({ advisors: { ...s.advisors, [cid]: (s.advisors[cid] ?? []).filter((a) => a.email !== email) } })),
  setRequire: (cid, on) => set((s) => ({ requireApproval: { ...s.requireApproval, [cid]: on } })),
  decide: (eventId, approve, note, by) => set((s) => ({ decisions: { ...s.decisions, [eventId]: { status: approve ? 'approved' : 'rejected', note: note.trim(), by, at: Date.now() } } })),
}), { name: 'dax.advisors' }))

/** Same rule as private.events_approval(): approval applies when the club asks for it and has an advisor. */
export function approvalOf(s: Pick<S, 'advisors' | 'requireApproval' | 'decisions'>, cid: string, eventId: string): { status: Approval; decision?: Decision } {
  const d = s.decisions[eventId]
  if (d) return { status: d.status, decision: d }
  const applies = !!s.requireApproval[cid] && (s.advisors[cid] ?? []).length > 0
  return { status: applies ? 'pending' : 'none' }
}

/** Is check-in / the OD sheet open for this event (approved, or no approval needed)? */
export function useApprovalOpen(cid: string, eventId: string) {
  const a = useAdvisors()
  const s = approvalOf(a, cid, eventId)
  return { open: s.status === 'none' || s.status === 'approved', approvedBy: s.status === 'approved' ? s.decision?.by : undefined, approvedAt: s.decision?.at }
}

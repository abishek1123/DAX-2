/**
 * Demo adapter: builds an OD sheet from the in-browser store until the Supabase wiring lands.
 * With the backend this is replaced by rpc('od_sheet') / rpc('od_remind_missing') and the student_ids table.
 */
import { useStore } from '../../core/store'
import type { ID } from '../../core/types'
import { approvalOf, useAdvisors } from '../advisor/store'
import { cleanRegNo, type OdSheet } from './sheet'

export interface StudentId { reg_no: string; programme: string; year: number | null }
const KEY = 'dax.studentIds'
const all = (): Record<string, StudentId> => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} }
}
export const getStudentId = (userId: ID): StudentId | null => all()[userId] ?? null
export function saveStudentId(userId: ID, v: StudentId) {
  localStorage.setItem(KEY, JSON.stringify({ ...all(), [userId]: { ...v, reg_no: cleanRegNo(v.reg_no), programme: v.programme.trim() } }))
}

export async function localOdSheet(eventId: ID): Promise<OdSheet> {
  const s = useStore.getState()
  const e = s.events.find((x) => x.id === eventId)
  if (!e) throw new Error('Event not found.')
  const c = s.communities.find((x) => x.id === e.communityId)!
  const ap = approvalOf(useAdvisors.getState(), c.id, e.id)
  if (ap.status === 'pending' || ap.status === 'rejected') throw new Error('The faculty advisor has to approve this event before its OD sheet can be made.')
  const end = e.end ?? e.start + 3 * 3600_000
  const ids = all()
  // people who checked in, once check-in was used; otherwise everyone who said they were going
  const people = e.attended?.length ? e.attended : e.going
  const rows = people.map((u) => {
    const p = s.users.find((x) => x.id === u)
    const m = s.memberships.find((x) => x.communityId === c.id && x.userId === u)
    const a = (m?.answers ?? {}) as Record<string, unknown>
    const sid = ids[u]
    return {
      user_id: u,
      name: p?.name ?? 'Unknown',
      alias: m?.alias ?? p?.nickname ?? '',
      reg_no: sid?.reg_no || (typeof a.q_reg === 'string' ? cleanRegNo(a.q_reg) : ''),
      programme: sid?.programme || (typeof a.q_branch === 'string' ? a.q_branch : ''),
      year: sid?.year ? String(sid.year) : typeof a.q_year === 'string' ? a.q_year : '',
      checked_in_at: null,
    }
  }).sort((a, b) => (a.reg_no === '' ? 1 : 0) - (b.reg_no === '' ? 1 : 0) || a.reg_no.localeCompare(b.reg_no) || a.name.localeCompare(b.name))
  return {
    event: { id: e.id, title: e.title, place: e.place, starts_at: new Date(e.start).toISOString(), ends_at: new Date(end).toISOString(), od_from: new Date(e.start).toISOString(), od_to: new Date(end).toISOString(),
      ...(ap.decision ? { approved_by: ap.decision.by, approved_at: new Date(ap.decision.at).toISOString() } : {}) },
    club: { name: c.name, institution: c.verification?.institution ?? '', verified: c.verification?.status === 'verified' },
    rows,
    missing: rows.filter((r) => !r.reg_no).length,
    generated_at: new Date().toISOString(),
  }
}

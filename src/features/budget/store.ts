/** Demo budget store (browser only) with the same rules as the database. Replaced by Supabase once wired. */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '../../core/util'
import type { Budget, ClaimStatus, Line } from './model'

type R = { ok: true } | { ok: false; error: string }
interface S {
  budgets: Budget[]
  lines: Line[]
  addBudget: (b: Pick<Budget, 'community_id' | 'title' | 'planned' | 'note' | 'event_id'>, by: string) => string
  editBudget: (id: string, p: Partial<Pick<Budget, 'title' | 'planned' | 'note'>>) => void
  removeBudget: (id: string) => void
  addLine: (l: Omit<Line, 'id' | 'claim_status'> & { claim?: boolean }) => R
  removeLine: (id: string) => void
  submit: (id: string, hasAdvisor: boolean, by: string) => R
  decide: (id: string, approve: boolean, note: string, by: string) => R
  close: (id: string) => R
  review: (lineId: string, decision: 'approve' | 'reject' | 'reimbursed') => R
}

export const useBudgets = create<S>()(persist((set, get) => ({
  budgets: [], lines: [],
  addBudget: (b, by) => {
    const id = uid('b')
    set((s) => ({ budgets: [{ ...b, id, status: 'draft', decision_note: '', decided_by: null, created_by: by, created_at: Date.now() }, ...s.budgets] }))
    return id
  },
  editBudget: (id, p) => set((s) => ({ budgets: s.budgets.map((b) => (b.id === id && (b.status === 'draft' || b.status === 'rejected') ? { ...b, ...p } : b)) })),
  removeBudget: (id) => set((s) => ({ budgets: s.budgets.filter((b) => b.id !== id), lines: s.lines.filter((l) => l.budget_id !== id) })),
  addLine: ({ claim, ...l }) => {
    const b = get().budgets.find((x) => x.id === l.budget_id)
    if (!b) return { ok: false, error: 'Budget not found.' }
    if (b.status === 'closed') return { ok: false, error: 'This budget is closed.' }
    if (!(l.amount > 0)) return { ok: false, error: 'Enter an amount.' }
    if (!l.description.trim()) return { ok: false, error: 'Say what it was for.' }
    const claim_status: ClaimStatus = l.kind === 'expense' && (claim || l.paid_by) ? 'claimed' : 'none'
    set((s) => ({ lines: [...s.lines, { ...l, id: uid('l'), description: l.description.trim(), party: l.party.trim(), paid_by: l.kind === 'expense' ? l.paid_by : null, claim_status }] }))
    return { ok: true }
  },
  removeLine: (id) => set((s) => ({ lines: s.lines.filter((l) => l.id !== id) })),
  submit: (id, hasAdvisor, by) => {
    const b = get().budgets.find((x) => x.id === id)
    if (!b || !['draft', 'rejected'].includes(b.status)) return { ok: false, error: 'This budget was already submitted.' }
    if (b.planned <= 0) return { ok: false, error: 'Set the planned amount first.' }
    set((s) => ({ budgets: s.budgets.map((x) => (x.id === id ? { ...x, status: hasAdvisor ? 'submitted' : 'approved', decided_by: hasAdvisor ? null : by, decision_note: '' } : x)) }))
    return { ok: true }
  },
  decide: (id, approve, note, by) => {
    if (!approve && !note.trim()) return { ok: false, error: 'Say why, so the club can fix it.' }
    set((s) => ({ budgets: s.budgets.map((x) => (x.id === id && x.status === 'submitted' ? { ...x, status: approve ? 'approved' : 'rejected', decided_by: by, decision_note: note.trim() } : x)) }))
    return { ok: true }
  },
  close: (id) => {
    if (get().lines.some((l) => l.budget_id === id && (l.claim_status === 'claimed' || l.claim_status === 'approved'))) return { ok: false, error: 'Settle the open expense claims first.' }
    set((s) => ({ budgets: s.budgets.map((x) => (x.id === id ? { ...x, status: 'closed' } : x)) }))
    return { ok: true }
  },
  review: (lineId, d) => {
    const l = get().lines.find((x) => x.id === lineId)
    const next: ClaimStatus | null = !l ? null
      : d === 'approve' && l.claim_status === 'claimed' ? 'approved'
        : d === 'reject' && ['claimed', 'approved'].includes(l.claim_status) ? 'rejected'
          : d === 'reimbursed' && ['claimed', 'approved'].includes(l.claim_status) ? 'reimbursed' : null
    if (!next) return { ok: false, error: 'That claim can\'t move there.' }
    set((s) => ({ lines: s.lines.map((x) => (x.id === lineId ? { ...x, claim_status: next } : x)) }))
    return { ok: true }
  },
}), { name: 'dax.budgets' }))

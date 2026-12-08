/** Budget data shapes and pure maths, shared by the demo store, the Supabase adapter and tests. */
export type BudgetStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'closed'
export type LineKind = 'expense' | 'sponsor' | 'income'
export type ClaimStatus = 'none' | 'claimed' | 'approved' | 'rejected' | 'reimbursed'

export interface Budget {
  id: string; community_id: string; event_id: string | null; title: string; planned: number; status: BudgetStatus
  note: string; decision_note: string; decided_by: string | null; created_by: string; created_at: number
}
export interface Line {
  id: string; budget_id: string; kind: LineKind; category: string; description: string; party: string; amount: number
  on_date: string; receipt: string | null; receipt_name?: string; paid_by: string | null; claim_status: ClaimStatus; created_by: string
}

export const CATEGORIES = ['Food', 'Venue', 'Printing', 'Prizes', 'Travel', 'Equipment', 'Merch', 'Marketing', 'Sponsor', 'Fees', 'Other']

export const rupees = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })

/** Same maths as budget_summary() in the database. Rejected claims don't count as spent. */
export function totals(b: Pick<Budget, 'planned' | 'status'>, lines: Line[]) {
  const sum = (f: (l: Line) => boolean) => Math.round(lines.filter(f).reduce((a, l) => a + l.amount, 0) * 100) / 100
  const spent = sum((l) => l.kind === 'expense' && l.claim_status !== 'rejected')
  const sponsors = sum((l) => l.kind === 'sponsor')
  const income = sum((l) => l.kind === 'income')
  const owed = sum((l) => l.claim_status === 'claimed' || l.claim_status === 'approved')
  return { spent, sponsors, income, owed, balance: Math.round((sponsors + income - spent) * 100) / 100, over: (b.status === 'approved' || b.status === 'closed') && spent > b.planned }
}

/** CSV for the finance office / faculty: one row per line, with a totals block. */
export function budgetCsv(b: Budget, lines: Line[], name: (id: string | null) => string): string {
  const cell = (v: string | number) => { const s = String(v); return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` }
  const t = totals(b, lines)
  const rows: (string | number)[][] = [
    [`Budget: ${b.title}`], [`Status: ${b.status}`], [`Planned: ${b.planned}`], [],
    ['Date', 'Type', 'Category', 'Description', 'Vendor / sponsor', 'Amount (INR)', 'Paid by', 'Claim', 'Receipt'],
    ...[...lines].sort((x, y) => x.on_date.localeCompare(y.on_date)).map((l) => [
      l.on_date, l.kind, l.category, l.description, l.party, l.kind === 'expense' ? -l.amount : l.amount,
      l.paid_by ? name(l.paid_by) : '', l.claim_status === 'none' ? '' : l.claim_status, l.receipt ? 'yes' : '',
    ]),
    [], ['Spent', t.spent], ['Raised', t.sponsors + t.income], ['Balance', t.balance], ['Owed to members', t.owed],
  ]
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

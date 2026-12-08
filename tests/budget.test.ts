import { describe, expect, it } from 'vitest'
import { budgetCsv, rupees, totals, type Budget, type Line } from '../src/features/budget/model'

const b: Budget = { id: 'b', community_id: 'c', event_id: null, title: 'Hackathon', planned: 5000, status: 'approved', note: '', decision_note: '', decided_by: null, created_by: 'u', created_at: 0 }
const line = (p: Partial<Line>): Line => ({ id: Math.random().toString(), budget_id: 'b', kind: 'expense', category: 'Food', description: 'x', party: '', amount: 100, on_date: '2026-12-01', receipt: null, paid_by: null, claim_status: 'none', created_by: 'u', ...p })

describe('budget maths', () => {
  it('matches budget_summary(): rejected claims are not spent, owed counts open claims', () => {
    const t = totals(b, [
      line({ amount: 4000 }), line({ amount: 1500, paid_by: 'm', claim_status: 'approved' }), line({ amount: 999, paid_by: 'm', claim_status: 'rejected' }),
      line({ kind: 'sponsor', amount: 10000 }), line({ kind: 'income', amount: 250.5 }),
    ])
    expect(t).toEqual({ spent: 5500, sponsors: 10000, income: 250.5, owed: 1500, balance: 4750.5, over: true })
    expect(totals({ ...b, status: 'draft' }, [line({ amount: 9999 })]).over).toBe(false)
  })
  it('formats rupees the Indian way', () => {
    expect(rupees(1234567)).toBe('₹12,34,567')
    expect(rupees(250.5)).toBe('₹250.50')
  })
  it('exports a CSV with expenses negative and formulas defused', () => {
    const csv = budgetCsv(b, [line({ description: '=cmd()', amount: 200, paid_by: 'm', claim_status: 'claimed' }), line({ kind: 'sponsor', amount: 1000, party: 'Acme' })], (id) => (id === 'm' ? 'Mira' : ''))
    expect(csv).toContain(`"2026-12-01","expense","Food","'=cmd()","","-200","Mira","claimed",""`)
    expect(csv).toContain('"Balance","800"')
  })
})

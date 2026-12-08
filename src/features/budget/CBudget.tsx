import { Banknote, Download, HandCoins, Paperclip, PiggyBank, Plus, Receipt, Send, Trash2, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { isHead, useCommunity, useStore } from '../../core/store'
import { Select } from '../../shared/Select'
import { Confirm, Empty, Modal, toast } from '../../shared/ui'
import { shrinkImage } from '../../shared/wallpaper'
import { useAdvisors } from '../advisor/store'
import { budgetCsv, CATEGORIES, rupees, totals, type Budget, type Line, type LineKind } from './model'
import { useBudgets } from './store'

const STATUS: Record<Budget['status'], { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: '' }, submitted: { label: 'Awaiting advisor', cls: 'approval pending' },
  approved: { label: 'Approved', cls: 'approval ok' }, rejected: { label: 'Not approved', cls: 'approval bad' }, closed: { label: 'Closed', cls: '' },
}
const CLAIM: Record<Line['claim_status'], string> = { none: '', claimed: 'Waiting', approved: 'Approved, to pay', rejected: 'Not approved', reimbursed: 'Paid back' }
const today = () => new Date().toISOString().slice(0, 10)

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function readReceipt(f: File): Promise<string> {
  if (f.type.startsWith('image/')) return shrinkImage(f, 1200)
  if (f.type === 'application/pdf' && f.size <= 400_000) return new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f) })
  throw new Error('Receipts: a photo, or a PDF under 400 KB.')
}

/** Line entry form. Members filing a claim get a simpler version (expense only, paid by me). */
function LineForm({ budgetId, claim, onDone }: { budgetId: string; claim?: boolean; onDone: () => void }) {
  const meId = useStore((s) => s.meId)!
  const [f, setF] = useState({ kind: 'expense' as LineKind, category: claim ? 'Travel' : 'Food', description: '', party: '', amount: '', on_date: today(), paidByMe: !!claim })
  const [receipt, setReceipt] = useState<{ data: string; name: string } | null>(null)
  const [err, setErr] = useState('')
  const save = () => {
    const r = useBudgets.getState().addLine({
      budget_id: budgetId, kind: f.kind, category: f.category, description: f.description, party: f.party, amount: Math.round(Number(f.amount) * 100) / 100,
      on_date: f.on_date, receipt: receipt?.data ?? null, receipt_name: receipt?.name, paid_by: f.kind === 'expense' && f.paidByMe ? meId : null, created_by: meId, claim,
    })
    if (!r.ok) return setErr(r.error)
    toast(claim ? 'Claim filed' : 'Added'); onDone()
  }
  return (
    <div className="glass-soft" style={{ padding: 12, display: 'grid', gap: 10 }}>
      {!claim && (
        <div className="chips">{(['expense', 'sponsor', 'income'] as LineKind[]).map((k) => (
          <button key={k} className={'chip' + (f.kind === k ? ' on' : '')} onClick={() => setF({ ...f, kind: k, category: k === 'sponsor' ? 'Sponsor' : k === 'income' ? 'Fees' : 'Food' })}>
            {k === 'expense' ? 'Expense' : k === 'sponsor' ? 'Sponsor money' : 'Other income'}
          </button>
        ))}</div>
      )}
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label className="field"><span>What for</span><input className="input" value={f.description} maxLength={200} onChange={(e) => { setF({ ...f, description: e.target.value }); setErr('') }} placeholder={f.kind === 'sponsor' ? 'Title sponsorship' : 'Pizza for 60'} id="line-desc" /></label>
        <label className="field"><span>Amount (₹)</span><input className="input" inputMode="decimal" value={f.amount} onChange={(e) => { setF({ ...f, amount: e.target.value.replace(/[^0-9.]/g, '') }); setErr('') }} placeholder="0" id="line-amount" /></label>
        <label className="field"><span>{f.kind === 'expense' ? 'Paid to' : 'From'}</span><input className="input" value={f.party} maxLength={80} onChange={(e) => setF({ ...f, party: e.target.value })} placeholder={f.kind === 'sponsor' ? 'Company' : 'Vendor'} /></label>
        <label className="field"><span>Category</span><Select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category">{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select></label>
        <label className="field"><span>Date</span><input type="date" className="input" value={f.on_date} max={today()} onChange={(e) => setF({ ...f, on_date: e.target.value })} /></label>
      </div>
      <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <label className="btn sm"><Paperclip size={14} /> {receipt ? receipt.name.slice(0, 24) : 'Attach receipt'}
            <input type="file" accept="image/*,application/pdf" hidden onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; try { setReceipt({ data: await readReceipt(file), name: file.name }) } catch (x) { setErr((x as Error).message) } }} />
          </label>
          {!claim && f.kind === 'expense' && <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.paidByMe} onChange={() => setF({ ...f, paidByMe: !f.paidByMe })} /> I paid, pay me back</label>}
        </div>
        <div className="row" style={{ gap: 8 }}><button className="btn sm" onClick={onDone}>Cancel</button><button className="btn sm primary" onClick={save} id="line-save">{claim ? 'File claim' : 'Add'}</button></div>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  )
}

function BudgetDetail({ id, canManage, onClose }: { id: string; canManage: boolean; onClose: () => void }) {
  const c = useCommunity()!
  const meId = useStore((s) => s.meId)!
  const users = useStore((s) => s.users)
  const { budgets, lines } = useBudgets()
  const advisorCount = useAdvisors((s) => (s.advisors[c.id] ?? []).length)
  const b = budgets.find((x) => x.id === id)
  const [adding, setAdding] = useState(false)
  const [del, setDel] = useState(false)
  const mine = useMemo(() => lines.filter((l) => l.budget_id === id), [lines, id])
  if (!b) return null
  const t = totals(b, mine)
  const name = (u: string | null) => users.find((x) => x.id === u)?.name ?? ''
  const editable = canManage && (b.status === 'draft' || b.status === 'rejected')
  const act = (r: { ok: true } | { ok: false; error: string }, ok: string) => (r.ok ? toast(ok) : toast(r.error, 'bad'))

  return (
    <Modal title={<span className="row"><Wallet size={18} /> {b.title}</span>} onClose={onClose} wide footer={<>
      <button className="btn" onClick={() => download(`budget-${b.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, budgetCsv(b, mine, name))}><Download size={15} /> Excel (CSV)</button>
      {canManage && (b.status === 'draft' || b.status === 'rejected') && <button className="btn primary" id="budget-submit" onClick={() => act(useBudgets.getState().submit(b.id, advisorCount > 0, meId), advisorCount ? 'Sent to your faculty advisor' : 'Budget approved')}><Send size={15} /> {advisorCount ? 'Send for approval' : 'Approve plan'}</button>}
      {canManage && b.status === 'approved' && <button className="btn" onClick={() => act(useBudgets.getState().close(b.id), 'Budget closed')}>Close budget</button>}
    </>}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className={'tag ' + STATUS[b.status].cls}>{STATUS[b.status].label}</span>
        {b.decision_note && <span className="faint">Advisor: {b.decision_note}</span>}
      </div>
      {editable && (
        <label className="field"><span>Planned spend (₹)</span>
          <input className="input" inputMode="decimal" value={b.planned || ''} onChange={(e) => useBudgets.getState().editBudget(b.id, { planned: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0 })} id="budget-planned" style={{ maxWidth: 220 }} />
        </label>
      )}
      <div className="stat-row">
        <div className="stat glass-soft"><Wallet size={20} /><strong>{rupees(b.planned)}</strong><span>Planned</span></div>
        <div className="stat glass-soft"><Receipt size={20} /><strong style={t.over ? { color: 'var(--bad)' } : undefined}>{rupees(t.spent)}</strong><span>{t.over ? 'Spent, over plan' : 'Spent'}</span></div>
        <div className="stat glass-soft"><PiggyBank size={20} /><strong>{rupees(t.sponsors + t.income)}</strong><span>Raised</span></div>
        <div className="stat glass-soft"><Banknote size={20} /><strong>{rupees(t.balance)}</strong><span>Balance</span></div>
      </div>
      {b.planned > 0 && <div className="progress" aria-label={`Spent ${Math.round((t.spent / b.planned) * 100)}% of plan`}><i style={{ width: `${Math.min(100, (t.spent / b.planned) * 100)}%`, background: t.over ? 'var(--bad)' : undefined }} /></div>}

      <div className="od-table-wrap">
        <table className="od-table">
          <thead><tr><th>Date</th><th>What</th><th>Category</th><th style={{ textAlign: 'right' }}>Amount</th><th>Claim</th><th /></tr></thead>
          <tbody>
            {[...mine].sort((x, y) => y.on_date.localeCompare(x.on_date)).map((l) => (
              <tr key={l.id}>
                <td className="faint">{new Date(l.on_date + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</td>
                <td>{l.description}{l.party && <span className="faint"> · {l.party}</span>}{l.receipt && <a href={l.receipt} download={l.receipt_name ?? 'receipt'} className="faint" style={{ marginLeft: 6 }} aria-label="Receipt"><Paperclip size={13} /></a>}</td>
                <td className="faint">{l.category}</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: l.kind === 'expense' ? undefined : '#2f9e6e' }}>{l.kind === 'expense' ? '−' : '+'}{rupees(l.amount)}</td>
                <td className="faint">{l.claim_status !== 'none' && `${name(l.paid_by).split(' ')[0]}: ${CLAIM[l.claim_status]}`}</td>
                <td>{canManage && b.status !== 'closed' && <button className="icon-btn sm" aria-label="Delete line" onClick={() => useBudgets.getState().removeLine(l.id)}><Trash2 size={14} /></button>}</td>
              </tr>
            ))}
            {!mine.length && <tr><td colSpan={6} className="faint" style={{ textAlign: 'center', padding: 16 }}>No money in or out yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {canManage && b.status !== 'closed' && (adding ? <LineForm budgetId={b.id} onDone={() => setAdding(false)} /> : <div><button className="btn sm" onClick={() => setAdding(true)} id="line-add"><Plus size={14} /> Add money in or out</button></div>)}
      {editable && <div><button className="btn sm ghost danger" onClick={() => setDel(true)}><Trash2 size={14} /> Delete budget</button></div>}
      {del && <Confirm title="Delete this budget?" body="Its lines and receipts go too." action="Delete" danger onYes={() => { useBudgets.getState().removeBudget(b.id); onClose() }} onClose={() => setDel(false)} />}
    </Modal>
  )
}

/** Club page: budgets, sponsor money and expense claims. */
export function CBudget() {
  const c = useCommunity()
  const s = useStore()
  const { budgets, lines } = useBudgets()
  const [open, setOpen] = useState<string | null>(null)
  const [making, setMaking] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [nb, setNb] = useState({ title: '', planned: '', event_id: '' })
  const [claimFor, setClaimFor] = useState('')
  if (!c) return null
  const meId = s.meId!
  const canManage = isHead(s, c.id, meId)   // + manage_budget holders once roles sync from Supabase
  const mineB = budgets.filter((b) => b.community_id === c.id)
  const ids = new Set(mineB.map((b) => b.id))
  const clubLines = lines.filter((l) => ids.has(l.budget_id))
  const all = mineB.filter((b) => b.status !== 'rejected').map((b) => totals(b, clubLines.filter((l) => l.budget_id === b.id)))
  const sum = (k: 'spent' | 'sponsors' | 'income' | 'owed') => all.reduce((a, t) => a + t[k], 0)
  const claims = clubLines.filter((l) => l.claim_status === 'claimed' || l.claim_status === 'approved')
  const myClaims = clubLines.filter((l) => l.paid_by === meId && l.claim_status !== 'none')
  const openBudgets = mineB.filter((b) => b.status !== 'closed' && b.status !== 'rejected')
  const claimBudget = openBudgets.some((b) => b.id === claimFor) ? claimFor : openBudgets[0]?.id ?? ''
  const events = s.events.filter((e) => e.communityId === c.id)
  const name = (u: string | null) => s.users.find((x) => x.id === u)?.name ?? ''
  const review = (id: string, d: 'approve' | 'reject' | 'reimbursed') => { const r = useBudgets.getState().review(id, d); if (r.ok) toast(d === 'reimbursed' ? 'Marked as paid back' : d === 'approve' ? 'Claim approved' : 'Claim declined'); else toast(r.error, 'bad') }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Budget</h1><p>{canManage ? 'Money in and out for ' + c.name + '.' : 'File expense claims for things you paid for.'}</p></div>
        <div className="row" style={{ gap: 8 }}>
          {openBudgets.length > 0 && <button className="btn" onClick={() => setClaiming(true)} id="claim-new"><HandCoins size={16} /> Claim an expense</button>}
          {canManage && <button className="btn primary" onClick={() => setMaking(true)} id="budget-new"><Plus size={16} /> New budget</button>}
        </div>
      </div>

      {canManage && (
        <>
          <div className="stat-row">
            <div className="stat glass"><Receipt size={20} /><strong>{rupees(sum('spent'))}</strong><span>Spent</span></div>
            <div className="stat glass"><PiggyBank size={20} /><strong>{rupees(sum('sponsors') + sum('income'))}</strong><span>Raised</span></div>
            <div className="stat glass"><Banknote size={20} /><strong>{rupees(sum('sponsors') + sum('income') - sum('spent'))}</strong><span>Balance</span></div>
            <div className="stat glass"><HandCoins size={20} /><strong>{rupees(sum('owed'))}</strong><span>Owed to members</span></div>
          </div>

          {claims.length > 0 && (
            <section className="card glass" id="claims">
              <h3 className="row"><HandCoins size={18} /> Expense claims</h3>
              {claims.map((l) => (
                <div key={l.id} className="li">
                  <div className="grow"><div className="li-title">{name(l.paid_by)} · {rupees(l.amount)}</div><div className="faint">{l.description} · {mineB.find((b) => b.id === l.budget_id)?.title}{l.receipt ? ' · receipt attached' : ' · no receipt'}</div></div>
                  <span className="tag">{CLAIM[l.claim_status]}</span>
                  {l.claim_status === 'claimed' && <button className="btn sm" onClick={() => review(l.id, 'approve')}>Approve</button>}
                  <button className="btn sm primary" onClick={() => review(l.id, 'reimbursed')}>Paid back</button>
                  <button className="btn sm ghost" onClick={() => review(l.id, 'reject')}>Decline</button>
                </div>
              ))}
            </section>
          )}

          {!mineB.length && <div className="glass"><Empty icon={<Wallet size={28} />} title="No budgets yet">Make one per event, or a general one for the semester.</Empty></div>}
          <div className="cards">
            {mineB.map((b) => {
              const t = totals(b, clubLines.filter((l) => l.budget_id === b.id))
              const ev = events.find((e) => e.id === b.event_id)
              return (
                <button key={b.id} className="card glass budget-card" onClick={() => setOpen(b.id)} id={`budget-${b.id}`}>
                  <div className="spread"><h3 style={{ margin: 0 }}>{b.title}</h3><span className={'tag ' + STATUS[b.status].cls}>{STATUS[b.status].label}</span></div>
                  {ev && <div className="faint">For {ev.title}</div>}
                  <div className="spread"><span className="faint">Spent</span><b style={t.over ? { color: 'var(--bad)' } : undefined}>{rupees(t.spent)} <span className="faint">of {rupees(b.planned)}</span></b></div>
                  {b.planned > 0 && <div className="progress"><i style={{ width: `${Math.min(100, (t.spent / b.planned) * 100)}%`, background: t.over ? 'var(--bad)' : undefined }} /></div>}
                  <div className="spread faint"><span>Raised {rupees(t.sponsors + t.income)}</span><span>Balance {rupees(t.balance)}</span></div>
                </button>
              )
            })}
          </div>
        </>
      )}

      {myClaims.length > 0 && (
        <section className="card glass">
          <h3>My claims</h3>
          {myClaims.map((l) => <div key={l.id} className="li"><div className="grow"><div className="li-title">{l.description}</div><div className="faint">{mineB.find((b) => b.id === l.budget_id)?.title}</div></div><b>{rupees(l.amount)}</b><span className="tag">{CLAIM[l.claim_status]}</span></div>)}
        </section>
      )}
      {!canManage && !openBudgets.length && <div className="glass"><Empty icon={<HandCoins size={28} />} title="Nothing to claim against">When your heads open a budget, you can claim things you paid for here.</Empty></div>}

      {making && (
        <Modal title="New budget" onClose={() => setMaking(false)} footer={<><button className="btn" onClick={() => setMaking(false)}>Cancel</button><button className="btn primary" id="budget-create" onClick={() => {
          if (nb.title.trim().length < 2) return toast('Give it a name', 'bad')
          const id = useBudgets.getState().addBudget({ community_id: c.id, title: nb.title.trim(), planned: Number(nb.planned) || 0, note: '', event_id: nb.event_id || null }, meId)
          setMaking(false); setNb({ title: '', planned: '', event_id: '' }); setOpen(id)
        }}>Create</button></>}>
          <label className="field"><span>Name</span><input className="input" autoFocus value={nb.title} maxLength={80} onChange={(e) => setNb({ ...nb, title: e.target.value })} placeholder="e.g. Hackathon 2027" id="budget-title" /></label>
          <label className="field"><span>Planned spend (₹)</span><input className="input" inputMode="decimal" value={nb.planned} onChange={(e) => setNb({ ...nb, planned: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="20000" id="budget-plan" /></label>
          <label className="field"><span>For an event (optional)</span><Select className="input" value={nb.event_id} onChange={(e) => setNb({ ...nb, event_id: e.target.value })} aria-label="Event"><option value="">General</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select></label>
        </Modal>
      )}
      {claiming && (
        <Modal title="Claim an expense" onClose={() => setClaiming(false)}>
          <label className="field"><span>Budget</span><Select className="input" value={claimBudget} onChange={(e) => setClaimFor(e.target.value)} aria-label="Budget">{openBudgets.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</Select></label>
          <LineForm budgetId={claimBudget} claim onDone={() => setClaiming(false)} />
        </Modal>
      )}
      {open && <BudgetDetail id={open} canManage={canManage} onClose={() => setOpen(null)} />}
    </div>
  )
}

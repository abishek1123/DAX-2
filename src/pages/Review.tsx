import { BadgeCheck, Check, ShieldCheck, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { REMOTE } from '../core/backend'
import { loadVerifications } from '../core/sync'
import { Name, UserAvatar, VerifyBadge } from '../app/common'
import { useMe, useStore } from '../core/store'
import type { Community } from '../core/types'
import { timeAgo } from '../core/util'
import { CBadge, Empty, Modal, toast } from '../shared/ui'

/** The dax team's queue: clubs asking to be verified by an institution. */
export function Review() {
  const me = useMe()
  const communities = useStore((s) => s.communities)
  const memberships = useStore((s) => s.memberships)
  const review = useStore((s) => s.reviewVerification)
  const [rejecting, setRejecting] = useState<Community | null>(null)
  const [reason, setReason] = useState('')
  useEffect(() => { if (me?.isAdmin) loadVerifications().catch(() => toast('Could not load the queue', 'bad')) }, [me?.isAdmin])
  const pending = useMemo(() => communities.filter((c) => c.verification.status === 'pending').sort((a, b) => (a.verification.requestedAt ?? 0) - (b.verification.requestedAt ?? 0)), [communities])
  const done = useMemo(() => communities.filter((c) => c.verification.status === 'verified' || c.verification.status === 'rejected').sort((a, b) => (b.verification.reviewedAt ?? 0) - (a.verification.reviewedAt ?? 0)), [communities])
  if (!me?.isAdmin) return <div className="page"><div className="glass"><Empty icon={<ShieldCheck size={28} />} title="Only the dax team can see this page" /></div></div>

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Verification queue</h1></div>
        <span className="tag warn">{pending.length} waiting</span>
      </div>
      {pending.length === 0 && <div className="glass"><Empty icon={<BadgeCheck size={28} />} title="Nothing to review">New requests show up here.</Empty></div>}
      <div className="cards">
        {pending.map((c) => {
          const heads = memberships.filter((m) => m.communityId === c.id && m.roleId === 'head')
          const count = REMOTE ? c.memberCount ?? 0 : memberships.filter((m) => m.communityId === c.id).length
          return (
            <section key={c.id} className="card glass">
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <CBadge c={c} size={44} />
                <div className="grow" style={{ minWidth: 0 }}><h3>{c.name}</h3><div className="faint">{count} member{count === 1 ? '' : 's'} · asked {timeAgo(c.verification.requestedAt ?? Date.now())}</div></div>
              </div>
              <div className="glass-soft" style={{ padding: 12, display: 'grid', gap: 6 }}>
                <div><span className="faint">Institution</span><div style={{ fontWeight: 700 }}>{c.verification.institution}</div></div>
                <div><span className="faint">Official name</span><div style={{ fontWeight: 700 }}>{c.verification.officialName}</div></div>
                {c.verification.contact && <div><span className="faint">Contact</span><div>{c.verification.contact}</div></div>}
                {c.verification.note && <div><span className="faint">Note</span><div>{c.verification.note}</div></div>}
              </div>
              <div className="list">
                {heads.map((h) => <div key={h.userId} className="li"><UserAvatar id={h.userId} size={28} /><div className="grow li-title"><Name id={h.userId} /></div><span className="tag">Head</span></div>)}
              </div>
              <div className="row">
                <button className="btn sm" onClick={() => { setRejecting(c); setReason('') }}><X size={14} /> Reject</button>
                <button className="btn sm primary" onClick={() => { review(c.id, true); toast(`${c.name} is now verified`) }}><Check size={14} /> Verify</button>
              </div>
            </section>
          )
        })}
      </div>
      {done.length > 0 && (
        <>
          <div className="section-title">Decided</div>
          <div className="glass card" style={{ padding: 8 }}>
            <div className="list">
              {done.map((c) => (
                <div key={c.id} className="li">
                  <CBadge c={c} size={30} />
                  <div className="grow"><div className="li-title">{c.name}</div><div className="li-sub">{c.verification.officialName} · {timeAgo(c.verification.reviewedAt ?? 0)}{c.verification.reason ? ' · ' + c.verification.reason : ''}</div></div>
                  {c.verification.status === 'rejected' ? <span className="tag bad">Rejected</span> : <VerifyBadge c={c} />}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {rejecting && (
        <Modal title={`Reject ${rejecting.name}?`} onClose={() => setRejecting(null)} footer={<>
          <button className="btn" onClick={() => setRejecting(null)}>Cancel</button>
          <button className="btn danger" onClick={() => { review(rejecting.id, false, reason); toast('Request rejected'); setRejecting(null) }}>Reject</button>
        </>}>
          <p className="muted">The club keeps working as a normal, unverified club. Its heads can fix the details and ask again.</p>
          <label className="field"><span>Reason the heads will see</span><input className="input" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not on the institution's list of clubs" maxLength={140} /></label>
        </Modal>
      )}
    </div>
  )
}

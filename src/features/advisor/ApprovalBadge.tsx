import { CircleCheck, CircleX, Hourglass } from 'lucide-react'
import { approvalOf, useAdvisors } from './store'

/** Event card badge: waiting / approved by / not approved (with the advisor's note). */
export function ApprovalBadge({ cid, eventId }: { cid: string; eventId: string }) {
  const a = useAdvisors()
  const { status, decision } = approvalOf(a, cid, eventId)
  if (status === 'none') return null
  if (status === 'pending') return <span className="tag approval pending" title="Check-in and OD sheet open once the faculty advisor approves"><Hourglass size={12} /> Awaiting advisor</span>
  if (status === 'approved') return <span className="tag approval ok" title={decision?.note || undefined}><CircleCheck size={12} /> Approved by {decision?.by}</span>
  return <span className="tag approval bad" title={decision?.note}><CircleX size={12} /> Not approved{decision?.note ? `: ${decision.note}` : ''}</span>
}

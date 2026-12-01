import { Check, Search, UserMinus, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Name, UserAvatar } from '../app/common'
import { areFriends, can, isHead, roleOf, useCommunity, useStore } from '../core/store'
import type { ID } from '../core/types'
import { timeAgo } from '../core/util'
import { Confirm, Modal, toast } from '../shared/ui'

function MemberProfile({ userId, cid, onClose }: { userId: ID; cid: ID; onClose: () => void }) {
  const s = useStore()
  const u = s.users.find((x) => x.id === userId)
  const m = s.memberships.find((x) => x.communityId === cid && x.userId === userId)
  if (!u || !m) return null
  const role = roleOf(s, cid, userId)
  const head = isHead(s, cid, s.meId)
  const friend = areFriends(s, s.meId!, userId)
  const sent = s.friendRequests.some((r) => r.from === s.meId && r.to === userId)
  return (
    <Modal title="Member" onClose={onClose} footer={userId !== s.meId ? <>
      {friend ? <button className="btn primary" onClick={() => { s.openDM(userId); onClose() }}>Message</button>
        : <button className="btn primary" disabled={sent} onClick={() => { const r = s.sendFriendRequestTo(userId); toast(r.ok ? 'Friend request sent' : r.error, r.ok ? 'ok' : 'bad') }}><UserPlus size={15} /> {sent ? 'Request sent' : 'Add friend'}</button>}
    </> : undefined}>
      <div className="row"><UserAvatar id={userId} size={56} /><div><h2><Name id={userId} cid={cid} showReal={false} /></h2><div className="faint">@{u.nickname} · <span style={{ color: role?.color }}>{role?.name}</span> · joined {timeAgo(m.joinedAt)}</div></div></div>
      {u.bio && <p>{u.bio}</p>}
      {u.interests.length > 0 && <div className="chips">{u.interests.map((i) => <span key={i} className="tag">{i}</span>)}</div>}
      {head ? (
        <div className="glass-soft" style={{ padding: 12, display: 'grid', gap: 4 }}>
          <div className="section-title">Visible to heads only</div>
          <div>Real name: <strong>{u.name}</strong></div>
          <div className="muted">{[u.age && `${u.age} years`, u.gender, u.year, u.college].filter(Boolean).join(' · ') || 'No other details shared'}</div>
          {u.languages.length > 0 && <div className="muted">Speaks {u.languages.join(', ')}</div>}
        </div>
      ) : <div className="faint">Real names and personal details are only shown to heads{u.privacy !== 'heads' ? ' and friends' : ''}.</div>}
    </Modal>
  )
}

export function CMembers() {
  const c = useCommunity()
  const s = useStore()
  const meId = s.meId!
  const [q, setQ] = useState('')
  const [view, setView] = useState<ID | null>(null)
  const [removing, setRemoving] = useState<ID | null>(null)
  const members = useMemo(() => {
    if (!c) return []
    const t = q.trim().toLowerCase()
    return s.memberships.filter((m) => m.communityId === c.id)
      .filter((m) => !t || m.alias.toLowerCase().includes(t) || s.users.find((u) => u.id === m.userId)?.nickname.toLowerCase().includes(t))
      .sort((a, b) => (c.roles.find((r) => r.id === a.roleId)?.rank ?? 9) - (c.roles.find((r) => r.id === b.roleId)?.rank ?? 9) || a.alias.localeCompare(b.alias))
  }, [c, s.memberships, s.users, q])
  if (!c) return null
  const requests = s.joinRequests.filter((r) => r.communityId === c.id)
  const canApprove = can(s, c.id, meId, 'approve_members')
  const canRemove = can(s, c.id, meId, 'remove_members')
  const canRoles = can(s, c.id, meId, 'manage_roles')
  const myRank = roleOf(s, c.id, meId)?.rank ?? 99

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Members</h1><p>{members.length} people. Everyone appears by their member name. Heads also see real names.</p></div>
        <div className="search" style={{ display: 'block' }}>
          <Search size={17} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a member" aria-label="Find a member" />
        </div>
      </div>

      {canApprove && requests.length > 0 && (
        <section className="card glass" id="join-requests">
          <div className="card-head"><h3>Join requests</h3><span className="tag warn">{requests.length} waiting</span></div>
          <div className="list">
            {requests.map((r) => (
              <div key={r.id} className="li">
                <UserAvatar id={r.userId} size={36} />
                <div className="grow"><div className="li-title"><Name id={r.userId} /></div><div className="li-sub" style={{ whiteSpace: 'normal' }}>{r.note || 'No note'} · {timeAgo(r.at)}</div></div>
                <button className="btn sm" onClick={() => { s.declineRequest(r.id); toast('Request declined') }}><X size={14} /> Decline</button>
                <button className="btn sm primary" onClick={() => { s.approveRequest(r.id); toast('Approved and added as Member') }}><Check size={14} /> Approve</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card glass" style={{ padding: 8 }}>
        <table className="mtable">
          <thead><tr><th>Member</th><th>Role</th><th className="hide-sm">Joined</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {members.map((m) => {
              const role = c.roles.find((r) => r.id === m.roleId)
              const theirRank = role?.rank ?? 99
              const roleEditable = canRoles && m.userId !== meId && (myRank === 0 || theirRank > myRank)
              const removable = canRemove && m.userId !== meId && theirRank > myRank
              return (
                <tr key={m.userId}>
                  <td>
                    <button className="row" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'var(--ink)' }} onClick={() => setView(m.userId)}>
                      <UserAvatar id={m.userId} size={34} />
                      <div style={{ minWidth: 0 }}><div style={{ fontWeight: 650 }}><Name id={m.userId} cid={c.id} /></div>{m.userId === meId && <div className="faint">You</div>}</div>
                    </button>
                  </td>
                  <td>
                    {roleEditable ? (
                      <select className="select input sm" style={{ width: 'auto' }} value={m.roleId} aria-label="Role"
                        onChange={(e) => {
                          const before = m.roleId
                          s.setRole(c.id, m.userId, e.target.value)
                          const after = useStore.getState().memberships.find((x) => x.communityId === c.id && x.userId === m.userId)?.roleId
                          toast(after !== before ? 'Role updated' : 'You cannot give that role', after !== before ? 'ok' : 'bad')
                        }}>
                        {c.roles.filter((r) => myRank === 0 || r.rank > myRank).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    ) : <span className="tag" style={{ color: role?.color }}><span className="dot" style={{ background: role?.color }} /> {role?.name}</span>}
                  </td>
                  <td className="hide-sm faint">{timeAgo(m.joinedAt)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {removable && <button className="btn sm danger" onClick={() => setRemoving(m.userId)}><UserMinus size={14} /> Remove</button>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      {view && <MemberProfile userId={view} cid={c.id} onClose={() => setView(null)} />}
      {removing && <Confirm title="Remove this member?" body={<>They lose access to {c.name} and are unassigned from its tasks. They can ask to join again.</>} action="Remove" danger
        onYes={() => { s.removeMember(c.id, removing); toast('Member removed') }} onClose={() => setRemoving(null)} />}
    </div>
  )
}

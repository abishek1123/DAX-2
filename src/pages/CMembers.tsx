import { Check, CheckCheck, ChevronDown, ClipboardList, Copy, Download, Link2, Pencil, Search, Trash2, UserMinus, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Name, UserAvatar } from '../app/common'
import { areFriends, can, isHead, roleOf, useCommunity, useStore } from '../core/store'
import type { ID } from '../core/types'
import { copyText, download, timeAgo, toCsv } from '../core/util'
import { inviteLink } from '../core/router'
import { Confirm, Modal, toast } from '../shared/ui'
import { Select } from '../shared/Select'
import { AnswerChips, AnswerList, EditMyAnswers } from './JoinForm'

function MemberProfile({ userId, cid, onClose }: { userId: ID; cid: ID; onClose: () => void }) {
  const s = useStore()
  const [editing, setEditing] = useState(false)
  const u = s.users.find((x) => x.id === userId)
  const m = s.memberships.find((x) => x.communityId === cid && x.userId === userId)
  if (!u || !m) return null
  const role = roleOf(s, cid, userId)
  const head = isHead(s, cid, s.meId)
  const friend = areFriends(s, s.meId!, userId)
  const sent = s.friendRequests.some((r) => r.from === s.meId && r.to === userId)
  const c = s.communities.find((x) => x.id === cid)!
  const self = userId === s.meId
  const seesProfile = self || can(s, cid, s.meId, 'approve_members')
  const qs = c.questions ?? []
  return (
    <>

    <Modal title="Member" onClose={onClose} footer={userId !== s.meId ? <>
      {friend ? <button className="btn primary" onClick={() => { s.openDM(userId); onClose() }}>Message</button>
        : <button className="btn primary" disabled={sent} onClick={() => { const r = s.sendFriendRequestTo(userId); toast(r.ok ? 'Friend request sent' : r.error, r.ok ? 'ok' : 'bad') }}><UserPlus size={15} /> {sent ? 'Request sent' : 'Add friend'}</button>}
    </> : undefined}>
      <div className="row"><UserAvatar id={userId} size={56} /><div><h2><Name id={userId} cid={cid} showReal={false} /></h2><div className="faint">@{u.nickname} · <span style={{ color: role?.color }}>{role?.name}</span> · joined {timeAgo(m.joinedAt)}</div></div></div>
      {u.bio && <p>{u.bio}</p>}
      {u.interests.length > 0 && <div className="chips">{u.interests.map((i) => <span key={i} className="tag">{i}</span>)}</div>}
      {head && u.name && u.name !== u.nickname ? <div className="muted">Real name: <strong>{u.name}</strong></div>
        : <div className="faint">Real names are only shown to heads{u.privacy !== 'heads' ? ' and friends' : ''}.</div>}
      {u.languages.length > 0 && <div className="muted">Speaks {u.languages.join(', ')}</div>}
      {seesProfile && qs.length > 0 && (
        <div className="glass-soft member-profile" id="member-profile">
          <div className="spread">
            <div className="section-title row" style={{ gap: 6 }}><ClipboardList size={14} /> Club profile {!self && <span className="faint" style={{ fontWeight: 500 }}>· visible to people who approve members</span>}</div>
            {self && <button className="btn sm" onClick={() => setEditing(true)} id="edit-my-answers"><Pencil size={13} /> {m.answers && Object.keys(m.answers).length ? 'Edit' : 'Fill in'}</button>}
          </div>
          <AnswerList questions={qs} answers={m.answers} />
        </div>
      )}
    </Modal>
    {editing && <EditMyAnswers c={c} onClose={() => setEditing(false)} />}
    </>
  )
}

export function CMembers() {
  const c = useCommunity()
  const s = useStore()
  const meId = s.meId!
  const [q, setQ] = useState('')
  const [view, setView] = useState<ID | null>(null)
  const [removing, setRemoving] = useState<ID | null>(null)
  const [group, setGroup] = useState<ID | 'all'>('all')
  const [sort, setSort] = useState<'group' | 'name' | 'new'>('group')
  const [skill, setSkill] = useState('')
  const [openReq, setOpenReq] = useState<ID | null>(null)
  const [declining, setDeclining] = useState<ID | null>(null)
  const [reason, setReason] = useState('')
  const [bulk, setBulk] = useState(false)
  const skillQ = c?.questions?.find((q) => q.kind === 'multi' && /skill/i.test(q.label))
  const all = useMemo(() => (c ? s.memberships.filter((m) => m.communityId === c.id) : []), [c, s.memberships])
  const members = useMemo(() => {
    if (!c) return []
    const t = q.trim().toLowerCase()
    const rank = (id: ID) => c.roles.find((r) => r.id === id)?.rank ?? 9
    return all
      .filter((m) => group === 'all' || m.roleId === group)
      .filter((m) => !skill || (Array.isArray(m.answers?.[skillQ?.id ?? '']) && (m.answers![skillQ!.id] as string[]).includes(skill)))
      .filter((m) => !t || m.alias.toLowerCase().includes(t) || s.users.find((u) => u.id === m.userId)?.nickname.toLowerCase().includes(t))
      .sort((a, b) => sort === 'new' ? b.joinedAt - a.joinedAt : sort === 'name' ? a.alias.localeCompare(b.alias) : rank(a.roleId) - rank(b.roleId) || a.alias.localeCompare(b.alias))
  }, [c, all, s.users, q, group, sort, skill, skillQ])
  if (!c) return null
  const requests = s.joinRequests.filter((r) => r.communityId === c.id && (r.status ?? 'pending') === 'pending')
  const canApprove = can(s, c.id, meId, 'approve_members')
  const canRemove = can(s, c.id, meId, 'remove_members')
  const canRoles = can(s, c.id, meId, 'manage_roles')
  const myRank = roleOf(s, c.id, meId)?.rank ?? 99
  const exportCsv = () => {
    const qs = canApprove ? c.questions ?? [] : []
    const rows: (string | number)[][] = [['Nickname', 'Name', 'Role', 'Joined', 'Points', ...qs.map((x) => x.label)]]
    for (const m of all) {
      const u = s.users.find((x) => x.id === m.userId)
      rows.push([m.alias, u?.name ?? '', c.roles.find((r) => r.id === m.roleId)?.name ?? '', new Date(m.joinedAt).toISOString().slice(0, 10), m.points ?? 0,
        ...qs.map((x) => { const a = m.answers?.[x.id]; return Array.isArray(a) ? a.join('; ') : (a ?? '') })])
    }
    download(`${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-members.csv`, toCsv(rows), 'text/csv')
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Members</h1></div>
        <div className="row">
        {canApprove && <button className="btn" onClick={exportCsv} id="members-csv"><Download size={15} /> Export CSV</button>}
        <div className="search" style={{ display: 'block' }}>
          <Search size={17} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a member" aria-label="Find a member" />
        </div>
        </div>
      </div>

      {canApprove && requests.length > 0 && (
        <section className="card glass" id="join-requests">
          <div className="card-head"><h3>Join requests</h3><span className="tag warn">{requests.length} waiting</span><span className="grow" />
            {requests.length > 1 && <button className="btn sm" onClick={() => setBulk(true)} id="approve-all"><CheckCheck size={14} /> Approve all</button>}</div>
          <div className="list">
            {requests.map((r) => (
              <div key={r.id} className="req">
                <div className="li">
                  <UserAvatar id={r.userId} size={36} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="li-title"><Name id={r.userId} /> <span className="faint" style={{ fontWeight: 500 }}>· {timeAgo(r.at)}</span></div>
                    {r.note && <div className="li-sub" style={{ whiteSpace: 'normal' }}>{r.note}</div>}
                    <AnswerChips questions={c.questions ?? []} answers={r.answers} />
                  </div>
                  <button className="btn sm ghost" onClick={() => setOpenReq(openReq === r.id ? null : r.id)} aria-expanded={openReq === r.id} data-answers={r.id}>Answers <ChevronDown size={14} style={{ transform: openReq === r.id ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} /></button>
                  <button className="btn sm" onClick={() => { setDeclining(r.id); setReason('') }}><X size={14} /> Decline</button>
                  <button className="btn sm primary" onClick={() => { s.approveRequest(r.id); toast('Approved and added as Member') }}><Check size={14} /> Approve</button>
                </div>
                {openReq === r.id && <div className="req-answers"><AnswerList questions={c.questions ?? []} answers={r.answers} /></div>}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="row wrap" style={{ gap: 10 }}>
        <div className="chips" role="group" aria-label="Filter by group" id="member-groups">
          <button className={'chip' + (group === 'all' ? ' on' : '')} onClick={() => setGroup('all')}>Everyone <span className="n">{all.length}</span></button>
          {c.roles.map((r) => {
            const n = all.filter((m) => m.roleId === r.id).length
            return <button key={r.id} className={'chip' + (group === r.id ? ' on' : '')} aria-pressed={group === r.id} onClick={() => setGroup(r.id)}><span className="dot" style={{ background: r.color }} />{r.name} <span className="n">{n}</span></button>
          })}
        </div>
        <span className="grow" />
        {canApprove && skillQ && (
          <Select className="input sm" style={{ width: 'auto' }} value={skill} onChange={(e) => setSkill(e.target.value)} aria-label="Filter by skill" id="member-skill">
            <option value="">Any skill</option>
            {skillQ.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </Select>
        )}
        <label className="row" style={{ gap: 8 }}><span className="faint">Sort</span>
          <Select className="input sm" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort members" id="member-sort">
            <option value="group">By group</option>
            <option value="name">Name A to Z</option>
            <option value="new">Newest first</option>
          </Select>
        </label>
      </div>

      <section className="card glass" style={{ padding: 8 }}>
        <table className="mtable">
          <thead><tr><th>Member</th><th>Role</th><th className="hide-sm">Joined</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {members.length === 0 && <tr><td colSpan={4} className="faint" style={{ textAlign: 'center', padding: 18 }}>Nobody here.</td></tr>}
            {members.flatMap((m, i) => {
              const role = c.roles.find((r) => r.id === m.roleId)
              const heading = sort === 'group' && group === 'all' && (i === 0 || members[i - 1]!.roleId !== m.roleId)
                ? <tr key={'g' + m.roleId} className="group-row"><td colSpan={4}><span className="dot" style={{ background: role?.color }} /><span>{role?.name}</span><span className="faint">{all.filter((x) => x.roleId === m.roleId).length}</span></td></tr> : null
              const theirRank = role?.rank ?? 99
              const roleEditable = canRoles && m.userId !== meId && (myRank === 0 || theirRank > myRank)
              const removable = canRemove && m.userId !== meId && theirRank > myRank
              return [heading, (
                <tr key={m.userId}>
                  <td>
                    <button className="row" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'var(--ink)' }} onClick={() => setView(m.userId)}>
                      <UserAvatar id={m.userId} size={34} />
                      <div style={{ minWidth: 0 }}><div style={{ fontWeight: 650 }}><Name id={m.userId} cid={c.id} /></div>{m.userId === meId && <div className="faint">You</div>}</div>
                    </button>
                  </td>
                  <td>
                    {roleEditable ? (
                      <Select className="input sm" style={{ width: 'auto' }} value={m.roleId} aria-label="Role"
                        onChange={(e) => {
                          const before = m.roleId
                          s.setRole(c.id, m.userId, e.target.value)
                          const after = useStore.getState().memberships.find((x) => x.communityId === c.id && x.userId === m.userId)?.roleId
                          toast(after !== before ? 'Role updated' : 'You cannot give that role', after !== before ? 'ok' : 'bad')
                        }}>
                        {c.roles.filter((r) => myRank === 0 || r.rank > myRank).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </Select>
                    ) : <span className="tag" style={{ color: role?.color }}><span className="dot" style={{ background: role?.color }} /> {role?.name}</span>}
                  </td>
                  <td className="hide-sm faint">{timeAgo(m.joinedAt)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {removable && <button className="btn sm danger" onClick={() => setRemoving(m.userId)}><UserMinus size={14} /> Remove</button>}
                  </td>
                </tr>
              )]
            })}
          </tbody>
        </table>
      </section>
      {canApprove && <Invites cid={c.id} />}
      {declining && (
        <Modal title="Decline this request?" onClose={() => setDeclining(null)} footer={<><button className="btn" onClick={() => setDeclining(null)}>Cancel</button>
          <button className="btn danger" id="decline-go" onClick={() => { s.declineRequest(declining, reason.trim()); setDeclining(null); toast('Request declined') }}>Decline</button></>}>
          <p className="muted">They can apply again after a day. A short reason helps them, and only they see it.</p>
          <input className="input" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Reason (optional), e.g. recruitment is closed until January" aria-label="Reason" />
        </Modal>
      )}
      {bulk && <Confirm title={`Approve all ${requests.length} requests?`} body="Everyone waiting joins as Member." action="Approve all"
        onYes={() => { for (const r of requests) s.approveRequest(r.id); toast(`${requests.length} people approved`) }} onClose={() => setBulk(false)} />}
      {view && <MemberProfile userId={view} cid={c.id} onClose={() => setView(null)} />}
      {removing && <Confirm title="Remove this member?" body={<>They lose access to {c.name} and are unassigned from its tasks. They can ask to join again.</>} action="Remove" danger
        onYes={() => { s.removeMember(c.id, removing); toast('Member removed') }} onClose={() => setRemoving(null)} />}
    </div>
  )
}

/** Invite links: skip the approval step, but people still answer the join questions. */
function Invites({ cid }: { cid: ID }) {
  const invites = useStore((s) => s.invites)
  const { createInvite, revokeInvite } = useStore.getState()
  const [days, setDays] = useState('7')
  const [max, setMax] = useState('')
  const [busy, setBusy] = useState(false)
  const now = Date.now()
  const list = invites.filter((i) => i.communityId === cid && i.expiresAt > now && (i.maxUses == null || i.uses < i.maxUses))
  const copy = async (code: string) => { const link = inviteLink(code); if (await copyText(link)) toast('Invite link copied'); else toast('Invite link: ' + link, 'info') }
  const make = async () => {
    setBusy(true)
    const code = await createInvite(cid, Number(days), max.trim() ? Math.max(1, Math.floor(Number(max))) : null)
    setBusy(false)
    if (code) copy(code)
  }
  return (
    <section className="card glass" id="invites">
      <div className="card-head"><h3 className="row" style={{ gap: 8 }}><Link2 size={17} /> Invite links</h3></div>
      <p className="faint">People with a link join without waiting for approval. They still answer your join questions, and a college email rule still applies.</p>
      <div className="row wrap">
        <label className="row" style={{ gap: 6 }}><span className="faint">Expires in</span>
          <Select className="input sm" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(e.target.value)} aria-label="Expires in">
            <option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option>
          </Select>
        </label>
        <label className="row" style={{ gap: 6 }}><span className="faint">Max uses</span>
          <input className="input sm" style={{ width: 120 }} type="number" min={1} value={max} onChange={(e) => setMax(e.target.value)} placeholder="No limit" aria-label="Max uses" />
        </label>
        <button className="btn sm primary" onClick={make} disabled={busy} id="invite-create"><Link2 size={14} /> Create and copy link</button>
      </div>
      {list.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          {list.map((i) => (
            <div key={i.code} className="invite-row">
              <code style={{ fontWeight: 700 }}>{i.code}</code>
              <span className="faint grow">{i.uses}{i.maxUses ? `/${i.maxUses}` : ''} used · expires {new Date(i.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
              <button className="btn sm" onClick={() => copy(i.code)}><Copy size={14} /> Copy</button>
              <button className="icon-btn sm" onClick={() => { revokeInvite(i.code); toast('Invite revoked') }} aria-label={`Revoke ${i.code}`}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

import { Hash, Lock, Plus, RefreshCw, Trash2, Volume2 } from 'lucide-react'
import { useState } from 'react'
import { PERMS } from '../core/perms'
import { can, roleOf, useCommunity, useStore } from '../core/store'
import type { ChannelKind, ID, JoinPolicy } from '../core/types'
import { Confirm, Switch, toast } from '../shared/ui'

const COLORS = ['#4f8cff', '#ff7a59', '#a78bfa', '#22c55e', '#f5b544', '#14b8a6', '#f472b6', '#ef4444']

export function CSettings() {
  const c = useCommunity()
  const s = useStore()
  const meId = s.meId!
  const [roleName, setRoleName] = useState('')
  const [chName, setChName] = useState('')
  const [chKind, setChKind] = useState<ChannelKind>('text')
  const [delRole, setDelRole] = useState<ID | null>(null)
  const [delCh, setDelCh] = useState<ID | null>(null)
  const [edit, setEdit] = useState(() => ({ name: c?.name ?? '', tagline: c?.tagline ?? '', description: c?.description ?? '' }))
  if (!c) return null
  const myRole = roleOf(s, c.id, meId)
  const canRoles = can(s, c.id, meId, 'manage_roles')
  const canChannels = can(s, c.id, meId, 'manage_channels')
  const canEdit = can(s, c.id, meId, 'edit_community')
  const count = (rid: ID) => s.memberships.filter((m) => m.communityId === c.id && m.roleId === rid).length

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Functions</h1><p>Who can do what in {c.name}. You are <strong>{myRole?.name}</strong>{canRoles ? ', so you can change these.' : '. Only people who can manage roles can change them.'}</p></div>
      </div>

      <section className="card glass">
        <div className="card-head"><h3>Roles and permissions</h3></div>
        <div className="perm-grid scroll">
          <table className="perm-table">
            <thead>
              <tr>
                <th>Permission</th>
                {c.roles.map((r) => (
                  <th key={r.id}>
                    <div style={{ display: 'grid', justifyItems: 'center', gap: 2 }}>
                      <span className="row" style={{ gap: 6, color: r.color }}><span className="dot" style={{ background: r.color }} />{r.name}{r.locked && <Lock size={12} />}</span>
                      <span className="faint" style={{ fontWeight: 500 }}>{count(r.id)} {count(r.id) === 1 ? 'person' : 'people'}</span>
                      {canRoles && !r.locked && r.id !== 'member' && <button className="btn ghost sm" style={{ height: 24, color: 'var(--bad)' }} onClick={() => setDelRole(r.id)}>Delete</button>}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMS.map((p) => (
                <tr key={p.key}>
                  <td><div style={{ fontWeight: 600 }}>{p.label}</div><div className="faint">{p.hint}</div></td>
                  {c.roles.map((r) => (
                    <td key={r.id}>
                      <Switch on={r.perms.includes(p.key)} disabled={!canRoles || !!r.locked} label={`${p.label} for ${r.name}`} onChange={() => s.togglePerm(c.id, r.id, p.key)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="faint">The {c.roles[0]?.name} role always has every permission, so a community can never lock itself out.</div>
        {canRoles && (
          <form className="row wrap" onSubmit={(e) => { e.preventDefault(); s.addRole(c.id, roleName, COLORS[c.roles.length % COLORS.length]!); setRoleName(''); toast('Role added') }}>
            <input className="input sm" style={{ width: 240 }} value={roleName} onChange={(e) => setRoleName(e.target.value)} placeholder="New role, e.g. Treasurer" maxLength={24} aria-label="New role name" />
            <button className="btn sm primary" type="submit" disabled={!roleName.trim()}><Plus size={14} /> Add role</button>
          </form>
        )}
      </section>

      <div className="cards">
        <section className="card glass">
          <div className="card-head"><h3>Channels and rooms</h3></div>
          <div className="list">
            {c.channels.map((ch) => (
              <div key={ch.id} className="li">
                {ch.kind === 'text' ? <Hash size={16} /> : <Volume2 size={16} />}
                <div className="grow li-title">{ch.name}</div>
                {ch.headsOnly && <span className="tag">Heads post</span>}
                {canChannels && !(ch.kind === 'text' && c.channels.filter((x) => x.kind === 'text').length <= 1) && <button className="icon-btn sm" onClick={() => setDelCh(ch.id)} aria-label={`Delete ${ch.name}`}><Trash2 size={15} /></button>}
              </div>
            ))}
          </div>
          {canChannels && (
            <form className="row wrap" onSubmit={(e) => { e.preventDefault(); s.addChannel(c.id, chName, chKind); setChName(''); toast('Channel added') }}>
              <input className="input sm grow" value={chName} onChange={(e) => setChName(e.target.value)} placeholder="Name" maxLength={30} aria-label="Channel name" />
              <select className="select input sm" style={{ width: 'auto' }} value={chKind} onChange={(e) => setChKind(e.target.value as ChannelKind)} aria-label="Channel type">
                <option value="text">Text</option><option value="voice">Voice</option>
              </select>
              <button className="btn sm" type="submit" disabled={!chName.trim()}><Plus size={14} /> Add</button>
            </form>
          )}
        </section>

        <section className="card glass">
          <div className="card-head"><h3>Community</h3>{!canEdit && <span className="faint"><Lock size={12} /> View only</span>}</div>
          <label className="field"><span>Name</span><input className="input sm" disabled={!canEdit} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={40} /></label>
          <label className="field"><span>Tagline</span><input className="input sm" disabled={!canEdit} value={edit.tagline} onChange={(e) => setEdit({ ...edit, tagline: e.target.value })} maxLength={80} /></label>
          <label className="field"><span>Description</span><textarea className="textarea" disabled={!canEdit} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} maxLength={400} /></label>
          <div className="field"><span>Colour</span>
            <div className="row wrap">{COLORS.map((col) => <button key={col} disabled={!canEdit} aria-label={'Colour ' + col} aria-pressed={c.color === col} onClick={() => s.updateCommunity(c.id, { color: col })} style={{ width: 28, height: 28, borderRadius: 9, background: col, border: c.color === col ? '3px solid var(--ink)' : '1px solid var(--line)' }} />)}</div>
          </div>
          <div className="field"><span>Who can join</span>
            <div className="chips">
              {(['approval', 'open'] as JoinPolicy[]).map((p) => <button key={p} disabled={!canEdit} className={'chip' + (c.joinPolicy === p ? ' on' : '')} onClick={() => s.updateCommunity(c.id, { joinPolicy: p })}>{p === 'approval' ? 'Heads approve' : 'Anyone'}</button>)}
            </div>
          </div>
          <div className="spread">
            <span className="faint">Invite code <strong style={{ color: 'var(--ink)' }}>{c.inviteCode}</strong></span>
            {canEdit && <button className="btn sm ghost" onClick={() => { s.regenerateInvite(c.id); toast('New invite code made. The old one stops working.') }}><RefreshCw size={14} /> New code</button>}
          </div>
          {canEdit && <button className="btn primary sm" style={{ justifySelf: 'start' }} disabled={edit.name.trim().length < 3}
            onClick={() => { s.updateCommunity(c.id, { name: edit.name.trim(), tagline: edit.tagline.trim(), description: edit.description.trim() }); toast('Saved') }}>Save changes</button>}
        </section>
      </div>

      {delRole && <Confirm title="Delete this role?" body="People with this role become Members." action="Delete role" danger onYes={() => { s.deleteRole(c.id, delRole); toast('Role deleted') }} onClose={() => setDelRole(null)} />}
      {delCh && <Confirm title="Delete this channel?" body="Its messages are deleted too. A community always keeps at least one text channel." action="Delete" danger onYes={() => { s.deleteChannel(c.id, delCh); toast('Channel deleted') }} onClose={() => setDelCh(null)} />}
    </div>
  )
}

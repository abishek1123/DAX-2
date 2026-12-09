import { BadgeCheck, Hash, ImagePlus, Layers, Lock, Palette, Plus, Trash2, Volume2 } from 'lucide-react'
import { VerifyBadge } from '../app/common'
import { useState } from 'react'
import { PERMS } from '../core/perms'
import { can, isHead, useCommunity, useStore } from '../core/store'
import type { ChannelKind, ID, JoinPolicy } from '../core/types'
import { Confirm, Switch, toast } from '../shared/ui'
import { Select } from '../shared/Select'
import { CBadge } from '../shared/ui'
import { shrinkImage, WALL_PRESETS, wallpaperCss } from '../shared/wallpaper'
import { QuestionsCard } from './QuestionsEditor'
import { AdvisorSettings } from '../features/advisor/AdvisorSettings'
import { AddonsCard } from '../features/addons/AddonsCard'

const COLORS = ['#4f8cff', '#ff7a59', '#a78bfa', '#22c55e', '#f5b544', '#14b8a6', '#f472b6', '#ef4444']

export function CSettings() {
  const c = useCommunity()
  const s = useStore()
  const meId = s.meId!
  const [roleName, setRoleName] = useState('')
  const [chName, setChName] = useState('')
  const chKind: ChannelKind = 'text' // voice rooms come back with real calls
  const [delRole, setDelRole] = useState<ID | null>(null)
  const [delCh, setDelCh] = useState<ID | null>(null)
  const [delDom, setDelDom] = useState<ID | null>(null)
  const [dom, setDom] = useState({ name: '', description: '' })
  const [chDomain, setChDomain] = useState<string>('')
  const [ver, setVer] = useState({ institution: '', officialName: '', contact: '', note: '' })
  const [verErr, setVerErr] = useState('')
  const [edit, setEdit] = useState(() => ({ name: c?.name ?? '', tagline: c?.tagline ?? '', description: c?.description ?? '', emailDomain: c?.emailDomain ?? '' }))
  if (!c) return null
  const canRoles = can(s, c.id, meId, 'manage_roles')
  const canChannels = can(s, c.id, meId, 'manage_channels')
  const canEdit = can(s, c.id, meId, 'edit_community')
  const head = isHead(s, c.id, meId)
  const v = c.verification
  const count = (rid: ID) => s.memberships.filter((m) => m.communityId === c.id && m.roleId === rid).length

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Settings</h1></div>
      </div>

      <QuestionsCard c={c} />
      <AddonsCard c={c} />
      {head && c.kind === 'club' && <AdvisorSettings cid={c.id} clubName={c.name} />}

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
          <div className="card-head"><h3>Channels</h3></div>
          <div className="list">
            {c.channels.filter((ch) => ch.kind === 'text').map((ch) => (
              <div key={ch.id} className="li">
                {ch.kind === 'text' ? <Hash size={16} /> : <Volume2 size={16} />}
                <div className="grow li-title">{ch.name}</div>
                {ch.domainId && <span className="tag">{c.domains.find((d) => d.id === ch.domainId)?.name}</span>}
                {ch.headsOnly && <span className="tag">Heads post</span>}
                {canChannels && !(ch.kind === 'text' && c.channels.filter((x) => x.kind === 'text').length <= 1) && <button className="icon-btn sm" onClick={() => setDelCh(ch.id)} aria-label={`Delete ${ch.name}`}><Trash2 size={15} /></button>}
              </div>
            ))}
          </div>
          {canChannels && (
            <form className="row wrap" onSubmit={(e) => { e.preventDefault(); s.addChannel(c.id, chName, chKind, chDomain || null); setChName(''); toast('Channel added') }}>
              <input className="input sm grow" value={chName} onChange={(e) => setChName(e.target.value)} placeholder="Name" maxLength={30} aria-label="Channel name" />
              {c.domains.length > 0 && (
                <Select className="input sm" style={{ width: 'auto' }} value={chDomain} onChange={(e) => setChDomain(e.target.value)} aria-label="Channel domain">
                  <option value="">Whole community</option>
                  {c.domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              )}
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
          <label className="row" style={{ gap: 10 }}>
            <Switch on={c.listed !== false} disabled={!canEdit} label="Show in Discover" onChange={() => s.updateCommunity(c.id, { listed: c.listed === false })} />
            <span><strong>Show in Discover</strong><br /><span className="faint">Off = invite-only: people need an invite from Members to find it.</span></span>
          </label>
          <label className="field"><span>Only people with this college email can join <span className="faint">(optional)</span></span>
            <div className="row">
              <span className="faint">@</span>
              <input className="input sm grow" id="email-domain" disabled={!canEdit} value={edit.emailDomain} onChange={(e) => setEdit({ ...edit, emailDomain: e.target.value.trim().toLowerCase().replace(/^@/, '') })} placeholder="e.g. vitstudent.ac.in" maxLength={60} />
            </div>
            <small className="faint">Joiners must have confirmed an email on this domain. Leave empty to allow anyone.</small>
          </label>
          {canEdit && <button className="btn primary sm" style={{ justifySelf: 'start' }} disabled={edit.name.trim().length < 3}
            onClick={() => {
              if (edit.emailDomain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(edit.emailDomain)) return toast('That email domain does not look right, e.g. vitstudent.ac.in', 'bad')
              s.updateCommunity(c.id, { name: edit.name.trim(), tagline: edit.tagline.trim(), description: edit.description.trim(), emailDomain: edit.emailDomain || null }); toast('Saved')
            }}>Save changes</button>}
        </section>
      </div>

      <div className="cards" style={{ ['--cols' as string]: 2 }}>
        <section className="card glass" id="verify-card">
          <div className="card-head"><h3 className="row"><BadgeCheck size={18} /> Verification</h3><VerifyBadge c={c} /></div>
          {v.status === 'verified' && <p className="muted">Verified as <strong>{v.officialName}</strong> at {v.institution}. Everyone sees the badge on this club.</p>}
          {v.status === 'pending' && <p className="muted">The dax team is checking <strong>{v.officialName}</strong> at {v.institution}. This usually takes a day or two.</p>}
          {(v.status === 'none' || v.status === 'rejected') && (
            head ? (
              <form className="stack" style={{ gap: 10 }} onSubmit={(e) => {
                e.preventDefault()
                const r = s.requestVerification(c.id, ver)
                if (!r.ok) setVerErr(r.error); else { setVerErr(''); toast('Sent to the dax team for review') }
              }}>
                {v.status === 'rejected' && <div className="err">Last request was not approved{v.reason ? `: ${v.reason}` : ''}. Fix the details and ask again.</div>}
                <p className="muted">Is this an official club of a college or institution? Ask the dax team to verify it.</p>
                <input className="input sm" value={ver.institution} onChange={(e) => setVer({ ...ver, institution: e.target.value })} placeholder="Institution, e.g. VIT Vellore" aria-label="Institution" />
                <input className="input sm" value={ver.officialName} onChange={(e) => setVer({ ...ver, officialName: e.target.value })} placeholder="Official club name at that institution" aria-label="Official club name" />
                <input className="input sm" value={ver.contact} onChange={(e) => setVer({ ...ver, contact: e.target.value })} placeholder="Your role or a contact (optional)" aria-label="Contact" />
                {verErr && <div className="err">{verErr}</div>}
                <button className="btn sm primary" type="submit" style={{ justifySelf: 'start' }}>Request verification</button>
              </form>
            ) : <p className="muted">Not verified. Only a head can ask for verification.</p>
          )}
        </section>

        <section className="card glass" id="domains-card">
          <div className="card-head"><h3 className="row"><Layers size={18} /> Domains</h3><span className="faint">{c.domains.length}</span></div>
          <p className="muted">Split the community into teams, like ML, AI, Development and Finance. Each domain gets its own tasks, channels and documents in the sidebar.</p>
          <div className="list">
            {c.domains.map((d) => (
              <div key={d.id} className="li">
                <span className="dot" style={{ background: d.color, width: 10, height: 10 }} />
                <div className="grow"><div className="li-title">{d.name}</div>{d.description && <div className="li-sub">{d.description}</div>}</div>
                <span className="faint nowrap">{s.memberships.filter((m) => m.communityId === c.id && m.domainIds.includes(d.id)).length} people</span>
                {canChannels && <button className="icon-btn sm" onClick={() => setDelDom(d.id)} aria-label={`Delete ${d.name}`}><Trash2 size={15} /></button>}
              </div>
            ))}
            {c.domains.length === 0 && <div className="faint">No domains yet.</div>}
          </div>
          {canChannels && (
            <form className="row wrap" onSubmit={(e) => {
              e.preventDefault()
              const r = s.addDomain(c.id, dom.name, COLORS[c.domains.length % COLORS.length]!, dom.description)
              if (!r.ok) toast(r.error, 'bad'); else { setDom({ name: '', description: '' }); toast('Domain added') }
            }}>
              <input className="input sm" style={{ width: 150 }} value={dom.name} onChange={(e) => setDom({ ...dom, name: e.target.value })} placeholder="Name, e.g. ML" maxLength={24} aria-label="Domain name" id="domain-name" />
              <input className="input sm grow" style={{ minWidth: 160 }} value={dom.description} onChange={(e) => setDom({ ...dom, description: e.target.value })} placeholder="What it covers (optional)" maxLength={120} aria-label="Domain description" />
              <button className="btn sm primary" type="submit" disabled={!dom.name.trim()}><Plus size={14} /> Add domain</button>
            </form>
          )}
        </section>
      </div>

      <section className="card glass" id="look-card">
        <div className="card-head"><h3 className="row"><Palette size={18} /> Look</h3>{!canEdit && <span className="faint"><Lock size={12} /> View only</span>}</div>
        <div className="look-grid">
          <div className="stack" style={{ gap: 10 }}>
            <span className="section-title">Club picture</span>
            <div className="row" style={{ gap: 14 }}>
              <CBadge c={c} size={72} />
              <div className="stack" style={{ gap: 8 }}>
                <label className={'btn sm' + (canEdit ? '' : ' disabled')} aria-disabled={!canEdit}>
                  <ImagePlus size={15} /> {c.avatar ? 'Change picture' : 'Upload picture'}
                  <input type="file" accept="image/*" hidden id="club-dp" disabled={!canEdit} onChange={async (e) => {
                    const f = e.target.files?.[0]; e.target.value = ''
                    if (!f) return
                    try { s.updateCommunity(c.id, { avatar: await shrinkImage(f, 256, true) }); toast('Club picture updated') } catch (err) { toast((err as Error).message, 'bad') }
                  }} />
                </label>
                {c.avatar && canEdit && <button className="btn sm ghost" onClick={() => { s.updateCommunity(c.id, { avatar: null }); toast('Picture removed') }}><Trash2 size={14} /> Remove</button>}
              </div>
            </div>
            <span className="faint">Shows in the sidebar, Discover and everywhere the club appears. Square images look best.</span>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <span className="section-title">Wallpaper</span>
            <div className="wall-picks" role="radiogroup" aria-label="Wallpaper">
              <button role="radio" aria-checked={!c.wallpaper} disabled={!canEdit} className={'wall-pick' + (!c.wallpaper ? ' on' : '')} style={{ background: wallpaperCss(null, c.color) }} onClick={() => s.updateCommunity(c.id, { wallpaper: null })}><span>None</span></button>
              {WALL_PRESETS.map((p) => (
                <button key={p.id} role="radio" aria-checked={c.wallpaper === 'p:' + p.id} disabled={!canEdit} className={'wall-pick' + (c.wallpaper === 'p:' + p.id ? ' on' : '')} style={{ background: p.css }} onClick={() => s.updateCommunity(c.id, { wallpaper: 'p:' + p.id })}><span>{p.label}</span></button>
              ))}
              <label className={'wall-pick upload' + (c.wallpaper && !c.wallpaper.startsWith('p:') ? ' on' : '')} style={c.wallpaper && !c.wallpaper.startsWith('p:') ? { background: wallpaperCss(c.wallpaper, c.color) } : undefined} aria-disabled={!canEdit}>
                <ImagePlus size={18} /><span>Your image</span>
                <input type="file" accept="image/*" hidden id="club-wall" disabled={!canEdit} onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = ''
                  if (!f) return
                  try { s.updateCommunity(c.id, { wallpaper: await shrinkImage(f, 1600) }); toast('Wallpaper set') } catch (err) { toast((err as Error).message, 'bad') }
                }} />
              </label>
            </div>
            <span className="faint">Fills the background whenever you are inside this club, and the banner on its overview.</span>
          </div>
        </div>
      </section>

      {delRole && <Confirm title="Delete this role?" body="People with this role become Members." action="Delete role" danger onYes={() => { s.deleteRole(c.id, delRole); toast('Role deleted') }} onClose={() => setDelRole(null)} />}
      {delDom && <Confirm title="Delete this domain?" body="Its tasks, channels and documents stay, and move back to the whole community." action="Delete domain" danger onYes={() => { s.deleteDomain(c.id, delDom); toast('Domain deleted') }} onClose={() => setDelDom(null)} />}
      {delCh && <Confirm title="Delete this channel?" body="Its messages are deleted too. A community always keeps at least one text channel." action="Delete" danger onYes={() => { s.deleteChannel(c.id, delCh); toast('Channel deleted') }} onClose={() => setDelCh(null)} />}
    </div>
  )
}

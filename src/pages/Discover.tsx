import { BadgeCheck, KeyRound, Plus, Search, SlidersHorizontal, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { VerifyBadge } from '../app/common'
import { allInterests } from '../core/seed'
import { useMe, useStore } from '../core/store'
import type { CommunityKind, JoinPolicy } from '../core/types'
import { CBadge, Empty, Modal, toast } from '../shared/ui'
import { JoinModal } from './JoinForm'

const COLORS = ['#4f8cff', '#ff7a59', '#a78bfa', '#22c55e', '#f5b544', '#14b8a6', '#f472b6', '#ef4444']

export function CreateCommunityModal({ onClose }: { onClose: () => void }) {
  const me = useMe()
  const create = useStore((s) => s.createCommunity)
  const go = useStore((s) => s.go)
  const communities = useStore((s) => s.communities)
  const topics = useMemo(() => allInterests(communities), [communities])
  const [f, setF] = useState({ name: '', kind: 'club' as CommunityKind, tagline: '', color: COLORS[0]!, joinPolicy: 'approval' as JoinPolicy, tags: me?.interests.slice(0, 2) ?? [] })
  const [verify, setVerify] = useState(false)
  const [v, setV] = useState({ institution: '', officialName: '', contact: '', note: '' })
  const [newTopic, setNewTopic] = useState('')
  const [err, setErr] = useState('')
  const addTopic = () => {
    const t = newTopic.trim().slice(0, 24)
    if (!t) return
    const existing = topics.find((x) => x.toLowerCase() === t.toLowerCase())
    const name = existing ?? t
    if (!f.tags.includes(name)) setF({ ...f, tags: [...f.tags, name].slice(0, 5) })
    setNewTopic('')
  }
  const save = () => {
    if (f.name.trim().length < 3) return setErr('Name needs at least 3 characters.')
    if (verify && v.institution.trim().length < 3) return setErr('Enter the institution that recognises this club, e.g. VIT Vellore.')
    if (verify && v.officialName.trim().length < 3) return setErr('Enter the club\'s official name at that institution.')
    const id = create({ ...f, tagline: f.tagline || (f.kind === 'club' ? 'A new club on dax' : 'A new hangout'), verify: verify ? v : null })
    toast(verify ? `${f.name.trim()} is ready. Verification is now under review.` : `${f.name.trim()} is ready. You are the head.`)
    go('c:about', id)
    onClose()
  }
  return (
    <Modal title="Start a community" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} id="create-save">Create</button></>}>
      <div className="chips">
        <button className={'chip' + (f.kind === 'club' ? ' on' : '')} onClick={() => setF({ ...f, kind: 'club', joinPolicy: 'approval' })}>Club · structured, with heads and tasks</button>
        <button className={'chip' + (f.kind === 'hangout' ? ' on' : '')} onClick={() => setF({ ...f, kind: 'hangout', joinPolicy: 'open' })}>Hangout · casual, like a server</button>
      </div>
      <label className="field"><span>Name</span><input id="create-name" className="input" autoFocus value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); setErr('') }} maxLength={40} placeholder="e.g. Drone Racing Club" /></label>
      <label className="field"><span>One line about it</span><input className="input" value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} maxLength={80} placeholder="What is it for?" /></label>
      <div className="field"><span>Topics <span className="faint">(up to 5; a new topic is added to everyone's interest list)</span></span>
        <div className="chips">{[...new Set([...topics, ...f.tags])].map((i) => <button key={i} className={'chip' + (f.tags.includes(i) ? ' on' : '')} onClick={() => setF({ ...f, tags: f.tags.includes(i) ? f.tags.filter((x) => x !== i) : [...f.tags, i].slice(0, 5) })}>{i}</button>)}</div>
        <div className="row">
          <input className="input sm" style={{ maxWidth: 240 }} value={newTopic} onChange={(e) => setNewTopic(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTopic() } }} placeholder="New topic, e.g. Drones" aria-label="New topic" />
          <button type="button" className="btn sm" onClick={addTopic} disabled={!newTopic.trim()}><Plus size={14} /> Add topic</button>
        </div>
      </div>
      <div className="field"><span>Colour</span>
        <div className="row wrap">{COLORS.map((c) => <button key={c} aria-label={'Colour ' + c} aria-pressed={f.color === c} onClick={() => setF({ ...f, color: c })} style={{ width: 32, height: 32, borderRadius: 10, background: c, border: f.color === c ? '3px solid var(--ink)' : '1px solid var(--line)' }} />)}</div>
      </div>
      <div className="field"><span>Who can join</span>
        <div className="chips">
          <button className={'chip' + (f.joinPolicy === 'approval' ? ' on' : '')} onClick={() => setF({ ...f, joinPolicy: 'approval' })}>Heads approve each request</button>
          <button className={'chip' + (f.joinPolicy === 'open' ? ' on' : '')} onClick={() => setF({ ...f, joinPolicy: 'open' })}>Anyone can join</button>
        </div>
      </div>
      <div className="glass-soft" style={{ padding: 14, display: 'grid', gap: 12 }}>
        <label className="row" style={{ gap: 10, cursor: 'pointer' }}>
          <input type="checkbox" id="create-verify" checked={verify} onChange={(e) => setVerify(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
          <span><strong><BadgeCheck size={15} style={{ verticalAlign: -2 }} /> This is an official club of an institution</strong><br /><span className="faint">The dax team checks it, then it gets a Verified badge so people know it is real.</span></span>
        </label>
        {verify && (
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            <label className="field"><span>Institution</span><input id="verify-inst" className="input sm" value={v.institution} onChange={(e) => { setV({ ...v, institution: e.target.value }); setErr('') }} placeholder="e.g. VIT Vellore" maxLength={80} /></label>
            <label className="field"><span>Official club name</span><input id="verify-club" className="input sm" value={v.officialName} onChange={(e) => { setV({ ...v, officialName: e.target.value }); setErr('') }} placeholder="As the institution lists it" maxLength={80} /></label>
            <label className="field"><span>Your role or contact <span className="faint">(optional)</span></span><input className="input sm" value={v.contact} onChange={(e) => setV({ ...v, contact: e.target.value })} placeholder="e.g. President, faculty coordinator's email" maxLength={80} /></label>
            <label className="field"><span>Anything that helps us check <span className="faint">(optional)</span></span><input className="input sm" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="e.g. listed on the student welfare page" maxLength={300} /></label>
          </div>
        )}
      </div>
      {err && <div className="err">{err}</div>}
    </Modal>
  )
}

export function Discover() {
  const s = useStore()
  const meId = s.meId!
  const me = s.users.find((u) => u.id === meId)
  const [q, setQ] = useState('')
  type Kind = 'all' | CommunityKind | 'verified'
  type Join = 'any' | 'open' | 'approval'
  const [tag, setTag] = useState<string | null>(null)
  const [kind, setKind] = useState<Kind>('all')
  const [join, setJoin] = useState<Join>('any')
  const [panel, setPanel] = useState(false)
  const [draft, setDraft] = useState<{ tag: string | null; kind: Kind; join: Join }>({ tag: null, kind: 'all', join: 'any' })
  const [codeOpen, setCodeOpen] = useState(false)
  const [applying, setApplying] = useState<string | null>(null)
  const active = (tag ? 1 : 0) + (kind !== 'all' ? 1 : 0) + (join !== 'any' ? 1 : 0)
  const topics = useMemo(() => allInterests(s.communities), [s.communities])
  const [code, setCode] = useState('')
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const score = (tags: string[]) => tags.filter((x) => me?.interests.includes(x)).length
    return s.communities
      .filter((c) => (join === 'any' || c.joinPolicy === join) && (kind === 'all' || (kind === 'verified' ? c.verification.status === 'verified' : c.kind === kind)) && (!tag || c.tags.includes(tag)) && (!t || c.name.toLowerCase().includes(t) || c.tagline.toLowerCase().includes(t)))
      .sort((a, b) => score(b.tags) - score(a.tags) || a.name.localeCompare(b.name))
  }, [s.communities, q, tag, kind, join, me])

  const joinCode = () => {
    const r = s.joinByCode(code)
    toast(r.message, r.ok ? 'ok' : 'bad')
    if (r.ok && r.id) { setCode(''); s.go('c:about', r.id) }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Discover</h1></div>
      </div>
      <div className="row wrap" style={{ position: 'relative' }}>
        <div className="search" style={{ display: 'block', width: 'min(360px, 100%)' }}>
          <Search size={17} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search communities" />
        </div>
        <button className={'btn' + (active ? ' primary' : '')} id="filter-btn" aria-expanded={panel} onClick={() => { setDraft({ tag, kind, join }); setPanel(!panel) }}>
          <SlidersHorizontal size={16} /> Filter{active ? ` · ${active}` : ''}
        </button>
        <div style={{ marginLeft: 'auto' }}>
          {codeOpen ? (
            <form className="row" onSubmit={(e) => { e.preventDefault(); joinCode() }}>
              <input className="input sm" id="invite-code" autoFocus style={{ width: 150, textTransform: 'uppercase' }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code" aria-label="Invite code" maxLength={8} />
              <button className="btn sm" type="submit" disabled={!code.trim()}><KeyRound size={14} /> Join</button>
            </form>
          ) : <button className="btn sm ghost" onClick={() => setCodeOpen(true)}><KeyRound size={14} /> Invite code</button>}
        </div>
        {panel && (
          <div className="filter-panel glass glass-strong" id="filter-panel" role="dialog" aria-label="Filters">
            <div className="fp-group">
              <span>Type</span>
              <div className="chips">
                {(['all', 'verified', 'club', 'hangout'] as const).map((k) => <button key={k} className={'chip' + (draft.kind === k ? ' on' : '')} onClick={() => setDraft({ ...draft, kind: k })}>{k === 'verified' && <BadgeCheck size={14} />}{k === 'all' ? 'All' : k === 'verified' ? 'Verified clubs' : k === 'club' ? 'Clubs' : 'Hangouts'}</button>)}
              </div>
            </div>
            <div className="fp-group">
              <span>Who can join</span>
              <div className="chips">
                {(['any', 'open', 'approval'] as const).map((k) => <button key={k} className={'chip' + (draft.join === k ? ' on' : '')} onClick={() => setDraft({ ...draft, join: k })}>{k === 'any' ? 'Anyone or approval' : k === 'open' ? 'Open to all' : 'Heads approve'}</button>)}
              </div>
            </div>
            <div className="fp-group">
              <span>Topic</span>
              <div className="chips">
                <button className={'chip' + (!draft.tag ? ' on' : '')} onClick={() => setDraft({ ...draft, tag: null })}>Any topic</button>
                {topics.map((i) => <button key={i} className={'chip' + (draft.tag === i ? ' on' : '')} onClick={() => setDraft({ ...draft, tag: draft.tag === i ? null : i })}>{i}</button>)}
              </div>
            </div>
            <div className="spread">
              <button className="btn ghost" onClick={() => setDraft({ tag: null, kind: 'all', join: 'any' })}>Reset</button>
              <div className="row">
                <button className="btn" onClick={() => setPanel(false)}>Cancel</button>
                <button className="btn primary" id="filter-apply" onClick={() => { setTag(draft.tag); setKind(draft.kind); setJoin(draft.join); setPanel(false) }}>Apply</button>
              </div>
            </div>
          </div>
        )}
      </div>
      {list.length === 0 && <div className="glass"><Empty icon={<Users size={28} />} title="Nothing matches" /></div>}
      <div className="cards">
        {list.map((c) => {
          const joined = s.memberships.some((m) => m.communityId === c.id && m.userId === meId)
          const requested = s.joinRequests.some((r) => r.communityId === c.id && r.userId === meId)
          const count = s.memberships.filter((m) => m.communityId === c.id).length
          return (
            <section key={c.id} className="card glass">
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <CBadge c={c} size={48} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <h3>{c.name}</h3>
                  <div className="faint">{c.kind === 'club' ? 'Club' : 'Hangout'} · {count} member{count === 1 ? '' : 's'} · {c.joinPolicy === 'open' ? 'Open' : 'Approval needed'}</div>
                </div>
              </div>
              <div><VerifyBadge c={c} /></div>
              <p className="muted">{c.tagline}</p>
              <div className="chips">{c.tags.map((t) => <span key={t} className={'tag' + (me?.interests.includes(t) ? ' accent' : '')}>{t}</span>)}</div>
              <div>
                {joined ? <button className="btn sm" onClick={() => s.go('c:about', c.id)}>Open</button>
                  : requested ? <button className="btn sm" disabled>Request sent</button>
                  : <button className="btn sm primary" data-join={c.id} onClick={() => {
                      if ((c.questions ?? []).length || c.joinPolicy !== 'open') return setApplying(c.id)
                      const r = s.joinCommunity(c.id)
                      toast(r === 'joined' ? `You joined ${c.name}` : `Request sent to ${c.name}'s heads`)
                    }}>{c.joinPolicy === 'open' ? 'Join' : 'Apply to join'}</button>}
              </div>
            </section>
          )
        })}
      </div>
      {applying && (() => { const ac = s.communities.find((x) => x.id === applying); return ac ? <JoinModal c={ac} onClose={() => setApplying(null)} /> : null })()}
    </div>
  )
}

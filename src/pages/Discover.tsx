import { KeyRound, Plus, Search, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { INTERESTS } from '../core/seed'
import { useMe, useStore } from '../core/store'
import type { CommunityKind, JoinPolicy } from '../core/types'
import { CBadge, Empty, Modal, toast } from '../shared/ui'

const COLORS = ['#4f8cff', '#ff7a59', '#a78bfa', '#22c55e', '#f5b544', '#14b8a6', '#f472b6', '#ef4444']

export function CreateCommunityModal({ onClose }: { onClose: () => void }) {
  const me = useMe()
  const create = useStore((s) => s.createCommunity)
  const go = useStore((s) => s.go)
  const [f, setF] = useState({ name: '', kind: 'club' as CommunityKind, tagline: '', color: COLORS[0]!, joinPolicy: 'approval' as JoinPolicy, tags: me?.interests.slice(0, 2) ?? [] })
  const [err, setErr] = useState('')
  const save = () => {
    if (f.name.trim().length < 3) return setErr('Name needs at least 3 characters.')
    const id = create({ ...f, tagline: f.tagline || (f.kind === 'club' ? 'A new club on dax' : 'A new hangout') })
    toast(`${f.name.trim()} is ready. You are the head.`)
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
      <div className="field"><span>Topics</span>
        <div className="chips">{INTERESTS.map((i) => <button key={i} className={'chip' + (f.tags.includes(i) ? ' on' : '')} onClick={() => setF({ ...f, tags: f.tags.includes(i) ? f.tags.filter((x) => x !== i) : [...f.tags, i].slice(0, 4) })}>{i}</button>)}</div>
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
      {err && <div className="err">{err}</div>}
    </Modal>
  )
}

export function Discover() {
  const s = useStore()
  const meId = s.meId!
  const me = s.users.find((u) => u.id === meId)
  const [q, setQ] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [kind, setKind] = useState<'all' | CommunityKind>('all')
  const [code, setCode] = useState('')
  const [creating, setCreating] = useState(false)
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const score = (tags: string[]) => tags.filter((x) => me?.interests.includes(x)).length
    return s.communities
      .filter((c) => (kind === 'all' || c.kind === kind) && (!tag || c.tags.includes(tag)) && (!t || c.name.toLowerCase().includes(t) || c.tagline.toLowerCase().includes(t)))
      .sort((a, b) => score(b.tags) - score(a.tags) || a.name.localeCompare(b.name))
  }, [s.communities, q, tag, kind, me])

  const joinCode = () => {
    const r = s.joinByCode(code)
    toast(r.message, r.ok ? 'ok' : 'bad')
    if (r.ok && r.id) { setCode(''); s.go('c:about', r.id) }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Discover</h1><p>Clubs on campus and casual hangouts. The ones that match what you like come first.</p></div>
        <button className="btn primary" onClick={() => setCreating(true)} id="create-community"><Plus size={16} /> Start a community</button>
      </div>
      <div className="row wrap">
        <div className="search" style={{ display: 'block', width: 'min(320px, 100%)' }}>
          <Search size={17} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search communities" />
        </div>
        <div className="chips">
          {(['all', 'club', 'hangout'] as const).map((k) => <button key={k} className={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k === 'club' ? 'Clubs' : 'Hangouts'}</button>)}
        </div>
        <form className="row" style={{ marginLeft: 'auto' }} onSubmit={(e) => { e.preventDefault(); joinCode() }}>
          <input className="input sm" id="invite-code" style={{ width: 150, textTransform: 'uppercase' }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code" aria-label="Invite code" maxLength={8} />
          <button className="btn sm" type="submit" disabled={!code.trim()}><KeyRound size={14} /> Join</button>
        </form>
      </div>
      <div className="chips">
        <button className={'chip' + (!tag ? ' on' : '')} onClick={() => setTag(null)}>Any topic</button>
        {INTERESTS.map((i) => <button key={i} className={'chip' + (tag === i ? ' on' : '')} onClick={() => setTag(tag === i ? null : i)}>{i}</button>)}
      </div>
      {list.length === 0 && <div className="glass"><Empty icon={<Users size={28} />} title="Nothing matches">Try another topic, or start the community yourself.</Empty></div>}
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
              <p className="muted">{c.tagline}</p>
              <div className="chips">{c.tags.map((t) => <span key={t} className={'tag' + (me?.interests.includes(t) ? ' accent' : '')}>{t}</span>)}</div>
              <div>
                {joined ? <button className="btn sm" onClick={() => s.go('c:about', c.id)}>Open</button>
                  : requested ? <button className="btn sm" disabled>Request sent</button>
                  : <button className="btn sm primary" onClick={() => {
                      const r = s.joinCommunity(c.id)
                      toast(r === 'joined' ? `You joined ${c.name}` : `Request sent to ${c.name}'s heads`)
                    }}>{c.joinPolicy === 'open' ? 'Join' : 'Ask to join'}</button>}
              </div>
            </section>
          )
        })}
      </div>
      {creating && <CreateCommunityModal onClose={() => setCreating(false)} />}
    </div>
  )
}

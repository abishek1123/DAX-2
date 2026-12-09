import { ArrowLeft, BadgeCheck, KeyRound, Plus, Search, SlidersHorizontal, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { UserAvatar, VerifyBadge } from '../app/common'
import { REMOTE, supabase } from '../core/backend'
import { loadDiscover } from '../core/sync'
import { eventWhen, timeAgo } from '../core/util'
import { allInterests } from '../core/seed'
import { useMe, useStore } from '../core/store'
import type { CommunityKind, JoinPolicy } from '../core/types'
import { CBadge, Empty, Modal, toast } from '../shared/ui'
import { JoinModal } from './JoinForm'
import { ClubDrives, RecruitStrip } from '../features/recruit/Applicant'
import { FeaturedWork } from '../features/addons/CGallery'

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
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (f.name.trim().length < 3) return setErr('Name needs at least 3 characters.')
    if (verify && v.institution.trim().length < 3) return setErr('Enter the institution that recognises this club, e.g. VIT Vellore.')
    if (verify && v.officialName.trim().length < 3) return setErr('Enter the club\'s official name at that institution.')
    setBusy(true)
    const id = await create({ ...f, tagline: f.tagline || (f.kind === 'club' ? 'A new club on dax' : 'A new hangout'), verify: verify ? v : null })
    setBusy(false)
    if (!id) return
    toast(verify ? `${f.name.trim()} is ready. Verification is now under review.` : `${f.name.trim()} is ready. You are the head.`)
    go('c:about', id)
    onClose()
  }
  return (
    <Modal title="Start a community" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={busy} id="create-save">{busy ? 'Creating…' : 'Create'}</button></>}>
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

/** A club's page before you join: what it is, who runs it, what is coming up. */
function ClubPreview({ cid, invite }: { cid: string; invite: string | null }) {
  const s = useStore()
  const c = s.communities.find((x) => x.id === cid)
  const meId = s.meId!
  const [data, setData] = useState<Preview | null>(null)
  const [applying, setApplying] = useState(false)
  const joined = s.memberships.some((m) => m.communityId === cid && m.userId === meId)
  const req = s.joinRequests.find((r) => r.communityId === cid && r.userId === meId)
  useEffect(() => {
    let live = true
    if (REMOTE) {
      void supabase.rpc('community_preview', { cid }).then(({ data: d }) => {
        if (!live || !d) return
        const p = d as RemotePreview
        import('../core/sync').then(({ ingest }) => useStore.setState((st) => { ingest(st as never, 'communities', p.community) }))
        setData({
          heads: p.heads.map((h) => ({ id: h.user_id, name: h.alias, role: h.role })),
          events: p.events.map((e) => ({ id: e.id, title: e.title, start: Date.parse(e.starts_at), place: e.place })),
          news: p.announcements.map((a) => ({ id: a.id, text: a.text, at: Date.parse(a.created_at) })),
        })
      })
    } else {
      const st = useStore.getState()
      const c0 = st.communities.find((x) => x.id === cid)
      setData({
        heads: st.memberships.filter((m) => m.communityId === cid && (c0?.roles.find((r) => r.id === m.roleId)?.rank ?? 9) <= 1)
          .map((m) => ({ id: m.userId, name: m.alias, role: c0?.roles.find((r) => r.id === m.roleId)?.name ?? '' })).slice(0, 8),
        events: st.events.filter((e) => e.communityId === cid && e.start > Date.now()).sort((a, b) => a.start - b.start).slice(0, 3).map((e) => ({ id: e.id, title: e.title, start: e.start, place: e.place })),
        news: st.posts.filter((p) => p.communityId === cid && p.kind === 'announcement').slice(0, 3).map((p) => ({ id: p.id, text: p.text.slice(0, 280), at: p.at })),
      })
    }
    return () => { live = false }
  }, [cid])
  if (!c) return <div className="page"><div className="glass"><Empty icon={<Users size={28} />} title="Loading…" /></div></div>
  const count = c.memberCount ?? s.memberships.filter((m) => m.communityId === c.id).length
  return (
    <div className="page">
      <div className="row"><button className="btn sm ghost" onClick={() => s.preview(null)}><ArrowLeft size={15} /> All communities</button></div>
      <section className="glass preview-hero" style={{ borderTop: `4px solid ${c.color}` }}>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <CBadge c={c} size={64} />
          <div className="grow" style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0 }}>{c.name}</h1>
            <div className="faint">{c.kind === 'club' ? 'Club' : 'Hangout'} · {count} member{count === 1 ? '' : 's'} · {c.joinPolicy === 'open' ? 'Anyone can join' : 'Heads approve each request'}{c.emailDomain ? ` · @${c.emailDomain} emails only` : ''}</div>
            <div style={{ marginTop: 8 }}><VerifyBadge c={c} /></div>
          </div>
          <div>
            {joined ? <button className="btn primary" onClick={() => s.go('c:about', c.id)}>Open</button>
              : req && req.status !== 'declined' ? <div className="row"><span className="tag warn">Request sent</span><button className="btn sm ghost" onClick={() => { s.withdrawRequest(c.id); toast('Request withdrawn') }}>Withdraw</button></div>
              : <button className="btn primary" id="preview-apply" onClick={() => setApplying(true)}>{c.joinPolicy === 'open' || invite ? 'Join' : 'Apply to join'}</button>}
          </div>
        </div>
        {req?.status === 'declined' && <div className="err">Your last request was not accepted{req.reason ? `: ${req.reason}` : '.'} You can apply again after a day.</div>}
        <p className="muted" style={{ margin: 0 }}>{c.description || c.tagline}</p>
        <div className="chips">{c.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>
      </section>
      {!joined && <ClubDrives cid={c.id} />}
      <FeaturedWork cid={c.id} />
      <div className="cards">
        <section className="card glass"><h3>Who runs it</h3>
          {data?.heads.length ? data.heads.map((h) => <div key={h.id} className="row"><UserAvatar id={h.id} size={26} /><span>{h.name}</span><span className="faint">{h.role}</span></div>) : <div className="faint">Not shown yet.</div>}
        </section>
        <section className="card glass"><h3>Coming up</h3>
          {data?.events.length ? data.events.map((e) => <div key={e.id}><strong>{e.title}</strong><div className="faint">{eventWhen(e.start)}{e.place ? ' · ' + e.place : ''}</div></div>) : <div className="faint">No events planned.</div>}
        </section>
        <section className="card glass"><h3>Latest announcements</h3>
          {data?.news.length ? data.news.map((n) => <div key={n.id}><div style={{ whiteSpace: 'pre-wrap' }}>{n.text}</div><div className="faint">{timeAgo(n.at)}</div></div>) : <div className="faint">Nothing yet.</div>}
        </section>
      </div>
      {applying && <JoinModal c={c} invite={invite} onClose={() => setApplying(false)} onJoined={() => s.go('c:about', c.id)} />}
    </div>
  )
}
type Preview = { heads: { id: string; name: string; role: string }[]; events: { id: string; title: string; start: number; place: string }[]; news: { id: string; text: string; at: number }[] }
type RemotePreview = {
  community: Record<string, unknown>
  heads: { user_id: string; alias: string; role: string }[]
  events: { id: string; title: string; starts_at: string; place: string }[]
  announcements: { id: string; text: string; created_at: string }[]
}

export function Discover() {
  const previewId = useStore((s) => s.previewId)
  const invite = useStore((s) => s.pendingInvite)
  if (previewId) return <ClubPreview key={previewId} cid={previewId} invite={invite} />
  return <DiscoverList />
}

function DiscoverList() {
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
  const active = (tag ? 1 : 0) + (kind !== 'all' ? 1 : 0) + (join !== 'any' ? 1 : 0)
  const topics = useMemo(() => allInterests(s.communities), [s.communities])
  const [code, setCode] = useState('')
  // with a server, search runs there (biggest communities first)
  useEffect(() => {
    const t = window.setTimeout(() => void loadDiscover(q), q ? 300 : 0)
    return () => window.clearTimeout(t)
  }, [q])
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const score = (tags: string[]) => tags.filter((x) => me?.interests.includes(x)).length
    const mine = new Set(s.memberships.filter((m) => m.userId === meId).map((m) => m.communityId))
    return s.communities
      .filter((c) => (c.listed !== false || mine.has(c.id)) && (join === 'any' || c.joinPolicy === join) && (kind === 'all' || (kind === 'verified' ? c.verification.status === 'verified' : c.kind === kind)) && (!tag || c.tags.includes(tag)) && (!t || c.name.toLowerCase().includes(t) || c.tagline.toLowerCase().includes(t)))
      .sort((a, b) => score(b.tags) - score(a.tags) || (b.memberCount ?? 0) - (a.memberCount ?? 0) || a.name.localeCompare(b.name))
  }, [s.communities, s.memberships, meId, q, tag, kind, join, me])

  const openCode = async () => {
    const r = await s.openInvite(code)
    if (!r.ok || !r.id) return toast(r.message, 'bad')
    setCode('')
    if (r.message) { toast(r.message, 'info'); return s.go('c:about', r.id) }
    s.preview(r.id, code.trim().toUpperCase())
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Discover</h1></div>
      </div>
      <RecruitStrip />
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
            <form className="row" onSubmit={(e) => { e.preventDefault(); void openCode() }}>
              <input className="input sm" id="invite-code" autoFocus style={{ width: 150, textTransform: 'uppercase' }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code" aria-label="Invite code" maxLength={8} />
              <button className="btn sm" type="submit" disabled={!code.trim()}><KeyRound size={14} /> Open</button>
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
          const req = s.joinRequests.find((r) => r.communityId === c.id && r.userId === meId)
          const count = c.memberCount ?? s.memberships.filter((m) => m.communityId === c.id).length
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
              <div className="row">
                {joined ? <button className="btn sm" onClick={() => s.go('c:about', c.id)}>Open</button>
                  : req && req.status !== 'declined' ? <button className="btn sm" onClick={() => s.preview(c.id)}>Request sent</button>
                  : <button className="btn sm primary" data-join={c.id} onClick={() => s.preview(c.id)}>{c.joinPolicy === 'open' ? 'Look and join' : 'Look and apply'}</button>}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

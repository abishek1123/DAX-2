import { Save, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { allInterests } from '../core/seed'
import { useMe, useStore } from '../core/store'
import type { Privacy } from '../core/types'
import { getStudentId, saveStudentId } from '../features/od/local'
import { StudentIdCard } from '../features/od/StudentIdCard'
import { NotificationSettings } from '../features/notify/NotificationSettings'
import { Avatar, CBadge, toast } from '../shared/ui'

const PRIVACY: { key: Privacy; label: string; hint: string }[] = [
  { key: 'heads', label: 'Heads only', hint: 'Only heads of communities you are in see your real name.' },
  { key: 'friends', label: 'Friends and heads', hint: 'Your friends and community heads see it. Everyone else sees your nickname.' },
  { key: 'everyone', label: 'Everyone', hint: 'Anyone in your communities sees your real name next to your nickname.' },
]

export function Profile() {
  const me = useMe()
  const memberships = useStore((s) => s.memberships)
  const communities = useStore((s) => s.communities)
  const { updateProfile, setAlias } = useStore.getState()
  const topics = useMemo(() => allInterests(communities), [communities])
  const [f, setF] = useState(() => ({ name: me?.name ?? '', nickname: me?.nickname ?? '', bio: me?.bio ?? '', interests: me?.interests ?? [], privacy: me?.privacy ?? 'friends' as Privacy, hue: me?.hue ?? 0 }))
  const [err, setErr] = useState('')
  if (!me) return null
  const mine = memberships.filter((m) => m.userId === me.id)

  const save = () => {
    const r = updateProfile({ ...f, name: f.name.trim(), nickname: f.nickname.trim(), bio: f.bio.trim() })
    if (!r.ok) setErr(r.error)
    else { setErr(''); toast('Profile saved') }
  }

  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <div className="page-head">
        <div className="row"><Avatar user={{ ...me, hue: f.hue }} size={64} /><div><h1>{me.nickname}</h1><p>{me.email}</p></div></div>
        <button className="btn primary" onClick={save} id="profile-save"><Save size={16} /> Save</button>
      </div>
      <section className="card glass">
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <label className="field"><span>Real name</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field"><span>Nickname</span><input className="input" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} /></label>
        </div>
        <label className="field"><span>Avatar colour</span><input type="range" min={0} max={359} value={f.hue} onChange={(e) => setF({ ...f, hue: Number(e.target.value) })} style={{ accentColor: 'var(--accent)' }} /></label>
        <label className="field"><span>About you</span><textarea className="textarea" value={f.bio} maxLength={280} onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>
        <div className="field"><span>What you like</span>
          <div className="chips">{topics.map((i) => <button key={i} className={'chip' + (f.interests.includes(i) ? ' on' : '')} onClick={() => setF({ ...f, interests: f.interests.includes(i) ? f.interests.filter((x) => x !== i) : [...f.interests, i] })}>{i}</button>)}</div>
        </div>
        {err && <div className="err">{err}</div>}
      </section>
      <StudentIdCard value={getStudentId(me.id)} onSave={(v) => saveStudentId(me.id, v)} />
      <NotificationSettings />
      <section className="card glass">
        <h3 className="row"><ShieldCheck size={18} /> Who can see your real name</h3>
        <div className="pick-grid">
          {PRIVACY.map((p) => (
            <button key={p.key} className={'pick' + (f.privacy === p.key ? ' on' : '')} onClick={() => setF({ ...f, privacy: p.key })} aria-pressed={f.privacy === p.key}>
              <div><div className="li-title">{p.label}</div><div className="faint" style={{ whiteSpace: 'normal' }}>{p.hint}</div></div>
            </button>
          ))}
        </div>
        <div className="faint">Remember to press Save.</div>
      </section>
      <section className="card glass">
        <h3>Your member name in each community</h3>
        <p className="muted">People in a community see this name, not your nickname. Use something different in each one if you like.</p>
        <div className="list">
          {mine.map((m) => {
            const c = communities.find((x) => x.id === m.communityId)
            if (!c) return null
            return <AliasRow key={c.id} name={c.name} color={c.color} alias={m.alias} onSave={(v) => { setAlias(c.id, v); toast('Member name updated') }} />
          })}
          {mine.length === 0 && <div className="faint">You are not in any community yet.</div>}
        </div>
      </section>
    </div>
  )
}

function AliasRow({ name, color, alias, onSave }: { name: string; color: string; alias: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(alias)
  return (
    <form className="li" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v) }}>
      <CBadge c={{ name, color }} size={30} />
      <div className="grow li-title">{name}</div>
      <input className="input sm" style={{ width: 180 }} value={v} onChange={(e) => setV(e.target.value)} maxLength={24} aria-label={`Member name in ${name}`} />
      <button className="btn sm" type="submit" disabled={!v.trim() || v.trim() === alias}>Save</button>
    </form>
  )
}

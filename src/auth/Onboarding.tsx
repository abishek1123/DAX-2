import { ArrowRight, Check, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { allInterests, LANGUAGES } from '../core/seed'
import { REMOTE } from '../core/backend'
import { useMe, useStore } from '../core/store'
import { nickOk } from '../core/util'
import { AuthFrame } from './Login'

export function Onboarding() {
  const me = useMe()
  const communities = useStore((s) => s.communities)
  const finish = useStore((s) => s.finishOnboarding)
  const topics = useMemo(() => allInterests(communities), [communities])
  const [likes, setLikes] = useState<string[]>([])
  const [langs, setLangs] = useState<string[]>(['English'])
  const [langInput, setLangInput] = useState('')
  const [bio, setBio] = useState('')
  const [err, setErr] = useState('')
  const [nick, setNick] = useState(me?.nickname ?? '')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (REMOTE && !nickOk(nick.trim())) return setErr('Nickname: 3 to 20 letters, numbers, dots or underscores.')
    setBusy(true)
    const r = await finish({ interests: likes, languages: langs, bio: bio.trim(), nickname: REMOTE && nick.trim() !== me?.nickname ? nick.trim() : undefined })
    setBusy(false)
    if (!r.ok) setErr(r.error)
  }

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const addLang = () => {
    const v = langInput.trim()
    if (v && !langs.some((l) => l.toLowerCase() === v.toLowerCase())) setLangs([...langs, v.slice(0, 24)])
    setLangInput('')
  }
  const done = () => {
    if (likes.length === 0) return setErr('Pick at least one thing you like, so we can suggest communities.')
    if (langs.length === 0) return setErr('Add at least one language you speak.')
    void submit()
  }

  return (
    <AuthFrame wide>
      <div className="auth-card glass">
        <div className="spread">
          <span className="faint">Step 2 of 2</span>
          <button type="button" className="btn ghost sm" onClick={() => void submit()} disabled={busy}>Skip for now</button>
        </div>
        <div className="steps"><i className="on" /><i className="on" /></div>
        <div>
          <h1 style={{ fontSize: 30 }}>What do you like, {me?.nickname}?</h1>
          <p className="muted" style={{ marginTop: 6 }}>Pick as many as you want. We use this to suggest clubs and communities once you are in.</p>
        </div>
        {REMOTE && (
          <label className="field"><span>Your nickname</span>
            <input id="ob-nick" className="input" value={nick} onChange={(e) => { setNick(e.target.value); setErr('') }} placeholder="e.g. byte_aarav" maxLength={20} />
            <small className="faint">This is what people see. You can change it later in Profile.</small>
          </label>
        )}
        <div className="chips" role="group" aria-label="Things you like">
          {topics.map((i) => (
            <button key={i} type="button" className={'chip' + (likes.includes(i) ? ' on' : '')} aria-pressed={likes.includes(i)} onClick={() => { toggle(likes, setLikes, i); setErr('') }}>
              {likes.includes(i) && <Check size={14} />} {i}
            </button>
          ))}
        </div>
        <div className="field">
          <span>What languages do you speak?</span>
          <div className="chips">
            {[...new Set([...LANGUAGES, ...langs])].map((l) => (
              <button key={l} type="button" className={'chip' + (langs.includes(l) ? ' on' : '')} aria-pressed={langs.includes(l)} onClick={() => toggle(langs, setLangs, l)}>{l}</button>
            ))}
          </div>
          <div className="row" style={{ marginTop: 4 }}>
            <input id="ob-lang" className="input sm" style={{ maxWidth: 240 }} value={langInput} onChange={(e) => setLangInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLang() } }} placeholder="Another language" />
            <button type="button" className="btn sm" onClick={addLang}><Plus size={14} /> Add</button>
          </div>
        </div>
        <label className="field">
          <span>What are your interests? <span className="faint">(optional)</span></span>
          <textarea id="ob-bio" className="textarea" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} placeholder="Tell people what you are into, e.g. building drones, street photography, indie music" />
        </label>
        {err && <div className="err" role="alert">{err}</div>}
        <div className="spread">
          <span />
          <button type="button" id="ob-next" className="btn primary" onClick={done} disabled={busy}>Finish and enter dax <ArrowRight size={16} /></button>
        </div>
      </div>
    </AuthFrame>
  )
}

import { ArrowLeft, ArrowRight, Check, Plus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { INTERESTS, LANGUAGES } from '../core/seed'
import { useMe, useStore } from '../core/store'
import type { CommunityKind } from '../core/types'
import { CBadge } from '../shared/ui'

const GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say']
const YEARS = ['1st year', '2nd year', '3rd year', '4th year', '5th year', 'Postgrad', 'Faculty', 'Alumni']

export function Onboarding() {
  const me = useMe()
  const communities = useStore((s) => s.communities)
  const memberships = useStore((s) => s.memberships)
  const finish = useStore((s) => s.finishOnboarding)
  const [step, setStep] = useState(0)
  const [likes, setLikes] = useState<string[]>([])
  const [langs, setLangs] = useState<string[]>(['English'])
  const [langInput, setLangInput] = useState('')
  const [bio, setBio] = useState('')
  const [age, setAge] = useState('')
  const [gender, setGender] = useState('')
  const [college, setCollege] = useState('VIT Vellore')
  const [year, setYear] = useState('')
  const [join, setJoin] = useState<string[]>([])
  const [createName, setCreateName] = useState('')
  const [createKind, setCreateKind] = useState<CommunityKind>('club')
  const [err, setErr] = useState('')

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const suggested = useMemo(() => {
    const score = (tags: string[]) => tags.filter((t) => likes.includes(t)).length
    return [...communities]
      .filter((c) => !memberships.some((m) => m.communityId === c.id && m.userId === me?.id))
      .sort((a, b) => score(b.tags) - score(a.tags) || a.name.localeCompare(b.name))
  }, [communities, likes, memberships, me?.id])

  const ageNum = age.trim() === '' ? null : Number(age)
  const next = () => {
    setErr('')
    if (step === 0 && likes.length === 0) return setErr('Pick at least one thing you like, so we can suggest communities.')
    if (step === 0 && langs.length === 0) return setErr('Add at least one language you speak.')
    if (step === 1 && ageNum !== null && (!Number.isInteger(ageNum) || ageNum < 13 || ageNum > 100)) return setErr('Age should be a whole number between 13 and 100.')
    if (step < 2) return setStep(step + 1)
    finish(
      { interests: likes, languages: langs, bio: bio.trim(), age: ageNum, gender, college: college.trim(), year },
      join,
      createName.trim() ? { name: createName, kind: createKind } : null,
    )
  }

  const addLang = () => {
    const v = langInput.trim()
    if (v && !langs.some((l) => l.toLowerCase() === v.toLowerCase())) setLangs([...langs, v.slice(0, 24)])
    setLangInput('')
  }

  return (
    <div className="auth" style={{ gridTemplateColumns: '1fr' }}>
      <div className="auth-side">
        <div className="auth-card wide glass">
          <div className="spread">
            <div className="logo"><b>d</b>dax</div>
            <span className="faint">Step {step + 2} of 4</span>
          </div>
          <div className="steps"><i className="on" /><i className={step >= 0 ? 'on' : ''} /><i className={step >= 1 ? 'on' : ''} /><i className={step >= 2 ? 'on' : ''} /></div>

          {step === 0 && (
            <>
              <div>
                <h1 style={{ fontSize: 30 }}>What do you like, {me?.nickname}?</h1>
                <p className="muted" style={{ marginTop: 6 }}>Pick as many as you want. We use this to suggest communities.</p>
              </div>
              <div className="chips" role="group" aria-label="Things you like">
                {INTERESTS.map((i) => (
                  <button key={i} type="button" className={'chip' + (likes.includes(i) ? ' on' : '')} aria-pressed={likes.includes(i)} onClick={() => toggle(likes, setLikes, i)}>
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
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <h1 style={{ fontSize: 30 }}>A bit about you</h1>
                <p className="muted" style={{ marginTop: 6 }}>All optional. Only community heads see this, never other members.</p>
              </div>
              <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                <label className="field"><span>Age</span>
                  <input id="ob-age" className="input" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))} placeholder="e.g. 19" />
                </label>
                <label className="field"><span>Sex</span>
                  <select id="ob-sex" className="select input" value={gender} onChange={(e) => setGender(e.target.value)}>
                    <option value="">Choose…</option>
                    {GENDERS.map((g) => <option key={g}>{g}</option>)}
                  </select>
                </label>
                <label className="field"><span>College</span>
                  <input id="ob-college" className="input" value={college} onChange={(e) => setCollege(e.target.value)} placeholder="Your college" />
                </label>
                <label className="field"><span>Year of study</span>
                  <select id="ob-year" className="select input" value={year} onChange={(e) => setYear(e.target.value)}>
                    <option value="">Choose…</option>
                    {YEARS.map((g) => <option key={g}>{g}</option>)}
                  </select>
                </label>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h1 style={{ fontSize: 30 }}>Which communities do you want to join?</h1>
                <p className="muted" style={{ marginTop: 6 }}>Best matches for what you like are first. Clubs ask their head to approve you; hangouts let you straight in.</p>
              </div>
              <div className="pick-grid">
                {suggested.map((c) => {
                  const on = join.includes(c.id)
                  const match = c.tags.filter((t) => likes.includes(t)).length
                  return (
                    <button key={c.id} type="button" className={'pick' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(join, setJoin, c.id)}>
                      <CBadge c={c} size={40} />
                      <div style={{ minWidth: 0 }}>
                        <div className="li-title">{c.name}</div>
                        <div className="li-sub">{c.tagline}</div>
                        <div className="row" style={{ gap: 6, marginTop: 6 }}>
                          <span className="tag">{c.kind === 'club' ? 'Club' : 'Hangout'}</span>
                          <span className="tag">{c.joinPolicy === 'open' ? 'Open' : 'Approval'}</span>
                          {match > 0 && <span className="tag accent">Matches you</span>}
                        </div>
                      </div>
                      <span className="check">{on && <Check size={14} />}</span>
                    </button>
                  )
                })}
              </div>
              <div className="glass-soft" style={{ padding: 14, display: 'grid', gap: 10 }}>
                <div className="row"><Users size={18} /><strong>Or start your own</strong><span className="faint">(optional)</span></div>
                <div className="row wrap">
                  <input id="ob-create" className="input sm grow" style={{ minWidth: 200 }} value={createName} onChange={(e) => setCreateName(e.target.value)} placeholder="Community name, e.g. Drone Racing Club" maxLength={40} />
                  <div className="chips">
                    <button type="button" className={'chip' + (createKind === 'club' ? ' on' : '')} onClick={() => setCreateKind('club')}>Club</button>
                    <button type="button" className={'chip' + (createKind === 'hangout' ? ' on' : '')} onClick={() => setCreateKind('hangout')}>Hangout</button>
                  </div>
                </div>
                <div className="faint">You become its head and can invite people with a code.</div>
              </div>
            </>
          )}

          {err && <div className="err" role="alert">{err}</div>}
          <div className="spread">
            {step > 0 ? <button type="button" className="btn ghost" onClick={() => { setErr(''); setStep(step - 1) }}><ArrowLeft size={16} /> Back</button> : <span />}
            <button type="button" id="ob-next" className="btn primary" onClick={next}>
              {step < 2 ? <>Next <ArrowRight size={16} /></> : <>Enter dax <ArrowRight size={16} /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

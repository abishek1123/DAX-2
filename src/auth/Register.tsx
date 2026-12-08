import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useStore } from '../core/store'
import { emailOk, nickOk } from '../core/util'
import { PassInput } from '../shared/ui'
import { PrivacyNotice } from '../shared/Privacy'
import { AuthFrame } from './Login'

export function Register() {
  const register = useStore((s) => s.register)
  const [f, setF] = useState({ name: '', nickname: '', email: '', pass: '', pass2: '' })
  const [consent, setConsent] = useState(false)
  const [notice, setNotice] = useState(false)
  const [touched, setTouched] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (v: string) => { setF({ ...f, [k]: v }); setErr('') }

  const problems = {
    name: f.name.trim().length < 2 ? 'Please enter your name.' : '',
    nickname: !nickOk(f.nickname.trim()) ? '3 to 20 letters, numbers, dots or underscores.' : '',
    email: !emailOk(f.email) ? 'Enter a valid email.' : '',
    pass: f.pass.length < 8 ? 'At least 8 characters.' : '',
    pass2: f.pass2 !== f.pass ? 'Passwords do not match.' : '',
    consent: !consent ? 'Please agree to continue.' : '',
  }
  const bad = Object.values(problems).some(Boolean)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (bad) return
    setBusy(true)
    const r = await register({ ...f, consent })
    setBusy(false)
    if (!r.ok) setErr(r.error)
  }
  const hint = (k: keyof typeof problems) => touched && problems[k] ? <small className="err" style={{ fontSize: 13 }}>{problems[k]}</small> : null

  return (
    <AuthFrame>
        <form className="auth-card glass" onSubmit={submit} noValidate>
          <div className="steps" aria-label="Step 1 of 2"><i className="on" /><i /></div>
          <div>
            <h1 style={{ fontSize: 32 }}>Hey there,</h1>
            <p className="muted" style={{ marginTop: 6 }}>Let's set you up. Takes about a minute.</p>
          </div>
          <label className="field"><span>Name</span>
            <input id="reg-name" className="input" value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Your full name" autoComplete="name" autoFocus />
            {hint('name')}
          </label>
          <label className="field"><span>What should we call you?</span>
            <input id="reg-nick" className="input" value={f.nickname} onChange={(e) => set('nickname')(e.target.value)} placeholder="A nickname, e.g. byte_aarav" autoComplete="username" />
            {hint('nickname') ?? <small className="faint">This is what people see. Your real name stays private unless you choose otherwise.</small>}
          </label>
          <label className="field"><span>Email</span>
            <input id="reg-mail" className="input" type="email" value={f.email} onChange={(e) => set('email')(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            {hint('email')}
          </label>
          <div className="field"><span>Password</span>
            <PassInput id="reg-pass" value={f.pass} onChange={set('pass')} placeholder="At least 8 characters" autoComplete="new-password" />
            {hint('pass')}
          </div>
          <div className="field"><span>Confirm password</span>
            <PassInput id="reg-pass2" value={f.pass2} onChange={set('pass2')} placeholder="Type it again" autoComplete="new-password" />
            {hint('pass2')}
          </div>
          <label className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
            <input id="reg-consent" type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErr('') }} style={{ width: 18, height: 18, marginTop: 2, accentColor: 'var(--accent)' }} />
            <span style={{ fontSize: 14 }}>I have read the <button type="button" className="linklike" onClick={() => setNotice(true)}>privacy notice</button> and agree to it. If I am under 18, my parent or guardian agrees too.</span>
          </label>
          {hint('consent')}
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn primary block" disabled={busy} type="submit">Submit <ArrowRight size={18} /></button>
          <button type="button" className="btn ghost" onClick={() => useStore.setState({ screen: 'login' })}><ArrowLeft size={16} /> I already have an account</button>
        </form>
        {notice && <PrivacyNotice onClose={() => setNotice(false)} />}
    </AuthFrame>
  )
}

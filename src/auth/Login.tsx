import { ArrowRight, LogIn, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { DEMO_LOGIN } from '../core/seed'
import { useStore } from '../core/store'
import { PassInput } from '../shared/ui'
import { Hero } from './Hero'

export function Login() {
  const login = useStore((s) => s.login)
  const [id, setId] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e?: FormEvent, creds?: { id: string; pass: string }) => {
    e?.preventDefault()
    setBusy(true)
    const r = await login(creds?.id ?? id, creds?.pass ?? pass)
    setBusy(false)
    if (!r.ok) setErr(r.error)
  }

  return (
    <div className="auth">
      <Hero />
      <div className="auth-side">
        <form className="auth-card glass" onSubmit={submit} noValidate>
          <div>
            <h1 style={{ fontSize: 32 }}>Welcome back</h1>
            <p className="muted" style={{ marginTop: 6 }}>Sign in to see your clubs and communities.</p>
          </div>
          <label className="field">
            <span>Username or mail</span>
            <input id="login-id" className="input" value={id} onChange={(e) => { setId(e.target.value); setErr('') }} placeholder="aarav or aarav@vitstudent.ac.in" autoComplete="username" autoFocus />
          </label>
          <div className="field">
            <span>Password</span>
            <PassInput id="login-pass" value={pass} onChange={(v) => { setPass(v); setErr('') }} placeholder="Your password" autoComplete="current-password" />
          </div>
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn primary block" disabled={busy} type="submit"><LogIn size={18} /> {busy ? 'Signing in…' : 'Sign in'}</button>
          <div className="or">New here?</div>
          <button type="button" className="btn block" onClick={() => useStore.setState({ screen: 'register' })}>
            Register as a new user <ArrowRight size={18} />
          </button>
          <div className="demo-note glass-soft">
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <Sparkles size={16} style={{ marginTop: 2, flex: 'none' }} />
              <div>
                Want to look around first? The demo account is the head of VIT Robotics Club, so every permission is on.
                <div style={{ marginTop: 8 }}>
                  <button type="button" id="demo-login" className="btn sm primary" onClick={() => { setId(DEMO_LOGIN.id); setPass(DEMO_LOGIN.pass); submit(undefined, DEMO_LOGIN) }}>
                    Use demo account
                  </button>
                  <span className="faint" style={{ marginLeft: 10 }}>aarav / demo1234</span>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

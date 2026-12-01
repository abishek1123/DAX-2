import { ArrowRight, LogIn, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { DEMO_LOGIN } from '../core/seed'
import { useStore } from '../core/store'
import { PassInput } from '../shared/ui'
import { Backdrop } from './Backdrop'

export function AuthFrame({ children, wide, tagline }: { children: React.ReactNode; wide?: boolean; tagline?: string }) {
  return (
    <>
      <Backdrop />
      <div className="auth">
        <div className={'auth-stack' + (wide ? ' wide' : '')}>
          <div className="auth-brand">
            <div className="logo"><b>d</b>dax</div>
            {tagline && <p>{tagline}</p>}
          </div>
          {children}
        </div>
      </div>
    </>
  )
}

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
    <AuthFrame tagline="Your club, run like a team.">
      <form className="auth-card glass" onSubmit={submit} noValidate>
        <div>
          <h1 style={{ fontSize: 30 }}>Welcome back</h1>
          <p className="muted" style={{ marginTop: 6 }}>Sign in to your clubs and communities.</p>
        </div>
        <label className="field">
          <span>Username or email</span>
          <input id="login-id" className="input" value={id} onChange={(e) => { setId(e.target.value); setErr('') }} placeholder="Your username or email" autoComplete="username" autoFocus />
        </label>
        <div className="field">
          <span>Password</span>
          <PassInput id="login-pass" value={pass} onChange={(v) => { setPass(v); setErr('') }} placeholder="Your password" autoComplete="current-password" />
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn primary block" disabled={busy} type="submit"><LogIn size={18} /> {busy ? 'Signing in…' : 'Sign in'}</button>
        <div className="or">New here?</div>
        <button type="button" className="btn block" onClick={() => useStore.setState({ screen: 'register' })}>
          Create an account <ArrowRight size={18} />
        </button>
        <div className="demo-note glass-soft">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <Sparkles size={16} style={{ marginTop: 2, flex: 'none' }} />
            <div>
              Just looking? Try a demo account.
              <div className="row wrap" style={{ marginTop: 8, gap: 8 }}>
                <button type="button" id="demo-login" className="btn sm primary" onClick={() => submit(undefined, DEMO_LOGIN)}>Club head</button>
                <button type="button" id="demo-admin" className="btn sm" onClick={() => submit(undefined, { id: 'dax_team', pass: 'admin1234' })}>dax team (reviews clubs)</button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </AuthFrame>
  )
}

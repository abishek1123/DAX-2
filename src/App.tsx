import { Sparkles } from './shared/Sparkles'
import { Buddy } from './shared/Buddy'
import { Moon, Sun } from 'lucide-react'
import { useEffect } from 'react'
import { Shell } from './app/Shells'
import { Login, ResetPassword } from './auth/Login'
import { Onboarding } from './auth/Onboarding'
import { Register } from './auth/Register'
import { REMOTE, friendly, supabase } from './core/backend'
import { usePrefs } from './core/prefs'
import { startRouter } from './core/router'
import { useMe, useStore } from './core/store'
import { useDesktopAlerts } from './features/notify/useDesktopAlerts'
import { useDesktopShell } from './features/desktop/useDesktopShell'
import { bootstrap, refreshInbox, refreshUnread } from './core/sync'
import { toast, Toasts } from './shared/ui'
import { Backdrop } from './auth/Backdrop'

/** Light/night switch for the sign-in screens. Inside the app it lives in the top bar. */
function AuthModeSwitch() {
  const { mode, setMode } = usePrefs()
  return (
    <div className="switcher glass" role="group" aria-label="Light or night">
      <div className="seg">
        <button className={mode === 'light' ? 'on' : ''} onClick={() => setMode('light')} aria-pressed={mode === 'light'} aria-label="Light mode"><Sun size={14} /><span className="hide-sm">Light</span></button>
        <button className={mode === 'dark' ? 'on' : ''} onClick={() => setMode('dark')} aria-pressed={mode === 'dark'} aria-label="Night mode"><Moon size={14} /><span className="hide-sm">Night</span></button>
      </div>
    </div>
  )
}

function Loading() {
  return (
    <>
      <Backdrop />
      <div className="auth"><div className="auth-brand"><div className="logo"><b>d</b>dax</div><p className="faint">Loading your clubs…</p></div></div>
    </>
  )
}

/** With a server: restore the saved session, follow sign-in/out (Google comes back here), refresh counts on focus. */
function useSession() {
  useEffect(() => {
    if (!REMOTE) return
    const boot = () => bootstrap().catch((e) => { toast(friendly(e), 'bad'); useStore.setState({ screen: 'login' }) })
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void boot()
      else useStore.setState({ screen: 'login' })
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') useStore.setState({ screen: 'reset' })
      else if (event === 'SIGNED_IN' && session && !useStore.getState().meId) void boot()
      else if (event === 'SIGNED_OUT' && useStore.getState().meId) useStore.getState().logout()
    })
    // counts can drift while the tab sleeps: refresh when it comes back
    const onFocus = () => { if (useStore.getState().meId) { void refreshUnread(); void refreshInbox() } }
    window.addEventListener('focus', onFocus)
    return () => { sub.subscription.unsubscribe(); window.removeEventListener('focus', onFocus) }
  }, [])
}

export default function App() {
  const mode = usePrefs((s) => s.mode)
  const calm = usePrefs((s) => s.calm)
  const screen = useStore((s) => s.screen)
  const me = useMe()
  useDesktopAlerts()
  useDesktopShell()
  useSession()

  useEffect(() => {
    const r = document.documentElement
    r.dataset.mode = mode
    r.dataset.theme = mode
    r.dataset.calm = calm ? 'on' : 'off'
  }, [mode, calm])

  // never show the app or onboarding without a signed-in user
  const s = (screen === 'app' || screen === 'onboarding') && !me ? (REMOTE && screen === 'app' ? 'loading' : 'login') : screen
  useEffect(() => { if (s === 'app') startRouter() }, [s])

  return (
    <>
      {s === 'app' && <div className="wall" aria-hidden><i /><i /><i /></div>}
      {s === 'loading' && <Loading />}
      {s === 'login' && <Login />}
      {s === 'reset' && <ResetPassword />}
      {s === 'register' && <Register />}
      {s === 'onboarding' && <Onboarding />}
      {s === 'app' && <Shell />}
      {s === 'app' && <Buddy />}
      {s !== 'app' && <AuthModeSwitch />}
      <Toasts />
      <Sparkles />
    </>
  )
}

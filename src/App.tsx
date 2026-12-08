import { Sparkles } from './shared/Sparkles'
import { Buddy } from './shared/Buddy'
import { Moon, Sun } from 'lucide-react'
import { useEffect } from 'react'
import { Shell } from './app/Shells'
import { Login } from './auth/Login'
import { Onboarding } from './auth/Onboarding'
import { Register } from './auth/Register'
import { usePrefs } from './core/prefs'
import { useMe, useStore } from './core/store'
import { useDesktopAlerts } from './features/notify/useDesktopAlerts'
import { Toasts } from './shared/ui'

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

export default function App() {
  const mode = usePrefs((s) => s.mode)
  const screen = useStore((s) => s.screen)
  const me = useMe()
  useDesktopAlerts()

  useEffect(() => {
    const r = document.documentElement
    r.dataset.mode = mode
    r.dataset.theme = mode
  }, [mode])

  // never show the app or onboarding without a signed-in user
  const s = (screen === 'app' || screen === 'onboarding') && !me ? 'login' : screen

  return (
    <>
      {s === 'app' && <div className="wall" aria-hidden><i /><i /><i /></div>}
      {s === 'login' && <Login />}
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

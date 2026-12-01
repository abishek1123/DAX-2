import { Moon, Sun } from 'lucide-react'
import { useEffect } from 'react'
import { ShellA, ShellB } from './app/Shells'
import { Login } from './auth/Login'
import { Onboarding } from './auth/Onboarding'
import { Register } from './auth/Register'
import { usePrefs } from './core/prefs'
import { useMe, useStore } from './core/store'
import { Toasts } from './shared/ui'

/** Floating control to compare the two designs, each in light and night. */
function Switcher() {
  const { design, mode, setDesign, setMode } = usePrefs()
  return (
    <div className="switcher glass" role="group" aria-label="Design and mode">
      <span className="lbl">Design</span>
      <div className="seg">
        <button className={design === 'a' ? 'on' : ''} onClick={() => setDesign('a')} aria-pressed={design === 'a'} id="design-a">A</button>
        <button className={design === 'b' ? 'on' : ''} onClick={() => setDesign('b')} aria-pressed={design === 'b'} id="design-b">B</button>
      </div>
      <div className="seg">
        <button className={mode === 'light' ? 'on' : ''} onClick={() => setMode('light')} aria-pressed={mode === 'light'} aria-label="Light mode"><Sun size={14} /><span className="hide-sm">Light</span></button>
        <button className={mode === 'dark' ? 'on' : ''} onClick={() => setMode('dark')} aria-pressed={mode === 'dark'} aria-label="Night mode"><Moon size={14} /><span className="hide-sm">Night</span></button>
      </div>
    </div>
  )
}

export default function App() {
  const design = usePrefs((s) => s.design)
  const mode = usePrefs((s) => s.mode)
  const screen = useStore((s) => s.screen)
  const me = useMe()

  useEffect(() => {
    const r = document.documentElement
    r.dataset.design = design
    r.dataset.mode = mode
    r.dataset.theme = mode
  }, [design, mode])

  // never show the app or onboarding without a signed-in user
  const s = (screen === 'app' || screen === 'onboarding') && !me ? 'login' : screen

  return (
    <>
      <div className="wall" aria-hidden><i /><i /><i /></div>
      {s === 'login' && <Login />}
      {s === 'register' && <Register />}
      {s === 'onboarding' && <Onboarding />}
      {s === 'app' && (design === 'a' ? <ShellA /> : <ShellB />)}
      <Switcher />
      <Toasts />
    </>
  )
}

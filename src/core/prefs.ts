import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type Mode = 'light' | 'dark'

interface Prefs {
  mode: Mode
  sound: boolean // tick sound on the task wheel
  sideCollapsed: boolean
  buddy: string
  buddyHidden: boolean
  buddyPos: { x: number; y: number } | null
  greeted: string[] // accounts the buddy has already said hello to
  calm: boolean // no cursor glow; buddy stays tucked away on work screens
  taskView: 'board' | 'wheel' | 'list' // club Tasks: last view used (Board by default)
  setPref: (p: Partial<Pick<Prefs, 'calm' | 'taskView' | 'greeted'>>) => void
  setBuddy: (p: Partial<{ buddy: string; buddyHidden: boolean; buddyPos: { x: number; y: number } | null }>) => void
  toggleSide: () => void
  setMode: (m: Mode) => void
  toggleMode: () => void
  setSound: (v: boolean) => void
}

const systemDark = () => {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches } catch { return false }
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      mode: systemDark() ? 'dark' : 'light',
      sound: true,
      sideCollapsed: false,
      buddy: 'pip',
      buddyHidden: true, // starts peeking, so it never covers a button on first visit
      buddyPos: null,
      greeted: [],
      calm: false,
      taskView: 'board',
      setPref: (p) => set(p),
      setBuddy: (p) => set(p),
      toggleSide: () => set((s) => ({ sideCollapsed: !s.sideCollapsed })),
      setMode: (mode) => set({ mode }),
      toggleMode: () => set((s) => ({ mode: s.mode === 'dark' ? 'light' : 'dark' })),
      setSound: (sound) => set({ sound }),
    }),
    {
      name: 'dax1-prefs',
      version: 2,
      migrate: (old) => ({ ...(old as object), buddyHidden: true, taskView: 'board' }) as Prefs,
      storage: createJSONStorage(() => ({
        getItem: (k) => { try { return localStorage.getItem(k) } catch { return null } },
        setItem: (k, v) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } },
        removeItem: (k) => { try { localStorage.removeItem(k) } catch { /* ignore */ } },
      })),
    },
  ),
)

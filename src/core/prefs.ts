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
      buddyHidden: false,
      buddyPos: null,
      setBuddy: (p) => set(p),
      toggleSide: () => set((s) => ({ sideCollapsed: !s.sideCollapsed })),
      setMode: (mode) => set({ mode }),
      toggleMode: () => set((s) => ({ mode: s.mode === 'dark' ? 'light' : 'dark' })),
      setSound: (sound) => set({ sound }),
    }),
    {
      name: 'dax1-prefs',
      storage: createJSONStorage(() => ({
        getItem: (k) => { try { return localStorage.getItem(k) } catch { return null } },
        setItem: (k, v) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } },
        removeItem: (k) => { try { localStorage.removeItem(k) } catch { /* ignore */ } },
      })),
    },
  ),
)

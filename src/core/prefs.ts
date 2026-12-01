import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type Design = 'a' | 'b'
export type Mode = 'light' | 'dark'

interface Prefs {
  design: Design
  mode: Mode
  railOpen: boolean // design A: slim rail expanded
  reduceMotion: boolean
  setDesign: (d: Design) => void
  setMode: (m: Mode) => void
  toggleMode: () => void
  toggleRail: () => void
  setReduceMotion: (v: boolean) => void
}

const systemDark = () => {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches } catch { return false }
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      design: 'a',
      mode: systemDark() ? 'dark' : 'light',
      railOpen: false,
      reduceMotion: false,
      setDesign: (design) => set({ design }),
      setMode: (mode) => set({ mode }),
      toggleMode: () => set((s) => ({ mode: s.mode === 'dark' ? 'light' : 'dark' })),
      toggleRail: () => set((s) => ({ railOpen: !s.railOpen })),
      setReduceMotion: (reduceMotion) => set({ reduceMotion }),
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

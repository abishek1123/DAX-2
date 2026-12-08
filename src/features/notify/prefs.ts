/**
 * Notification preferences. Mirrors public.notification_prefs; kept in the browser until the Supabase wiring lands,
 * then load/save go through supabase.from('notification_prefs').
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type EmailMode = 'instant' | 'digest' | 'off'
export type EmailGroup = 'approvals' | 'mentions' | 'deadlines'
export interface NotifyPrefs {
  email_mode: EmailMode
  email_groups: EmailGroup[]
  weekly_digest: boolean
  desktop: boolean
  muted_communities: string[]
}
export const DEFAULT_PREFS: NotifyPrefs = { email_mode: 'instant', email_groups: ['approvals', 'mentions', 'deadlines'], weekly_digest: true, desktop: true, muted_communities: [] }

export const GROUPS: { key: EmailGroup; label: string; hint: string }[] = [
  { key: 'approvals', label: 'Approvals', hint: 'Join requests, hand-ins to review, accepted or changes requested' },
  { key: 'mentions', label: 'Mentions and messages', hint: '@you in club chat, and direct messages' },
  { key: 'deadlines', label: 'Tasks and deadlines', hint: 'New tasks for you, and tasks due today or tomorrow' },
]

/** Same grouping as private.email_group() in the database. */
export function groupOf(kind: string): EmailGroup | null {
  if (['join_request', 'accepted', 'declined', 'submission', 'changes', 'role', 'od', 'approval_request', 'advisor_joined'].includes(kind)) return 'approvals'
  if (['mention', 'dm'].includes(kind)) return 'mentions'
  if (['assigned', 'deadline'].includes(kind)) return 'deadlines'
  return null
}

interface Store { byUser: Record<string, NotifyPrefs>; set: (userId: string, p: Partial<NotifyPrefs>) => void }
export const useNotifyPrefs = create<Store>()(persist((set) => ({
  byUser: {},
  set: (userId, p) => set((s) => ({ byUser: { ...s.byUser, [userId]: { ...DEFAULT_PREFS, ...s.byUser[userId], ...p } } })),
}), { name: 'dax.notifyPrefs' }))
export const prefsFor = (byUser: Record<string, NotifyPrefs>, userId: string | null | undefined) => (userId && byUser[userId]) || DEFAULT_PREFS

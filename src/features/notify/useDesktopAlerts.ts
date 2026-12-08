import { useEffect, useRef } from 'react'
import { useStore } from '../../core/store'
import type { View } from '../../core/types'
import { showDesktop } from './desktop'
import { prefsFor, useNotifyPrefs } from './prefs'

/** Pops a desktop alert for each new unread notification while dax is in the background. Mount once. */
export function useDesktopAlerts() {
  const meId = useStore((s) => s.meId)
  const notices = useStore((s) => s.notices)
  const prefs = useNotifyPrefs((s) => prefsFor(s.byUser, meId))
  const seen = useRef<Set<string> | null>(null)

  useEffect(() => {
    const mine = notices.filter((n) => n.userId === meId && !n.read)
    if (seen.current === null) { seen.current = new Set(mine.map((n) => n.id)); return } // don't replay old ones on load
    const fresh = mine.filter((n) => !seen.current!.has(n.id))
    for (const n of fresh) seen.current.add(n.id)
    if (!prefs.desktop || !fresh.length) return
    const muted = (cid?: string) => !!cid && prefs.muted_communities.includes(cid)
    const show = fresh.filter((n) => !muted(n.link?.communityId))
    if (show.length > 3) {
      showDesktop('dax', `${show.length} new notifications`, undefined, 'dax-batch')
      return
    }
    for (const n of show) {
      showDesktop('dax', n.text, () => {
        const { readNotice, go } = useStore.getState()
        readNotice(n.id)
        if (n.link?.view) go(n.link.view as View, n.link.communityId ?? null)
      }, n.id)
    }
  }, [notices, meId, prefs])

  useEffect(() => { seen.current = null }, [meId])
}

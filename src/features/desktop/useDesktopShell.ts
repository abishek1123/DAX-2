import { useEffect } from 'react'
import { useStore } from '../../core/store'
import { isDesktopApp, routeExternalLinks, setUnreadBadge } from './native'

/** Desktop app only: unread count on the tray and dock, and outside links in the system browser. Mount once. */
export function useDesktopShell() {
  const unread = useStore((s) => s.notices.reduce((n, x) => n + (x.userId === s.meId && !x.read ? 1 : 0), 0))
  useEffect(() => routeExternalLinks(), [])
  useEffect(() => { if (isDesktopApp()) void setUnreadBadge(unread) }, [unread])
}

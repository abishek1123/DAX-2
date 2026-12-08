/**
 * Desktop alerts. In the browser this uses the Notification API; the Tauri app (Phase 2, later) swaps in its
 * native notification plugin behind the same two functions.
 */
export type DesktopPermission = 'granted' | 'denied' | 'default' | 'unsupported'

export function desktopPermission(): DesktopPermission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

export async function askDesktopPermission(): Promise<DesktopPermission> {
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.requestPermission()
}

/** Shows a system notification when the app isn't in front. Returns whether it was shown. */
export function showDesktop(title: string, body: string, onClick?: () => void, tag?: string): boolean {
  if (desktopPermission() !== 'granted') return false
  if (document.visibilityState === 'visible' && document.hasFocus()) return false // the in-app bell is enough
  const n = new Notification(title, { body, tag, silent: false })
  n.onclick = () => { window.focus(); onClick?.(); n.close() }
  return true
}

/**
 * Desktop alerts. In the browser this uses the Notification API; in the desktop app it uses the native
 * notification plugin (Windows Action Center, macOS Notification Center, Linux notify) behind the same functions.
 */
import { askNativePermission, isDesktopApp, nativeNotify, nativePermission, nativePermissionNow } from '../desktop/native'

export type DesktopPermission = 'granted' | 'denied' | 'default' | 'unsupported'

export function desktopPermission(): DesktopPermission {
  if (isDesktopApp()) return nativePermissionNow()
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

/** Refreshes the cached native permission (the desktop app's check is async). */
export async function loadDesktopPermission(): Promise<DesktopPermission> {
  return isDesktopApp() ? nativePermission() : desktopPermission()
}

export async function askDesktopPermission(): Promise<DesktopPermission> {
  if (isDesktopApp()) return askNativePermission()
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.requestPermission()
}

/** Shows a system notification when the app isn't in front. Returns whether it was shown. */
export function showDesktop(title: string, body: string, onClick?: () => void, tag?: string): boolean {
  if (desktopPermission() !== 'granted') return false
  if (document.visibilityState === 'visible' && document.hasFocus()) return false // the in-app bell is enough
  if (isDesktopApp()) {
    // native notifications can't carry a click handler on every OS: clicking one brings dax to the front
    void nativeNotify(title, body)
    return true
  }
  const n = new Notification(title, { body, tag, silent: false })
  n.onclick = () => { window.focus(); onClick?.(); n.close() }
  return true
}


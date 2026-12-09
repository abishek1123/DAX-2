/**
 * Bridge to the Tauri desktop shell (src-tauri). Everything here is a no-op in the browser, so the web
 * app and the desktop app run the same code. Plugins are loaded lazily so the web bundle stays small.
 */
export const isDesktopApp = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

type Perm = 'granted' | 'denied' | 'default'
let cachedPerm: Perm = 'default'

export async function nativePermission(): Promise<Perm> {
  const n = await import('@tauri-apps/plugin-notification')
  cachedPerm = (await n.isPermissionGranted()) ? 'granted' : cachedPerm === 'denied' ? 'denied' : 'default'
  return cachedPerm
}
export const nativePermissionNow = () => cachedPerm

export async function askNativePermission(): Promise<Perm> {
  const n = await import('@tauri-apps/plugin-notification')
  if (await n.isPermissionGranted()) return (cachedPerm = 'granted')
  const r = await n.requestPermission()
  return (cachedPerm = r === 'granted' ? 'granted' : r === 'denied' ? 'denied' : 'default')
}

export async function nativeNotify(title: string, body: string) {
  const n = await import('@tauri-apps/plugin-notification')
  n.sendNotification({ title, body })
}

/** Tray tooltip and dock/launcher badge. */
export async function setUnreadBadge(count: number) {
  if (!isDesktopApp()) return
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('set_unread', { count: Math.max(0, Math.min(9999, count)) }).catch(() => {})
}

export async function focusDesktopWindow() {
  if (!isDesktopApp()) return
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('focus_window').catch(() => {})
}

/** In the desktop app, links that would open a new tab go to the system browser instead. */
export function routeExternalLinks() {
  if (!isDesktopApp()) return () => {}
  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!a) return
    const href = a.href
    const external = /^(https?:|mailto:)/i.test(href) && new URL(href, location.href).origin !== location.origin
    if (!external && a.target !== '_blank') return
    e.preventDefault()
    void import('@tauri-apps/plugin-opener').then((o) => o.openUrl(href))
  }
  document.addEventListener('click', onClick, true)
  return () => document.removeEventListener('click', onClick, true)
}

/** The OAuth redirect the desktop app listens for. Add it to Supabase > Authentication > URL configuration. */
export const DESKTOP_REDIRECT = 'dax://auth'

/** Google sign-in for the desktop app: opens the system browser, then picks the code up from the dax:// link. */
export async function desktopOAuth(getUrl: (redirectTo: string) => Promise<string>, exchange: (code: string) => Promise<string | null>) {
  const url = await getUrl(DESKTOP_REDIRECT)
  const { openUrl } = await import('@tauri-apps/plugin-opener')
  await openUrl(url)
  return listenForAuth(exchange)
}

let listening: Promise<void> | null = null
function listenForAuth(exchange: (code: string) => Promise<string | null>) {
  listening ??= import('@tauri-apps/plugin-deep-link').then(async (dl) => {
    await dl.onOpenUrl(async (urls) => {
      for (const u of urls) {
        const parsed = authCode(u)
        if (!parsed) continue
        await focusDesktopWindow()
        if ('error' in parsed) return void import('../../shared/ui').then(({ toast }) => toast(parsed.error, 'bad'))
        const err = await exchange(parsed.code)
        if (err) void import('../../shared/ui').then(({ toast }) => toast(err, 'bad'))
      }
    })
  })
  return listening
}

/** Reads ?code= (or an error) from a dax://auth link. */
export function authCode(link: string): { code: string } | { error: string } | null {
  let u: URL
  try { u = new URL(link) } catch { return null }
  if (u.protocol !== 'dax:' || !(u.host === 'auth' || u.pathname.replace(/^\/+/, '') === 'auth')) return null
  const q = new URLSearchParams(u.search || u.hash.replace(/^#/, ''))
  const err = q.get('error_description') ?? q.get('error')
  if (err) return { error: err.replace(/\+/g, ' ') }
  const code = q.get('code')
  return code ? { code } : null
}

/**
 * Real links for every screen, so the back button works, refresh lands where you were,
 * and a task, event or post can be shared in a WhatsApp group.
 *
 *   /                      Home              /c/<club>              club overview
 *   /tasks                 My tasks          /c/<club>/tasks/<id>   a task, opened
 *   /friends[/<person>]    Friends and DMs   /c/<club>/chat/<chan>  a channel
 *   /discover              Discover          /c/<club>/events/<id>  an event
 *   /join/<club>           a club's page     /c/<club>/posts/<id>   a post
 *   /invite/<code>         an invite         /profile, /review
 *
 * The hosted app uses normal paths (vercel.json sends every path to index.html).
 * The single-file preview uses #/paths, because it has no server.
 */
import { useStore } from './store'
import type { ID, View } from './types'

const HASH = import.meta.env.MODE === 'single' || location.protocol === 'file:'
const C_VIEWS = ['about', 'tasks', 'chat', 'posts', 'docs', 'events', 'members', 'settings'] as const
const TOP: Record<string, View> = { '': 'home', tasks: 'mytasks', friends: 'friends', discover: 'discover', profile: 'profile', review: 'review' }

export type Focus = { kind: 'task' | 'event' | 'post'; id: ID } | null

const read = () => (HASH ? location.hash.replace(/^#/, '') || '/' : location.pathname)

export function pathFor(s: { view: View; communityId: ID | null; channelId: ID | null; focus: Focus; previewId: ID | null }): string {
  if (s.view === 'discover' && s.previewId) return `/join/${s.previewId}`
  if (s.view.startsWith('c:') && s.communityId) {
    const v = s.view.slice(2)
    const base = `/c/${s.communityId}` + (v === 'about' ? '' : `/${v}`)
    if (v === 'chat' && s.channelId && !s.channelId.startsWith('dm:')) return `${base}/${s.channelId}`
    if (s.focus && ((v === 'tasks' && s.focus.kind === 'task') || (v === 'events' && s.focus.kind === 'event') || (v === 'posts' && s.focus.kind === 'post'))) return `${base}/${s.focus.id}`
    return base
  }
  if (s.view === 'friends' && s.channelId?.startsWith('dm:')) {
    const other = s.channelId.slice(3).split(':').find((x) => x !== useStore.getState().meId)
    return `/friends/${other}`
  }
  const top = Object.entries(TOP).find(([, v]) => v === s.view)?.[0] ?? ''
  return '/' + top
}

/** Apply a path to the store. Returns false when it needs data we do not have yet. */
export function applyPath(path: string) {
  const st = useStore.getState()
  const parts = path.split('/').filter(Boolean)
  if (parts[0] === 'invite' && parts[1]) {
    void st.openInvite(parts[1]).then((r) => {
      useStore.setState({ view: 'discover', communityId: null, previewId: r.ok && r.id ? r.id : null, pendingInvite: r.ok ? parts[1]!.toUpperCase() : null, focus: null })
      if (!r.ok) import('../shared/ui').then(({ toast }) => toast(r.message, 'bad'))
    })
    return
  }
  if (parts[0] === 'join' && parts[1]) {
    useStore.setState({ view: 'discover', communityId: null, previewId: parts[1], focus: null })
    return
  }
  if (parts[0] === 'c' && parts[1]) {
    const cid = parts[1]
    const seg = (C_VIEWS as readonly string[]).includes(parts[2] ?? '') ? parts[2]! : 'about'
    const item = parts[3]
    st.go(('c:' + seg) as View, cid)
    if (seg === 'chat' && item) st.openChannel(item)
    const kind = seg === 'tasks' ? 'task' : seg === 'events' ? 'event' : seg === 'posts' ? 'post' : null
    useStore.setState({ focus: kind && item ? { kind, id: item } : null, previewId: null })
    return
  }
  if (parts[0] === 'friends' && parts[1]) { st.openDM(parts[1]); return }
  st.go(TOP[parts[0] ?? ''] ?? 'home', null)
  useStore.setState({ focus: null, previewId: null })
}

let started = false
/** Keep the address bar and the store in step. Call once, after sign-in data is loaded. */
export function startRouter() {
  if (started) return
  started = true
  let applying = false
  const apply = () => { applying = true; applyPath(read()); applying = false; last = read() }
  let last = read()
  // land where the link points
  if (last !== '/' && last !== '') apply()
  window.addEventListener('popstate', apply)
  if (HASH) window.addEventListener('hashchange', () => { if (read() !== last) apply() })
  useStore.subscribe((s) => {
    if (applying || s.screen !== 'app') return
    const next = pathFor(s)
    if (next === last) return
    last = next
    if (HASH) history.pushState(null, '', '#' + next)
    else history.pushState(null, '', next + location.search)
    document.title = titleFor(s)
  })
}

function titleFor(s: ReturnType<typeof useStore.getState>) {
  const c = s.view.startsWith('c:') ? s.communities.find((x) => x.id === s.communityId) : null
  return c ? `${c.name} · dax` : 'dax'
}

/** A shareable link to something inside a club. */
export function linkTo(cid: ID, view: 'tasks' | 'events' | 'posts' | 'chat', id: ID) {
  const p = `/c/${cid}/${view}/${id}`
  return location.origin + (HASH ? location.pathname + '#' + p : p)
}
export function inviteLink(code: string) {
  const p = `/invite/${code}`
  return location.origin + (HASH ? location.pathname + '#' + p : p)
}

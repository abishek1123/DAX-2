import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { defaultRoles } from './perms'
import { checkAnswers, cleanAnswers, defaultQuestions } from './questions'
import { makeSeed, noVerification, type SeedState } from './seed'
import type {
  Addon,
  Answers, JoinQuestion, Invite, Notice,
  ChannelKind, ClubEvent, Community, CommunityKind, Doc, FileRef, ID, JoinPolicy, Perm, Post, Priority, Screen, Task, TaskStatus, User, View,
} from './types'
import { emailOk, hashPass, inviteCode, nickOk, uid } from './util'
import { REMOTE, friendly, supabase } from './backend'
import { bootstrap, loadCommunity, markRead, run, runAsync, stopAll, w, type Inbox } from './sync'
import { toast } from '../shared/ui'

/* ---------- storage that never throws (private mode, blocked storage) ---------- */
const mem = new Map<string, string>()
let warned = false
const safeStorage: StateStorage = {
  getItem: (k) => {
    try { return localStorage.getItem(k) } catch { return mem.get(k) ?? null }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v)
      warned = false
    } catch (e) {
      mem.set(k, v)
      // never lose work silently: say so once, until a save works again
      if (!warned && (e as DOMException)?.name === 'QuotaExceededError') {
        warned = true
        setTimeout(() => toast('This browser is out of space, so recent changes will not survive a reload. Remove some large files.', 'bad'), 0)
      }
    }
  },
  removeItem: (k) => {
    try { localStorage.removeItem(k) } catch { mem.delete(k) }
  },
}

export interface CallState {
  channelId: ID
  communityId: ID
  muted: boolean
  deafened: boolean
  camera: boolean
  sharing: boolean
  since: number
}

export interface UIState {
  screen: Screen
  meId: ID | null
  view: View
  communityId: ID | null
  channelId: ID | null // selected text channel, or dm:<a>:<b>
  domainId: ID | null // domain filter inside the current community
  welcomeDismissed: boolean
  focus: { kind: 'task' | 'event' | 'post'; id: ID } | null // an item to open on the current page (from a link or a notification)
  previewId: ID | null // Discover: the club page being looked at before applying
  pendingInvite: string | null // invite code that opened the preview
}

type Result = { ok: true } | { ok: false; error: string }
export type JoinResult = { ok: true; status: 'joined' | 'requested' | 'already' } | { ok: false; error: string }
export interface VerifyInput { institution: string; officialName: string; contact: string; note: string }

export interface Store extends SeedState, UIState {
  call: CallState | null
  invites: Invite[]
  unread: Record<string, number> // channel id or dm key -> unread messages
  lastRead: Record<string, number> // offline demo only: when I last read each chat
  inbox: Inbox | null // server-built list of things a head must act on
  ready: boolean // signed-in data loaded
  authNote: string // message for the sign-in screen (e.g. "check your email")
  // nav
  go: (view: View, communityId?: ID | null) => void
  openChannel: (channelId: ID) => void
  /** Go to a task, event or post and open it. */
  openItem: (kind: 'task' | 'event' | 'post', id: ID, communityId: ID) => void
  /** Show a club's public page (before joining). */
  preview: (communityId: ID | null, invite?: string | null) => void
  openDM: (otherId: ID) => void
  // auth
  login: (idOrEmail: string, pass: string) => Promise<Result>
  loginWithGoogle: () => Promise<Result>
  resetPassword: (email: string) => Promise<Result>
  register: (p: { name: string; nickname: string; email: string; pass: string; consent: boolean }) => Promise<Result>
  finishOnboarding: (p: { interests: string[]; languages: string[]; bio: string; nickname?: string }) => Promise<Result>
  exportMyData: () => Promise<unknown>
  deleteMyAccount: () => Promise<Result>
  setDomain: (domainId: ID | null) => void
  dismissWelcome: () => void
  logout: () => void
  resetDemo: () => void
  updateProfile: (patch: Partial<Pick<User, 'name' | 'nickname' | 'bio' | 'privacy' | 'interests' | 'hue' | 'languages' | 'age' | 'gender' | 'college' | 'year'>>) => Result
  // communities
  createCommunity: (p: { name: string; kind: CommunityKind; tagline: string; tags: string[]; color: string; joinPolicy: JoinPolicy; verify?: VerifyInput | null }) => Promise<ID | null>
  requestVerification: (cid: ID, v: VerifyInput) => Result
  reviewVerification: (cid: ID, approve: boolean, reason?: string) => void
  addDomain: (cid: ID, name: string, color: string, description: string) => Result
  deleteDomain: (cid: ID, domainId: ID) => void
  toggleDomainMembership: (cid: ID, domainId: ID) => void
  joinCommunity: (id: ID, note?: string, answers?: Answers, invite?: string | null) => Promise<JoinResult>
  withdrawRequest: (cid: ID) => void
  addQuestion: (cid: ID, q: Omit<JoinQuestion, 'id'>) => { ok: true } | { ok: false; error: string }
  updateQuestion: (cid: ID, qid: ID, patch: Partial<Omit<JoinQuestion, 'id'>>) => void
  deleteQuestion: (cid: ID, qid: ID) => void
  moveQuestion: (cid: ID, qid: ID, dir: -1 | 1) => void
  saveMyAnswers: (cid: ID, answers: Answers) => { ok: true } | { ok: false; error: string }
  /** Look up an invite code. It opens the club's join form; the code then skips approval. */
  openInvite: (code: string) => Promise<{ ok: boolean; message: string; id?: ID }>
  createInvite: (cid: ID, days: number, maxUses: number | null) => Promise<string | null>
  revokeInvite: (code: string) => void
  leaveCommunity: (id: ID) => Result
  updateCommunity: (id: ID, patch: Partial<{ name: string; tagline: string; description: string; color: string; joinPolicy: JoinPolicy; tags: string[]; avatar: string | null; wallpaper: string | null; listed: boolean; emailDomain: string | null; addons: Addon[] }>) => void
  setAlias: (cid: ID, alias: string) => void
  approveRequest: (reqId: ID) => void
  declineRequest: (reqId: ID, reason?: string) => void
  removeMember: (cid: ID, userId: ID) => void
  setRole: (cid: ID, userId: ID, roleId: ID) => void
  togglePerm: (cid: ID, roleId: ID, perm: Perm) => void
  addRole: (cid: ID, name: string, color: string) => void
  deleteRole: (cid: ID, roleId: ID) => void
  addChannel: (cid: ID, name: string, kind: ChannelKind, domainId?: ID | null) => void
  deleteChannel: (cid: ID, channelId: ID) => void
  // tasks
  addTask: (p: { communityId: ID; title: string; description?: string; priority?: Priority; assigneeIds?: ID[]; due?: string | null; labels?: string[]; status?: TaskStatus; domainId?: ID | null; points?: number }) => ID
  updateTask: (id: ID, patch: Partial<Pick<Task, 'title' | 'description' | 'priority' | 'assigneeIds' | 'due' | 'labels' | 'status' | 'domainId' | 'points'>>) => Result
  submitTask: (taskId: ID, note: string, files: FileRef[]) => Result
  reviewSubmission: (taskId: ID, submissionId: ID, approve: boolean, feedback: string) => void
  deleteTask: (id: ID) => void
  addChecklistItem: (taskId: ID, text: string) => void
  toggleChecklistItem: (taskId: ID, itemId: ID) => void
  removeChecklistItem: (taskId: ID, itemId: ID) => void
  addTaskComment: (taskId: ID, text: string) => void
  editTaskComment: (taskId: ID, commentId: ID, text: string) => void
  deleteTaskComment: (taskId: ID, commentId: ID) => void
  // chat
  sendMessage: (channelId: ID, text: string, extra?: { files?: FileRef[]; sticker?: string }) => void
  toggleReaction: (msgId: ID, emoji: string) => void
  deleteMessage: (msgId: ID) => void
  editMessage: (msgId: ID, text: string) => void
  markChatRead: (key: string) => void
  // posts
  addPost: (cid: ID, text: string, kind: Post['kind'], poll?: string[], images?: string[]) => void
  toggleLike: (postId: ID) => void
  addComment: (postId: ID, text: string) => void
  togglePin: (postId: ID) => void
  deletePost: (postId: ID) => void
  vote: (postId: ID, optionId: ID) => void
  /** Record that I saw an announcement; ack = tapped "Got it". */
  readPost: (postId: ID, ack?: boolean) => void
  // docs
  addDoc: (p: Omit<Doc, 'id' | 'at' | 'uploadedBy'>) => void
  updateNote: (id: ID, content: string, name?: string) => void
  deleteDoc: (id: ID) => void
  addFolder: (cid: ID, name: string) => void
  // events
  addEvent: (p: Omit<ClubEvent, 'id' | 'going' | 'createdBy'>) => void
  updateEvent: (eventId: ID, patch: Partial<Pick<ClubEvent, 'title' | 'description' | 'start' | 'end' | 'place' | 'capacity'>>) => void
  toggleGoing: (eventId: ID) => Result
  deleteEvent: (eventId: ID) => void
  checkIn: (eventId: ID, code: string) => Promise<Result>
  setAttended: (eventId: ID, userId: ID, attended: boolean) => void
  // calls
  joinCall: (communityId: ID, channelId: ID) => void
  leaveCall: () => void
  toggleCall: (k: 'muted' | 'deafened' | 'camera' | 'sharing') => void
  // friends
  sendFriendRequest: (nickname: string) => Result
  sendFriendRequestTo: (userId: ID) => Result
  acceptFriend: (reqId: ID) => void
  declineFriend: (reqId: ID) => void
  removeFriend: (userId: ID) => void
  // notices
  markAllRead: () => void
  readNotice: (id: ID) => void
  clearNotices: () => void
}

const emptyData = (): SeedState => ({ users: [], communities: [], memberships: [], joinRequests: [], tasks: [], messages: [], posts: [], docs: [], events: [], notices: [], friends: [], friendRequests: [], awards: [] })
const initialExtra = () => ({ invites: [] as Invite[], unread: {} as Record<string, number>, lastRead: {} as Record<string, number>, inbox: null as Inbox | null, ready: !REMOTE, authNote: '' })

const initialUI: UIState = { screen: 'login', meId: null, view: 'home', communityId: null, channelId: null, domainId: null, welcomeDismissed: false, focus: null, previewId: null, pendingInvite: null }

/* ---------- pure helpers usable from components ---------- */
export function membership(s: SeedState, cid: ID, userId: ID | null) {
  if (!userId) return undefined
  return s.memberships.find((m) => m.communityId === cid && m.userId === userId)
}

export function roleOf(s: SeedState, cid: ID, userId: ID | null) {
  const m = membership(s, cid, userId)
  if (!m) return undefined
  const c = s.communities.find((x) => x.id === cid)
  return c?.roles.find((r) => r.id === m.roleId)
}

export function can(s: SeedState, cid: ID | null, userId: ID | null, perm: Perm) {
  if (!cid) return false
  return !!roleOf(s, cid, userId)?.perms.includes(perm)
}

/** May this user approve work on a task and mark it done? */
export const canReview = (s: SeedState, t: Task, userId: ID | null) => !!userId && (t.createdBy === userId || can(s, t.communityId, userId, 'manage_tasks'))

/** Points earned. With a server they are kept on each membership; offline they are summed from awards. */
export const pointsOf = (s: Pick<SeedState, 'awards'> & Partial<Pick<SeedState, 'memberships'>>, userId: ID, cid?: ID | null) =>
  REMOTE
    ? (s.memberships ?? []).reduce((n, m) => (m.userId === userId && (!cid || m.communityId === cid) ? n + (m.points ?? 0) : n), 0)
    : s.awards.reduce((n, a) => (a.userId === userId && (!cid || a.communityId === cid) ? n + a.points : n), 0)

export const levelOf = (points: number) => {
  const level = Math.floor(points / 100) + 1
  return { level, into: points % 100, next: 100 }
}

export const isHead = (s: SeedState, cid: ID, userId: ID | null) => roleOf(s, cid, userId)?.rank === 0
/** Heads (and anyone allowed to edit the community) manage the join questions. */
export const canEditQs = (s: SeedState & { meId?: ID | null }, cid: ID) => isHead(s, cid, s.meId ?? null) || can(s, cid, s.meId ?? null, 'edit_community')

export function areFriends(s: SeedState, a: ID, b: ID) {
  return s.friends.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
}

/** The name `viewer` sees for `target`. Inside a community it is the member name; real names follow the target's privacy. */
export function nameFor(s: SeedState, viewer: ID | null, target: ID, cid?: ID | null) {
  const u = s.users.find((x) => x.id === target)
  if (!u) return { display: 'Former member', real: null as string | null, nickname: '' }
  const alias = cid ? membership(s, cid, target)?.alias : undefined
  const display = alias || u.nickname
  // with a server, real names arrive already hidden or shown by the server's privacy rule
  if (REMOTE) return { display, real: u.name || null, nickname: u.nickname }
  let showReal = viewer === target || u.privacy === 'everyone'
  if (!showReal && viewer && u.privacy === 'friends' && areFriends(s, viewer, target)) showReal = true
  if (!showReal && viewer && cid && isHead(s, cid, viewer)) showReal = true
  return { display, real: showReal ? u.name : null, nickname: u.nickname }
}

export const dmKey = (a: ID, b: ID) => 'dm:' + [a, b].sort().join(':')

/** Unread messages in a channel or DM. With a server the counts come from it; offline we count since the last visit. */
export function unreadFor(s: Pick<Store, 'unread' | 'lastRead' | 'messages' | 'meId'>, key: string): number {
  if (REMOTE) return s.unread[key] ?? 0
  const since = s.lastRead[key] ?? Date.now() - 86400000
  let n = 0
  for (const m of s.messages) if (m.channelId === key && m.authorId !== s.meId && !m.deleted && m.at > since) n++
  return n
}
export function unreadInCommunity(s: Pick<Store, 'unread' | 'lastRead' | 'messages' | 'meId' | 'communities'>, cid: ID): number {
  const c = s.communities.find((x) => x.id === cid)
  return c ? c.channels.reduce((n, ch) => n + (ch.kind === 'text' ? unreadFor(s, ch.id) : 0), 0) : 0
}

const trimV = (v: VerifyInput): VerifyInput => ({ institution: v.institution.trim().slice(0, 80), officialName: v.officialName.trim().slice(0, 80), contact: v.contact.trim().slice(0, 80), note: v.note.trim().slice(0, 300) })
export const defaultPoints = (p: Priority) => (p === 'high' ? 30 : p === 'medium' ? 20 : 10)
const clampPts = (n: number) => Math.max(0, Math.min(500, Math.round(Number.isFinite(n) ? n : 0)))

/** Give each assignee the task's points, once per task. Nobody earns points by approving their own solo task without manage rights. */
function award(s: SeedState, t: Task, approver: ID) {
  if (s.awards.some((a) => a.taskId === t.id)) return
  const selfOnly = t.assigneeIds.length === 1 && t.assigneeIds[0] === approver && !can(s, t.communityId, approver, 'manage_tasks')
  if (selfOnly || t.points <= 0) return
  const c = s.communities.find((x) => x.id === t.communityId)
  for (const a of t.assigneeIds) {
    s.awards.push({ id: uid('aw'), userId: a, communityId: t.communityId, taskId: t.id, points: t.points, at: Date.now() })
    if (a !== approver) s.notices.unshift({ id: uid('n'), userId: a, text: `+${t.points} points: "${t.title}" was approved${c ? ' in ' + c.name : ''}`, at: Date.now(), read: false, link: { view: 'mytasks' } })
  }
}

export const STORAGE_KEY = 'dax1-data'

export const useStore = create<Store>()(
  persist(
    immer((set, get) => {
      const notify = (s: SeedState, userId: ID, text: string, link?: Notice['link']) => {
        if (userId === get().meId && !link) return
        s.notices.unshift({ id: uid('n'), userId, text, at: Date.now(), read: false, link })
      }
      const me = () => get().meId
      // send the current question list after the local change has been applied
      const pushQuestions = (cid: ID) => setTimeout(() => {
        const c = get().communities.find((x) => x.id === cid)
        if (c) run(supabase?.from('communities').update({ questions: c.questions ?? [] }).eq('id', cid), cid)
      }, 0)
      const nm = (s: SeedState, userId: ID, cid?: ID) => nameFor(s, null, userId, cid).display

      return {
        ...(REMOTE ? emptyData() : makeSeed()),
        ...initialUI,
        screen: REMOTE ? 'loading' : 'login', // with a server we first check for a saved session
        ...initialExtra(),
        call: null,

        go: (view, communityId) => {
          const target = communityId !== undefined ? communityId : get().communityId
          if (REMOTE && target && view.startsWith('c:')) void loadCommunity(target)
          set((s) => {
            s.view = view
            s.focus = null
            if (view !== 'discover') { s.previewId = null; s.pendingInvite = null }
            if (communityId !== undefined && communityId !== s.communityId) { s.communityId = communityId; s.domainId = null }
            if (view.startsWith('c:') && s.communityId) {
              const c = s.communities.find((x) => x.id === s.communityId)
              const cur = c?.channels.find((ch) => ch.id === s.channelId)
              if (view === 'c:chat' && (!cur || cur.kind !== 'text')) s.channelId = c?.channels.find((ch) => ch.kind === 'text')?.id ?? null
            }
          })
        },
        openChannel: (channelId) => set((s) => { s.channelId = channelId }),
        openItem: (kind, id, communityId) => {
          get().go(kind === 'task' ? 'c:tasks' : kind === 'event' ? 'c:events' : 'c:posts', communityId)
          set((s) => { s.focus = { kind, id } })
        },
        preview: (communityId, invite = null) => set((s) => { s.view = 'discover'; s.communityId = null; s.previewId = communityId; s.pendingInvite = communityId ? invite : null }),
        openDM: (otherId) =>
          set((s) => {
            s.view = 'friends'
            s.communityId = null
            s.channelId = dmKey(s.meId!, otherId)
          }),

        login: async (idOrEmail, pass) => {
          const q = idOrEmail.trim().toLowerCase()
          if (!q || !pass) return { ok: false, error: REMOTE ? 'Enter your email and your password.' : 'Enter your nickname or email and your password.' }
          if (REMOTE) {
            if (!emailOk(q)) return { ok: false, error: 'Sign in with your email address. Your nickname is only shown to people.' }
            const { error } = await supabase.auth.signInWithPassword({ email: q, password: pass })
            if (error) return { ok: false, error: friendly(error) }
            await bootstrap().catch((e) => toast(friendly(e), 'bad'))
            return { ok: true }
          }
          const u = get().users.find((x) => x.nickname.toLowerCase() === q || x.email.toLowerCase() === q)
          if (!u) return { ok: false, error: 'No account with that nickname or email.' }
          const h = await hashPass(pass)
          if (h !== u.pass) return { ok: false, error: 'That password is not right.' }
          set((s) => {
            s.meId = u.id
            s.screen = 'app'
            s.view = 'home'
            s.communityId = null
            s.channelId = null
          })
          return { ok: true }
        },

        loginWithGoogle: async () => {
          if (!REMOTE) return { ok: false, error: 'Google sign-in works once dax is connected to its server.' }
          const { isDesktopApp, desktopOAuth } = await import('../features/desktop/native')
          if (isDesktopApp()) {
            // the desktop app signs in through the system browser and comes back on a dax:// link
            try {
              await desktopOAuth(async (redirectTo) => {
                const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } })
                if (error || !data.url) throw error ?? new Error('Google sign-in is not available.')
                return data.url
              }, async (code) => { const { error } = await supabase.auth.exchangeCodeForSession(code); return error ? friendly(error) : null })
              return { ok: true }
            } catch (e) { return { ok: false, error: friendly(e) } }
          }
          const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })
          return error ? { ok: false, error: friendly(error) } : { ok: true }
        },
        resetPassword: async (email) => {
          if (!REMOTE) return { ok: false, error: 'Password reset works once dax is connected to its server.' }
          if (!emailOk(email)) return { ok: false, error: 'Enter your email address first.' }
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + '/?reset=1' })
          return error ? { ok: false, error: friendly(error) } : { ok: true }
        },

        register: async ({ name, nickname, email, pass, consent }) => {
          name = name.trim(); nickname = nickname.trim(); email = email.trim().toLowerCase()
          if (name.length < 2) return { ok: false, error: 'Please enter your name.' }
          if (!nickOk(nickname)) return { ok: false, error: 'Nickname: 3 to 20 letters, numbers, dots or underscores.' }
          if (!emailOk(email)) return { ok: false, error: 'That email does not look right.' }
          if (pass.length < 8) return { ok: false, error: 'Password needs at least 8 characters.' }
          if (!consent) return { ok: false, error: 'Please agree to the privacy notice to continue.' }
          if (REMOTE) {
            // the server makes the nickname unique (adds digits if taken); people can change it on the next step
            const { data, error } = await supabase.auth.signUp({ email, password: pass, options: { data: { name, nickname, consent: true }, emailRedirectTo: location.origin } })
            if (error) return { ok: false, error: friendly(error) }
            if (!data.session) {
              set((s) => { s.screen = 'login'; s.authNote = `We sent a link to ${email}. Open it to confirm your email, then sign in.` })
              return { ok: true }
            }
            await bootstrap().catch((e) => toast(friendly(e), 'bad'))
            return { ok: true }
          }
          const s0 = get()
          if (s0.users.some((u) => u.nickname.toLowerCase() === nickname.toLowerCase())) return { ok: false, error: 'That nickname is taken.' }
          if (s0.users.some((u) => u.email === email)) return { ok: false, error: 'An account with that email already exists. Sign in instead.' }
          const h = await hashPass(pass)
          const id = uid('u')
          set((s) => {
            s.users.push({ id, name, nickname, email, pass: h, hue: Math.floor(Math.random() * 360), bio: '', interests: [], privacy: 'friends', languages: [], age: null, gender: '', college: '', year: '', createdAt: Date.now() })
            s.meId = id
            s.screen = 'onboarding'
          })
          return { ok: true }
        },

        finishOnboarding: async (p) => {
          const id = me()
          if (!id) return { ok: false, error: 'Not signed in' }
          if (p.nickname !== undefined) {
            const r = get().updateProfile({ nickname: p.nickname })
            if (!r.ok) return r
          }
          const patch = { interests: p.interests, languages: p.languages, bio: p.bio }
          if (REMOTE) {
            const { error } = await supabase.from('profiles').update({ ...patch, onboarded: true, consent_at: new Date().toISOString() }).eq('id', id)
            if (error) return { ok: false, error: friendly(error) }
          }
          set((s) => {
            const u = s.users.find((x) => x.id === s.meId)
            if (u) Object.assign(u, patch)
            s.screen = 'app'
            s.view = 'home'
            s.communityId = null
            s.welcomeDismissed = false
          })
          return { ok: true }
        },
        exportMyData: async () => {
          if (!REMOTE) {
            const s = get()
            const meId = s.meId
            return { profile: { ...s.users.find((u) => u.id === meId), pass: undefined }, memberships: s.memberships.filter((m) => m.userId === meId), messages: s.messages.filter((m) => m.authorId === meId), posts: s.posts.filter((p) => p.authorId === meId) }
          }
          const { data, error } = await supabase.rpc('export_my_data')
          if (error) throw error
          return data
        },
        deleteMyAccount: async () => {
          if (REMOTE) {
            const { error } = await supabase.rpc('delete_my_account')
            if (error) return { ok: false, error: friendly(error) }
            await supabase.auth.signOut()
            stopAll()
            set((s) => { Object.assign(s, emptyData(), initialUI, initialExtra()); s.call = null })
            return { ok: true }
          }
          const id = me()
          const sole = get().communities.find((c) => isHead(get(), c.id, id) && get().memberships.filter((m) => m.communityId === c.id && m.roleId === 'head').length === 1 && get().memberships.some((m) => m.communityId === c.id && m.userId !== id))
          if (sole) return { ok: false, error: `You are the only head of ${sole.name}. Hand it to someone first.` }
          set((s) => {
            s.memberships = s.memberships.filter((m) => m.userId !== id)
            s.users = s.users.filter((u) => u.id !== id)
            Object.assign(s, initialUI)
          })
          return { ok: true }
        },
        setDomain: (domainId) => set((s) => { s.domainId = domainId }),
        dismissWelcome: () => set((s) => { s.welcomeDismissed = true }),

        logout: () => {
          if (REMOTE) {
            void supabase.auth.signOut()
            stopAll()
            set((s) => { Object.assign(s, emptyData(), initialUI, initialExtra()); s.call = null })
            return
          }
          set((s) => { Object.assign(s, initialUI); s.call = null })
        },

        resetDemo: () => set((s) => { if (!REMOTE) { Object.assign(s, makeSeed(), initialUI, initialExtra()); s.call = null } }),

        updateProfile: (patch) => {
          const id = me()
          if (!id) return { ok: false, error: 'Not signed in' }
          if (patch.nickname !== undefined) {
            if (!nickOk(patch.nickname)) return { ok: false, error: 'Nickname: 3 to 20 letters, numbers, dots or underscores.' }
            if (get().users.some((u) => u.id !== id && u.nickname.toLowerCase() === patch.nickname!.toLowerCase())) return { ok: false, error: 'That nickname is taken.' }
          }
          if (patch.name !== undefined && patch.name.trim().length < 2) return { ok: false, error: 'Please enter your name.' }
          set((s) => { Object.assign(s.users.find((u) => u.id === id)!, patch) })
          w.updateProfile(id, patch)
          return { ok: true }
        },

        createCommunity: async (p) => {
          const id = uid('c')
          if (REMOTE) {
            const { error } = await supabase.rpc('create_community', { p: {
              id, name: p.name.trim(), kind: p.kind, tagline: p.tagline.trim(), tags: p.tags, color: p.color, join_policy: p.joinPolicy,
              questions: defaultQuestions(p.kind),
              verify: p.verify ? { institution: p.verify.institution, official_name: p.verify.officialName, contact: p.verify.contact, note: p.verify.note } : undefined,
            } })
            if (error) { toast(friendly(error), 'bad'); return null }
            // the new membership arrives live too; load straight away so the page can open
            const { data } = await supabase.from('memberships').select('*').eq('community_id', id).eq('user_id', me()!)
            const { data: c } = await supabase.from('communities').select('*').eq('id', id).maybeSingle()
            const { ingest } = await import('./sync')
            set((s) => { if (c) ingest(s, 'communities', c); for (const r of data ?? []) ingest(s, 'memberships', r) })
            const { subscribe } = await import('./sync')
            subscribe(id)
            await loadCommunity(id, true)
            return id
          }
          set((s) => {
            s.communities.push({
              id, name: p.name.trim(), kind: p.kind, tagline: p.tagline.trim(), description: '', tags: p.tags, color: p.color,
              joinPolicy: p.joinPolicy, inviteCode: inviteCode(), roles: defaultRoles(p.kind), questions: defaultQuestions(p.kind), folders: ['General'], createdBy: s.meId!, createdAt: Date.now(), domains: [],
              verification: p.verify ? { ...noVerification(), ...trimV(p.verify), status: 'pending', requestedAt: Date.now() } : noVerification(),
              channels: [
                { id: id + '-ann', name: 'announcements', kind: 'text', topic: 'Only heads and core can post here', headsOnly: true },
                { id: id + '-gen', name: 'general', kind: 'text', topic: 'Say hi' },
                { id: id + '-v1', name: 'Lounge', kind: 'voice' },
              ],
            })
            const meU = s.users.find((u) => u.id === s.meId)!
            s.memberships.push({ communityId: id, userId: s.meId!, roleId: 'head', alias: meU.nickname, domainIds: [], joinedAt: Date.now() })
            s.posts.unshift({ id: uid('p'), communityId: id, authorId: s.meId!, kind: 'announcement', text: `Welcome to ${p.name.trim()}! Share the invite code with your people to get started.`, at: Date.now(), likes: [], comments: [], pinned: true })
          })
          return id
        },

        requestVerification: (cid, v) => {
          const t = trimV(v)
          if (t.institution.length < 3) return { ok: false, error: 'Enter the institution, e.g. VIT Vellore.' }
          if (t.officialName.length < 3) return { ok: false, error: 'Enter the club\'s official name at that institution.' }
          if (!isHead(get(), cid, me())) return { ok: false, error: 'Only a head can ask for verification.' }
          set((s) => {
            const c = s.communities.find((x) => x.id === cid)!
            c.verification = { ...noVerification(), ...t, status: 'pending', requestedAt: Date.now() }
          })
          run(supabase?.rpc('request_verification', { cid, institution: t.institution, official_name: t.officialName, contact: t.contact, note: t.note }), cid)
          return { ok: true }
        },
        reviewVerification: (cid, approve, reason = '') =>
          set((s) => {
            const meU = s.users.find((u) => u.id === s.meId)
            const c = s.communities.find((x) => x.id === cid)
            if (!meU?.isAdmin || !c || c.verification.status !== 'pending') return
            c.verification.status = approve ? 'verified' : 'rejected'
            c.verification.reviewedAt = Date.now()
            c.verification.reason = reason.trim()
            run(supabase?.rpc('review_verification', { cid, approve, why: reason.trim() }))
            for (const m of s.memberships.filter((x) => x.communityId === cid && x.roleId === 'head')) {
              notify(s, m.userId, approve ? `${c.name} is now verified by ${c.verification.institution}` : `Verification for ${c.name} was not approved${reason.trim() ? ': ' + reason.trim() : ''}`, { communityId: cid, view: 'c:settings' })
            }
          }),
        addDomain: (cid, name, color, description) => {
          const n = name.trim()
          if (!can(get(), cid, me(), 'manage_channels')) return { ok: false, error: 'You cannot manage domains here.' }
          if (n.length < 2) return { ok: false, error: 'Give the domain a name.' }
          const c = get().communities.find((x) => x.id === cid)!
          if (c.domains.some((d) => d.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'That domain already exists.' }
          const id = uid('dm')
          set((s) => { s.communities.find((x) => x.id === cid)!.domains.push({ id, name: n.slice(0, 24), color, description: description.trim().slice(0, 120) }) })
          run(supabase?.from('domains').insert({ id, community_id: cid, name: n.slice(0, 24), color, description: description.trim().slice(0, 120) }), cid)
          return { ok: true }
        },
        deleteDomain: (cid, domainId) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_channels')) return
            const c = s.communities.find((x) => x.id === cid)!
            c.domains = c.domains.filter((d) => d.id !== domainId)
            for (const ch of c.channels) if (ch.domainId === domainId) ch.domainId = null
            for (const t of s.tasks) if (t.communityId === cid && t.domainId === domainId) t.domainId = null
            for (const d of s.docs) if (d.communityId === cid && d.domainId === domainId) d.domainId = null
            for (const m of s.memberships) if (m.communityId === cid) m.domainIds = m.domainIds.filter((x) => x !== domainId)
            if (s.domainId === domainId) s.domainId = null
            run(supabase?.from('domains').delete().eq('id', domainId), cid)
          }),
        toggleDomainMembership: (cid, domainId) =>
          set((s) => {
            const m = membership(s, cid, s.meId)
            if (!m) return
            m.domainIds = m.domainIds.includes(domainId) ? m.domainIds.filter((x) => x !== domainId) : [...m.domainIds, domainId]
            run(supabase?.from('memberships').update({ domain_ids: m.domainIds }).eq('community_id', cid).eq('user_id', s.meId!), cid)
          }),

        joinCommunity: async (id, note = '', answers = {}, invite = null) => {
          const s0 = get()
          const meId = s0.meId!
          if (membership(s0, id, meId)) return { ok: true, status: 'already' }
          const c = s0.communities.find((x) => x.id === id)
          if (!c) return { ok: false, error: 'That community does not exist.' }
          const qs = c.questions ?? []
          const problem = checkAnswers(qs, answers)
          if (problem) return { ok: false, error: problem }
          const a = cleanAnswers(qs, answers)
          if (REMOTE) {
            const { data, error } = await supabase.rpc('join_community', { cid: id, note: note.trim().slice(0, 300), answers: a, invite: invite || null })
            if (error) return { ok: false, error: friendly(error) }
            const status = data as 'joined' | 'requested' | 'already'
            if (status === 'joined' || status === 'already') {
              const { subscribe, ingest } = await import('./sync')
              const [{ data: mine }, { data: comm }] = await Promise.all([
                supabase.from('memberships').select('*').eq('community_id', id).eq('user_id', meId),
                supabase.from('communities').select('*').eq('id', id),
              ])
              set((s) => {
                for (const r of comm ?? []) ingest(s, 'communities', r)
                for (const r of mine ?? []) ingest(s, 'memberships', r)
                s.joinRequests = s.joinRequests.filter((r) => !(r.communityId === id && r.userId === meId))
              })
              subscribe(id)
              await loadCommunity(id, true)
            }
            if (status === 'requested') {
              const { data: reqs } = await supabase.from('join_requests').select('*').eq('community_id', id).eq('user_id', meId)
              const { ingest } = await import('./sync')
              set((s) => { for (const r of reqs ?? []) ingest(s, 'join_requests', r) })
            }
            return { ok: true, status }
          }
          // offline demo: an invite skips approval but never the questions
          const inv = invite ? get().invites.find((x) => x.code === invite.toUpperCase() && x.communityId === id && x.expiresAt > Date.now() && (x.maxUses == null || x.uses < x.maxUses)) : undefined
          if (invite && !inv) return { ok: false, error: 'That invite has expired or been used up.' }
          if (c.joinPolicy === 'open' || inv) {
            set((s) => {
              const u = s.users.find((x) => x.id === meId)!
              s.memberships.push({ communityId: id, userId: meId, roleId: 'member', alias: u.nickname, domainIds: [], joinedAt: Date.now(), answers: a })
              s.joinRequests = s.joinRequests.filter((r) => !(r.communityId === id && r.userId === meId))
              if (inv) s.invites.find((x) => x.code === inv.code)!.uses += 1
            })
            return { ok: true, status: 'joined' }
          }
          if (s0.joinRequests.some((r) => r.communityId === id && r.userId === meId && r.status !== 'declined')) return { ok: true, status: 'requested' }
          set((s) => {
            s.joinRequests = s.joinRequests.filter((r) => !(r.communityId === id && r.userId === meId))
            s.joinRequests.push({ id: uid('jr'), communityId: id, userId: meId, note: note.trim().slice(0, 300), at: Date.now(), answers: a, status: 'pending' })
            const u = s.users.find((x) => x.id === meId)!
            for (const m of s.memberships.filter((m) => m.communityId === id)) {
              if (can(s, id, m.userId, 'approve_members')) notify(s, m.userId, `${u.nickname} asked to join ${c.name}`, { communityId: id, view: 'c:members' })
            }
          })
          return { ok: true, status: 'requested' }
        },
        withdrawRequest: (cid) => set((s) => {
          const r = s.joinRequests.find((x) => x.communityId === cid && x.userId === s.meId)
          if (!r) return
          s.joinRequests = s.joinRequests.filter((x) => x.id !== r.id)
          run(supabase?.from('join_requests').delete().eq('id', r.id))
        }),

        addQuestion: (cid, q) => {
          if (!canEditQs(get(), cid)) return { ok: false, error: 'Only heads can change the join questions.' }
          const label = q.label.trim()
          if (label.length < 2) return { ok: false, error: 'Write the question first.' }
          const options = [...new Set(q.options.map((o) => o.trim()).filter(Boolean))].slice(0, 30)
          if ((q.kind === 'single' || q.kind === 'multi') && options.length < 2) return { ok: false, error: 'Give at least two options to choose from.' }
          set((s) => {
            const c = s.communities.find((x) => x.id === cid)!
            c.questions = [...(c.questions ?? []), { ...q, id: uid('q'), label: label.slice(0, 120), options: q.kind === 'single' || q.kind === 'multi' ? options : [], hint: q.hint?.trim() || undefined }]
          })
          pushQuestions(cid)
          return { ok: true }
        },
        updateQuestion: (cid, qid, patch) => set((s) => {
          if (!canEditQs(s, cid)) return
          const q = s.communities.find((x) => x.id === cid)?.questions?.find((x) => x.id === qid)
          if (!q) return
          if (patch.label !== undefined && patch.label.trim()) q.label = patch.label.trim().slice(0, 120)
          if (patch.required !== undefined) q.required = patch.required
          if (patch.hint !== undefined) q.hint = patch.hint.trim() || undefined
          if (patch.options) q.options = [...new Set(patch.options.map((o) => o.trim()).filter(Boolean))].slice(0, 30)
          pushQuestions(cid)
        }),
        deleteQuestion: (cid, qid) => set((s) => {
          if (!canEditQs(s, cid)) return
          const c = s.communities.find((x) => x.id === cid)!
          c.questions = (c.questions ?? []).filter((q) => q.id !== qid)
          pushQuestions(cid)
        }),
        moveQuestion: (cid, qid, dir) => set((s) => {
          if (!canEditQs(s, cid)) return
          const qs = s.communities.find((x) => x.id === cid)?.questions
          if (!qs) return
          const i = qs.findIndex((q) => q.id === qid), j = i + dir
          if (i < 0 || j < 0 || j >= qs.length) return
          ;[qs[i], qs[j]] = [qs[j]!, qs[i]!]
          pushQuestions(cid)
        }),
        saveMyAnswers: (cid, answers) => {
          const s0 = get()
          const c = s0.communities.find((x) => x.id === cid)
          if (!c || !membership(s0, cid, s0.meId)) return { ok: false, error: 'You are not in this community.' }
          const err = checkAnswers(c.questions ?? [], answers)
          if (err) return { ok: false, error: err }
          const clean = cleanAnswers(c.questions ?? [], answers)
          set((s) => { membership(s, cid, s.meId)!.answers = clean })
          run(supabase?.from('member_answers').update({ answers: clean, updated_at: new Date().toISOString() }).eq('community_id', cid).eq('user_id', s0.meId!), cid)
          return { ok: true }
        },

        openInvite: async (code) => {
          const k = code.trim().toUpperCase()
          if (!k) return { ok: false, message: 'Enter an invite code.' }
          if (REMOTE) {
            const { data, error } = await supabase.rpc('preview_invite', { invite: k })
            if (error) return { ok: false, message: friendly(error) }
            if (!data) return { ok: false, message: 'That invite has expired, been used up, or does not exist.' }
            const d = data as { community_id: ID; community: Record<string, unknown> }
            const { ingest } = await import('./sync')
            set((s) => { ingest(s, 'communities', d.community) })
            if (membership(get(), d.community_id, me())) return { ok: true, message: 'You are already in this community.', id: d.community_id }
            return { ok: true, message: '', id: d.community_id }
          }
          const inv = get().invites.find((x) => x.code === k && x.expiresAt > Date.now() && (x.maxUses == null || x.uses < x.maxUses))
          if (!inv) return { ok: false, message: 'That invite has expired, been used up, or does not exist.' }
          if (membership(get(), inv.communityId, me())) return { ok: true, message: 'You are already in this community.', id: inv.communityId }
          return { ok: true, message: '', id: inv.communityId }
        },
        createInvite: async (cid, days, maxUses) => {
          if (!can(get(), cid, me(), 'approve_members')) { toast('Only people who approve members can make invites.', 'bad'); return null }
          if (REMOTE) {
            const { data, error } = await supabase.rpc('create_invite', { cid, days, uses: maxUses })
            if (error) { toast(friendly(error), 'bad'); return null }
            const { data: rows } = await supabase.from('community_invites').select('*').eq('code', data as string)
            const { ingest } = await import('./sync')
            set((s) => { for (const r of rows ?? []) ingest(s, 'community_invites', r) })
            return data as string
          }
          const code = inviteCode() + inviteCode().slice(0, 2)
          set((s) => { s.invites.push({ code, communityId: cid, expiresAt: Date.now() + days * 86400000, maxUses, uses: 0, createdBy: s.meId! }) })
          return code
        },
        revokeInvite: (code) => set((s) => {
          const inv = s.invites.find((x) => x.code === code)
          if (!inv || !can(s, inv.communityId, s.meId, 'approve_members')) return
          s.invites = s.invites.filter((x) => x.code !== code)
          run(supabase?.from('community_invites').delete().eq('code', code), inv.communityId)
        }),

        leaveCommunity: (id) => {
          const s0 = get()
          const meId = s0.meId!
          if (isHead(s0, id, meId)) {
            const heads = s0.memberships.filter((m) => m.communityId === id && m.roleId === 'head')
            if (heads.length < 2) return { ok: false, error: 'You are the only head. Make someone else head before leaving.' }
          }
          set((s) => {
            s.memberships = s.memberships.filter((m) => !(m.communityId === id && m.userId === meId))
            if (s.communityId === id) { s.communityId = null; s.view = 'home'; s.channelId = null }
            if (s.call?.communityId === id) s.call = null
          })
          run(supabase?.rpc('leave_community', { cid: id }), id)
          return { ok: true }
        },

        updateCommunity: (id, patch) => {
          // review bug 16: the rule lives in the action too, not only in hidden buttons
          if (!can(get(), id, me(), 'edit_community')) { toast('You cannot edit this community.', 'bad'); return }
          if (patch.name !== undefined && patch.name.trim().length < 2) { toast('Give the community a name.', 'bad'); return }
          set((s) => { Object.assign(s.communities.find((c) => c.id === id)!, patch) })
          w.updateCommunity(id, patch)
        },

        setAlias: (cid, alias) =>
          set((s) => {
            const m = membership(s, cid, s.meId)
            if (m && alias.trim()) {
              m.alias = alias.trim().slice(0, 24)
              run(supabase?.from('memberships').update({ alias: m.alias }).eq('community_id', cid).eq('user_id', s.meId!), cid)
            }
          }),

        approveRequest: (reqId) =>
          set((s) => {
            const r = s.joinRequests.find((x) => x.id === reqId)
            if (!r || !can(s, r.communityId, s.meId, 'approve_members')) return
            const u = s.users.find((x) => x.id === r.userId)!
            if (!membership(s, r.communityId, r.userId)) s.memberships.push({ communityId: r.communityId, userId: r.userId, roleId: 'member', alias: u.nickname, domainIds: [], joinedAt: Date.now(), answers: r.answers ?? {} })
            s.joinRequests = s.joinRequests.filter((x) => x.id !== reqId)
            const c = s.communities.find((x) => x.id === r.communityId)!
            notify(s, r.userId, `You were accepted into ${c.name}`, { communityId: c.id, view: 'c:about' })
            run(supabase?.rpc('decide_request', { request_id: reqId, approve: true }), r.communityId)
          }),
        declineRequest: (reqId, reason = '') =>
          set((s) => {
            const r = s.joinRequests.find((x) => x.id === reqId)
            if (!r || !can(s, r.communityId, s.meId, 'approve_members')) return
            const c = s.communities.find((x) => x.id === r.communityId)!
            // the applicant is told, with the reason if one was given (review bug 7)
            if (REMOTE) s.joinRequests = s.joinRequests.filter((x) => x.id !== reqId)
            else { r.status = 'declined'; r.reason = reason.trim() }
            notify(s, r.userId, `Your request to join ${c.name} was not accepted${reason.trim() ? ': ' + reason.trim() : ''}`, { view: 'discover' })
            run(supabase?.rpc('decide_request', { request_id: reqId, approve: false, why: reason.trim() }), r.communityId)
          }),

        removeMember: (cid, userId) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'remove_members') || userId === s.meId) return
            const myRank = roleOf(s, cid, s.meId)!.rank
            const theirRank = roleOf(s, cid, userId)?.rank ?? 99
            if (theirRank <= myRank) return // can only remove people below you
            s.memberships = s.memberships.filter((m) => !(m.communityId === cid && m.userId === userId))
            for (const t of s.tasks) if (t.communityId === cid) t.assigneeIds = t.assigneeIds.filter((a) => a !== userId)
            run(supabase?.rpc('remove_member', { cid, target: userId }), cid)
          }),

        setRole: (cid, userId, roleId) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_roles')) return
            const m = membership(s, cid, userId)
            if (!m) return
            const myRank = roleOf(s, cid, s.meId)!.rank
            const c = s.communities.find((x) => x.id === cid)!
            const target = c.roles.find((r) => r.id === roleId)
            const current = c.roles.find((r) => r.id === m.roleId)
            if (!target || !current) return
            // only a head can create or demote heads; nobody can raise someone above themselves
            if (target.rank < myRank || (current.rank <= myRank && myRank !== 0)) return
            if (current.rank === 0 && target.rank !== 0) {
              const heads = s.memberships.filter((x) => x.communityId === cid && x.roleId === 'head')
              if (heads.length < 2) return // always keep one head
            }
            m.roleId = roleId
            notify(s, userId, `You are now ${target.name} in ${c.name}`, { communityId: cid, view: 'c:members' })
            run(supabase?.rpc('set_member_role', { cid, target: userId, new_role: roleId }), cid)
          }),

        togglePerm: (cid, roleId, perm) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_roles')) return
            const r = s.communities.find((c) => c.id === cid)!.roles.find((x) => x.id === roleId)
            if (!r || r.locked) return
            r.perms = r.perms.includes(perm) ? r.perms.filter((p) => p !== perm) : [...r.perms, perm]
            run(supabase?.from('roles').update({ perms: r.perms }).eq('community_id', cid).eq('id', roleId), cid)
          }),
        addRole: (cid, name, color) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_roles') || !name.trim()) return
            const c = s.communities.find((x) => x.id === cid)!
            const rank = Math.max(...c.roles.map((r) => r.rank)) // sits just above the lowest role
            for (const r of c.roles) if (r.rank >= rank) r.rank += 1
            const rid = 'r' + uid().replace(/-/g, '').slice(0, 12)
            c.roles.push({ id: rid, name: name.trim().slice(0, 24), color, rank, perms: ['start_calls'] })
            c.roles.sort((a, b) => a.rank - b.rank)
            run(supabase?.rpc('add_role', { cid, role_name: name.trim().slice(0, 24), role_color: color, role_id: rid }), cid)
          }),
        deleteRole: (cid, roleId) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_roles')) return
            const c = s.communities.find((x) => x.id === cid)!
            const r = c.roles.find((x) => x.id === roleId)
            if (!r || r.locked || roleId === 'member') return
            for (const m of s.memberships) if (m.communityId === cid && m.roleId === roleId) m.roleId = 'member'
            c.roles = c.roles.filter((x) => x.id !== roleId)
            run(supabase?.rpc('delete_role', { cid, rid: roleId }), cid)
          }),

        addChannel: (cid, name, kind, domainId = null) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_channels')) return
            const clean = kind === 'text' ? name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') : name.trim()
            if (!clean) return
            const id = uid(cid + '-ch')
            s.communities.find((c) => c.id === cid)!.channels.push({ id, name: clean.slice(0, 30), kind, domainId })
            if (kind === 'text') s.channelId = id
            run(supabase?.from('channels').insert({ id, community_id: cid, name: clean.slice(0, 30), kind, domain_id: domainId }), cid)
          }),
        deleteChannel: (cid, channelId) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_channels')) return
            const c = s.communities.find((x) => x.id === cid)!
            if (c.channels.filter((x) => x.kind === 'text').length <= 1 && c.channels.find((x) => x.id === channelId)?.kind === 'text') return
            c.channels = c.channels.filter((x) => x.id !== channelId)
            s.messages = s.messages.filter((m) => m.channelId !== channelId)
            if (s.channelId === channelId) s.channelId = c.channels.find((x) => x.kind === 'text')?.id ?? null
            if (s.call?.channelId === channelId) s.call = null
            run(supabase?.from('channels').delete().eq('id', channelId), cid)
          }),

        addTask: (p) => {
          const id = uid('t')
          set((s) => {
            const meId = s.meId!
            const assignees = can(s, p.communityId, meId, 'assign_tasks') ? p.assigneeIds ?? [] : [meId]
            s.tasks.unshift({
              id, communityId: p.communityId, title: p.title.trim().slice(0, 140), description: p.description?.trim() ?? '', status: p.status === 'doing' ? 'doing' : 'todo', priority: p.priority ?? 'medium',
              assigneeIds: assignees, createdBy: meId, due: p.due ?? null, labels: p.labels ?? [], checklist: [], comments: [], createdAt: Date.now(),
              domainId: p.domainId ?? null, points: clampPts(p.points ?? defaultPoints(p.priority ?? 'medium')), submissions: [],
            })
            const c = s.communities.find((x) => x.id === p.communityId)!
            if (!REMOTE) for (const a of assignees) if (a !== meId) notify(s, a, `${nm(s, meId, c.id)} assigned you "${p.title.trim()}" in ${c.name}`, { communityId: c.id, view: 'c:tasks', taskId: id })
          })
          w.addTask(get().tasks.find((t) => t.id === id)!)
          return id
        },
        updateTask: (id, patch) => {
          const s0 = get()
          const t0 = s0.tasks.find((x) => x.id === id)
          if (!t0) return { ok: false, error: 'Task not found' }
          const meId = s0.meId!
          const assignee = t0.assigneeIds.includes(meId)
          const full = t0.createdBy === meId || can(s0, t0.communityId, meId, 'manage_tasks')
          if (!assignee && !full) return { ok: false, error: 'You can only change your own tasks.' }
          // review bug 8: people doing a task move it between To do and In progress; the person who set it owns the rest
          if (!full) {
            const keys = Object.keys(patch).filter((k) => (patch as Record<string, unknown>)[k] !== undefined && k !== 'assigneeIds' && k !== 'points')
            if (keys.some((k) => k !== 'status')) return { ok: false, error: 'Only the person who set this task can change its details.' }
            if (patch.status && !(['todo', 'doing'].includes(patch.status) && ['todo', 'doing'].includes(t0.status))) {
              return { ok: false, error: patch.status === 'done' || patch.status === 'review' ? 'Hand in your work instead. The person who set the task marks it done.' : 'Only the person who set the task can reopen it.' }
            }
          }
          const before = [...t0.assigneeIds]
          set((s) => {
            const t = s.tasks.find((x) => x.id === id)!
            const p = { ...patch }
            if ((p.assigneeIds || p.points !== undefined) && !can(s, t.communityId, meId, 'assign_tasks')) { delete p.assigneeIds; delete p.points }
            if (p.points !== undefined) p.points = clampPts(p.points)
            if (p.title !== undefined) p.title = p.title.trim().slice(0, 140) || t.title
            if (p.labels) p.labels = [...new Set(p.labels.map((l) => l.trim()).filter(Boolean))].slice(0, 10)
            if (p.assigneeIds && !REMOTE) {
              const added = p.assigneeIds.filter((a) => !t.assigneeIds.includes(a))
              const c = s.communities.find((x) => x.id === t.communityId)!
              for (const a of added) if (a !== meId) notify(s, a, `${nm(s, meId, c.id)} assigned you "${t.title}" in ${c.name}`, { communityId: c.id, view: 'c:tasks', taskId: t.id })
            }
            const wasDone = t.status === 'done'
            const becameDone = p.status === 'done' && !wasDone
            Object.assign(t, p)
            if (!REMOTE) {
              if (becameDone) award(s, t, meId)
              // review bug 10: points follow the task. Reopened = taken back, edited while done = adjusted
              else if (wasDone && t.status !== 'done') s.awards = s.awards.filter((a) => a.taskId !== t.id)
              else if (t.status === 'done' && p.points !== undefined) for (const a of s.awards) if (a.taskId === t.id) a.points = t.points
            }
          })
          const t1 = get().tasks.find((x) => x.id === id)!
          if (patch.assigneeIds && can(s0, t0.communityId, meId, 'assign_tasks')) w.assignees(t1, before)
          if (full) w.task(t1)
          else if (patch.status) w.taskStatus(t1)
          return { ok: true }
        },
        submitTask: (taskId, note, files) => {
          const s0 = get()
          const t = s0.tasks.find((x) => x.id === taskId)
          if (!t) return { ok: false, error: 'Task not found' }
          if (!t.assigneeIds.includes(s0.meId!)) return { ok: false, error: 'Only people assigned to this task can submit work.' }
          if (t.status === 'done') return { ok: false, error: 'This task is already done.' }
          if (!note.trim() && files.length === 0) return { ok: false, error: 'Add a note or a file.' }
          if (files.some((f) => f.size > 10 * 1024 * 1024)) return { ok: false, error: 'Files can be up to 10 MB each.' }
          set((s) => {
            const tk = s.tasks.find((x) => x.id === taskId)!
            tk.submissions.push({ id: uid('sub'), userId: s.meId!, note: note.trim(), files, at: Date.now(), status: 'pending', feedback: '', reviewedBy: null })
            tk.status = 'review'
            const c = s.communities.find((x) => x.id === tk.communityId)!
            if (!REMOTE) {
              const reviewers = new Set([tk.createdBy, ...s.memberships.filter((m) => m.communityId === c.id && can(s, c.id, m.userId, 'manage_tasks')).map((m) => m.userId)])
              for (const r of reviewers) if (r !== s.meId) notify(s, r, `${nm(s, s.meId!, c.id)} submitted work on "${tk.title}"`, { communityId: c.id, view: 'c:tasks', taskId: tk.id })
            }
          })
          w.submitTask(taskId, t.communityId, note.trim(), files)
          return { ok: true }
        },
        reviewSubmission: (taskId, submissionId, approve, feedback) =>
          set((s) => {
            const t = s.tasks.find((x) => x.id === taskId)
            const sub = t?.submissions.find((x) => x.id === submissionId)
            if (!t || !sub || sub.status !== 'pending' || !canReview(s, t, s.meId)) return
            sub.status = approve ? 'approved' : 'changes'
            sub.feedback = feedback.trim()
            sub.reviewedBy = s.meId
            const c = s.communities.find((x) => x.id === t.communityId)!
            run(supabase?.rpc('review_submission', { submission: submissionId, approve, feedback: feedback.trim() }), t.communityId)
            if (approve) {
              const wasDone = t.status === 'done'
              t.status = 'done'
              if (!wasDone && !REMOTE) award(s, t, s.meId!)
            } else {
              t.status = 'doing'
              if (!REMOTE) notify(s, sub.userId, `Changes requested on "${t.title}"${sub.feedback ? ': ' + sub.feedback : ''}`, { communityId: c.id, view: 'c:tasks', taskId: t.id })
            }
          }),
        deleteTask: (id) =>
          set((s) => {
            const t = s.tasks.find((x) => x.id === id)
            if (!t) return
            if (t.createdBy !== s.meId && !can(s, t.communityId, s.meId, 'manage_tasks')) return
            s.tasks = s.tasks.filter((x) => x.id !== id)
            s.awards = s.awards.filter((a) => a.taskId !== id)
            run(supabase?.from('tasks').delete().eq('id', id), t.communityId)
          }),
        addChecklistItem: (taskId, text) => {
          set((s) => {
            const t = s.tasks.find((x) => x.id === taskId)
            if (t && text.trim() && t.checklist.length < 50) t.checklist.push({ id: uid('ck'), text: text.trim().slice(0, 200), done: false })
          })
          const t = get().tasks.find((x) => x.id === taskId)
          if (t) w.checklist(t)
        },
        toggleChecklistItem: (taskId, itemId) => {
          set((s) => {
            const i = s.tasks.find((x) => x.id === taskId)?.checklist.find((c) => c.id === itemId)
            if (i) i.done = !i.done
          })
          const t = get().tasks.find((x) => x.id === taskId)
          if (t) w.checklist(t)
        },
        removeChecklistItem: (taskId, itemId) => {
          set((s) => {
            const t = s.tasks.find((x) => x.id === taskId)
            if (t) t.checklist = t.checklist.filter((c) => c.id !== itemId)
          })
          const t = get().tasks.find((x) => x.id === taskId)
          if (t) w.checklist(t)
        },
        addTaskComment: (taskId, text) =>
          set((s) => {
            const t = s.tasks.find((x) => x.id === taskId)
            if (!t || !text.trim()) return
            const id = uid('tc')
            t.comments.push({ id, authorId: s.meId!, text: text.trim().slice(0, 2000), at: Date.now() })
            run(supabase?.from('task_comments').insert({ id, task_id: taskId, community_id: t.communityId, author_id: s.meId!, text: text.trim().slice(0, 2000) }), t.communityId)
          }),
        editTaskComment: (taskId, commentId, text) =>
          set((s) => {
            const c = s.tasks.find((x) => x.id === taskId)?.comments.find((x) => x.id === commentId)
            if (!c || c.authorId !== s.meId || !text.trim()) return
            c.text = text.trim().slice(0, 2000)
            c.edited = true
            run(supabase?.from('task_comments').update({ text: c.text }).eq('id', commentId))
          }),
        deleteTaskComment: (taskId, commentId) =>
          set((s) => {
            const t = s.tasks.find((x) => x.id === taskId)
            const c = t?.comments.find((x) => x.id === commentId)
            if (!t || !c || (c.authorId !== s.meId && !can(s, t.communityId, s.meId, 'manage_tasks'))) return
            t.comments = t.comments.filter((x) => x.id !== commentId)
            run(supabase?.from('task_comments').delete().eq('id', commentId), t.communityId)
          }),

        sendMessage: (channelId, text, extra) => {
          const files = (extra?.files ?? []).slice(0, 6)
          if (!text.trim() && !files.length && !extra?.sticker) return
          if (files.some((f) => f.size > 10 * 1024 * 1024)) { toast('Files can be up to 10 MB each.', 'bad'); return }
          const s0 = get()
          const meId = s0.meId!
          let c: Community | undefined
          if (!channelId.startsWith('dm:')) {
            c = s0.communities.find((x) => x.channels.some((ch) => ch.id === channelId))
            const ch = c?.channels.find((x) => x.id === channelId)
            if (!c || !membership(s0, c.id, meId)) return
            if (ch?.headsOnly && !can(s0, c.id, meId, 'post_announcements')) return
          }
          const body = text.trim().slice(0, 2000)
          const id = uid('m')
          set((s) => {
            s.messages.push({ id, channelId, authorId: meId, text: body, at: Date.now(), reactions: {}, files: files.length ? files : undefined, sticker: extra?.sticker })
            s.lastRead[channelId] = Date.now()
            if (REMOTE) return
            // offline demo: @mentions (a person, a role, a domain, or everyone) and DMs notify here; the server does it otherwise
            if (c) {
              const who = new Set<ID>()
              const members = s.memberships.filter((m) => m.communityId === c!.id)
              for (const [, kind, id] of body.matchAll(/<@(u|r|d|all):?([^>]*)>/g)) {
                if (kind === 'all' && !can(s, c.id, meId, 'post_announcements')) continue
                for (const m of members) {
                  if (kind === 'all' || (kind === 'u' && m.userId === id) || (kind === 'r' && m.roleId === id) || (kind === 'd' && m.domainIds.includes(id!))) who.add(m.userId)
                }
              }
              who.delete(meId)
              const ch = c.channels.find((x) => x.id === channelId)
              for (const u of who) notify(s, u, `${nm(s, meId, c.id)} mentioned you in #${ch?.name ?? 'chat'}`, { communityId: c.id, view: 'c:chat', channelId })
            } else {
              const other = channelId.slice(3).split(':').find((x) => x !== meId)
              const meU = s.users.find((u) => u.id === meId)
              if (other) notify(s, other, `${meU?.nickname ?? 'Someone'} sent you a message`, { view: 'friends', dm: meId })
            }
          })
          w.sendMessage(get().messages.find((m) => m.id === id)!, c?.id ?? null)
        },
        toggleReaction: (msgId, emoji) =>
          set((s) => {
            const m = s.messages.find((x) => x.id === msgId)
            if (!m || m.deleted) return
            const list = m.reactions[emoji] ?? []
            const meId = s.meId!
            const had = list.includes(meId)
            m.reactions[emoji] = had ? list.filter((x) => x !== meId) : [...list, meId]
            if (m.reactions[emoji]!.length === 0) delete m.reactions[emoji]
            run(had
              ? supabase?.from('message_reactions').delete().eq('message_id', msgId).eq('user_id', meId).eq('emoji', emoji)
              : supabase?.from('message_reactions').insert({ message_id: msgId, user_id: meId, emoji }))
          }),
        deleteMessage: (msgId) =>
          set((s) => {
            const m = s.messages.find((x) => x.id === msgId)
            if (!m || m.deleted) return
            const c = s.communities.find((x) => x.channels.some((ch) => ch.id === m.channelId))
            // the sender, or someone who moderates the chat (review bug 6); it stays as "deleted"
            if (m.authorId !== s.meId && !(c && can(s, c.id, s.meId, 'moderate_chat'))) return
            m.deleted = true
            m.deletedBy = s.meId
            m.text = ''
            m.files = undefined
            m.sticker = undefined
            m.reactions = {}
            run(supabase?.rpc('delete_message', { mid: msgId }), c?.id)
          }),
        editMessage: (msgId, text) =>
          set((s) => {
            const m = s.messages.find((x) => x.id === msgId)
            if (!m || m.deleted || m.authorId !== s.meId || !text.trim()) return
            m.text = text.trim().slice(0, 2000)
            m.edited = true
            run(supabase?.from('messages').update({ text: m.text }).eq('id', msgId))
          }),
        markChatRead: (key) => {
          if (REMOTE) { if ((get().unread[key] ?? 0) > 0 || !get().lastRead[key]) { set((s) => { s.lastRead[key] = Date.now() }); void markRead(key) } return }
          set((s) => { s.lastRead[key] = Date.now(); s.unread[key] = 0 })
        },

        addPost: (cid, text, kind, poll, images) => {
          const imgs = (images ?? []).slice(0, 4)
          const s0 = get()
          if ((!text.trim() && !imgs.length) || !membership(s0, cid, s0.meId)) return
          if (kind === 'announcement' && !can(s0, cid, s0.meId, 'post_announcements')) kind = 'post'
          const opts = (poll ?? []).map((o) => o.trim()).filter(Boolean).slice(0, 8)
          const id = uid('p')
          set((s) => {
            s.posts.unshift({
              id, communityId: cid, authorId: s.meId!, kind, text: text.trim().slice(0, 5000), at: Date.now(), likes: [], comments: [], pinned: false, images: imgs.length ? imgs : undefined,
              poll: opts.length >= 2 ? { options: opts.map((t) => ({ id: uid('o'), text: t, votes: [] })) } : undefined,
              reads: kind === 'announcement' ? [] : undefined,
            })
            if (!REMOTE && kind === 'announcement') {
              const c = s.communities.find((x) => x.id === cid)!
              for (const m of s.memberships.filter((m) => m.communityId === cid && m.userId !== s.meId)) notify(s, m.userId, `New announcement in ${c.name}: ${text.trim().slice(0, 100)}`, { communityId: cid, view: 'c:posts', postId: id })
            }
          })
          w.addPost(get().posts.find((p) => p.id === id)!)
        },
        toggleLike: (postId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (!p) return
            const meId = s.meId!
            const had = p.likes.includes(meId)
            p.likes = had ? p.likes.filter((x) => x !== meId) : [...p.likes, meId]
            run(had
              ? supabase?.from('post_likes').delete().eq('post_id', postId).eq('user_id', meId)
              : supabase?.from('post_likes').insert({ post_id: postId, user_id: meId, community_id: p.communityId }))
          }),
        addComment: (postId, text) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (!p || !text.trim()) return
            const id = uid('pc')
            p.comments.push({ id, authorId: s.meId!, text: text.trim().slice(0, 1000), at: Date.now() })
            run(supabase?.from('post_comments').insert({ id, post_id: postId, community_id: p.communityId, author_id: s.meId!, text: text.trim().slice(0, 1000) }), p.communityId)
          }),
        togglePin: (postId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (p && can(s, p.communityId, s.meId, 'pin_posts')) {
              p.pinned = !p.pinned
              run(supabase?.from('posts').update({ pinned: p.pinned }).eq('id', postId), p.communityId)
            }
          }),
        deletePost: (postId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (p && (p.authorId === s.meId || can(s, p.communityId, s.meId, 'pin_posts'))) {
              s.posts = s.posts.filter((x) => x.id !== postId)
              run(supabase?.from('posts').delete().eq('id', postId), p.communityId)
            }
          }),
        vote: (postId, optionId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (!p?.poll) return
            const meId = s.meId!
            const already = p.poll.options.find((o) => o.id === optionId)?.votes.includes(meId)
            const hadAny = p.poll.options.some((o) => o.votes.includes(meId))
            for (const o of p.poll.options) o.votes = o.votes.filter((v) => v !== meId)
            if (!already) p.poll.options.find((o) => o.id === optionId)?.votes.push(meId)
            run(already
              ? supabase?.from('poll_votes').delete().eq('post_id', postId).eq('user_id', meId)
              : hadAny
                ? supabase?.from('poll_votes').update({ option_id: optionId }).eq('post_id', postId).eq('user_id', meId)
                : supabase?.from('poll_votes').insert({ post_id: postId, user_id: meId, option_id: optionId, community_id: p.communityId }))
          }),
        readPost: (postId, ack = false) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            const meId = s.meId!
            if (!p || p.kind !== 'announcement' || p.authorId === meId) return
            const mine = p.reads?.find((r) => r.userId === meId)
            if (mine && (mine.ack || !ack)) return
            p.reads = (p.reads ?? []).filter((r) => r.userId !== meId)
            p.reads.push({ userId: meId, at: Date.now(), ack })
            // insert-or-ignore first (a receipt may already exist from another tab), then confirm
            const row = { post_id: postId, user_id: meId, community_id: p.communityId, acknowledged: false }
            runAsync(async () => {
              if (!mine) { const { error } = await supabase.from('post_reads').upsert(row, { onConflict: 'post_id,user_id', ignoreDuplicates: true }); if (error) throw error }
              if (ack) { const { error } = await supabase.from('post_reads').update({ acknowledged: true }).eq('post_id', postId).eq('user_id', meId); if (error) throw error }
            }, p.communityId)
          }),

        addDoc: (p) => {
          const s0 = get()
          if (!membership(s0, p.communityId, s0.meId)) return
          if (p.kind === 'file' && p.size > 10 * 1024 * 1024) { toast('Files can be up to 10 MB each.', 'bad'); return }
          const id = uid('d')
          set((s) => { s.docs.unshift({ ...p, id, at: Date.now(), uploadedBy: s.meId! }) })
          w.addDoc({ ...p, id })
        },
        updateNote: (id, content, name) =>
          set((s) => {
            const d = s.docs.find((x) => x.id === id)
            if (!d || d.kind !== 'note') return
            if (d.uploadedBy !== s.meId && !can(s, d.communityId, s.meId, 'manage_docs')) return
            d.content = content.slice(0, 100000)
            d.size = d.content.length
            if (name?.trim()) d.name = name.trim().slice(0, 120)
            d.at = Date.now()
            run(supabase?.from('docs').update({ content: d.content, name: d.name }).eq('id', id), d.communityId)
          }),
        deleteDoc: (id) =>
          set((s) => {
            const d = s.docs.find((x) => x.id === id)
            if (d && (d.uploadedBy === s.meId || can(s, d.communityId, s.meId, 'manage_docs'))) {
              s.docs = s.docs.filter((x) => x.id !== id)
              run(supabase?.from('docs').delete().eq('id', id), d.communityId)
              if (REMOTE && d.content.startsWith('sb:')) void supabase.storage.from('club-files').remove([d.content.slice(3)])
            }
          }),
        addFolder: (cid, name) =>
          set((s) => {
            const c = s.communities.find((x) => x.id === cid)
            if (c && name.trim() && can(s, cid, s.meId, 'manage_docs') && !c.folders.includes(name.trim())) {
              c.folders.push(name.trim().slice(0, 30))
              run(supabase?.rpc('add_folder', { cid, folder: name.trim().slice(0, 30) }), cid)
            }
          }),

        addEvent: (p) =>
          set((s) => {
            if (!can(s, p.communityId, s.meId, 'manage_events') || !p.title.trim()) return
            const id = uid('e')
            s.events.push({ ...p, title: p.title.trim().slice(0, 120), id, going: [s.meId!], attended: [], createdBy: s.meId!, checkinCode: REMOTE ? undefined : inviteCode() })
            s.events.sort((a, b) => a.start - b.start)
            if (!REMOTE) {
              const c = s.communities.find((x) => x.id === p.communityId)!
              for (const m of s.memberships.filter((m) => m.communityId === c.id && m.userId !== s.meId)) notify(s, m.userId, `New event in ${c.name}: ${p.title.trim()}`, { communityId: c.id, view: 'c:events', eventId: id })
            }
            runAsync(async () => {
              const { error } = await supabase.from('events').insert({ id, community_id: p.communityId, title: p.title.trim().slice(0, 120), description: p.description, starts_at: w.iso(p.start), ends_at: w.iso(p.end ?? null), place: p.place, capacity: p.capacity ?? null })
              if (error) throw error
              const { data } = await supabase.from('event_secrets').select('*').eq('event_id', id)
              const { ingest } = await import('./sync')
              set((st) => { for (const r of data ?? []) ingest(st, 'event_secrets', r) })
            }, p.communityId)
          }),
        updateEvent: (eventId, patch) =>
          set((s) => {
            const e = s.events.find((x) => x.id === eventId)
            if (!e || !can(s, e.communityId, s.meId, 'manage_events')) return
            Object.assign(e, patch)
            run(supabase?.from('events').update({ title: e.title, description: e.description, starts_at: w.iso(e.start), ends_at: w.iso(e.end ?? null), place: e.place, capacity: e.capacity ?? null }).eq('id', eventId), e.communityId)
          }),
        toggleGoing: (eventId) => {
          const e0 = get().events.find((x) => x.id === eventId)
          if (!e0) return { ok: false, error: 'Event not found' }
          const meId = get().meId!
          const going = e0.going.includes(meId)
          if (!going && e0.capacity && e0.going.length >= e0.capacity) return { ok: false, error: 'This event is full.' }
          set((s) => {
            const e = s.events.find((x) => x.id === eventId)!
            e.going = going ? e.going.filter((x) => x !== meId) : [...e.going, meId]
          })
          run(going
            ? supabase?.from('event_rsvps').delete().eq('event_id', eventId).eq('user_id', meId)
            : supabase?.from('event_rsvps').insert({ event_id: eventId, user_id: meId, community_id: e0.communityId }), e0.communityId)
          return { ok: true }
        },
        deleteEvent: (eventId) =>
          set((s) => {
            const e = s.events.find((x) => x.id === eventId)
            if (e && can(s, e.communityId, s.meId, 'manage_events')) {
              s.events = s.events.filter((x) => x.id !== eventId)
              run(supabase?.from('events').delete().eq('id', eventId), e.communityId)
            }
          }),
        checkIn: async (eventId, code) => {
          const e = get().events.find((x) => x.id === eventId)
          if (!e) return { ok: false, error: 'Event not found' }
          if (REMOTE) {
            const { error } = await supabase.rpc('check_in', { event: eventId, code: code.trim() })
            if (error) return { ok: false, error: friendly(error) }
          } else if (code.trim().toUpperCase() !== e.checkinCode) return { ok: false, error: 'That check-in code is not right.' }
          set((s) => {
            const ev = s.events.find((x) => x.id === eventId)!
            const meId = s.meId!
            if (!ev.going.includes(meId)) ev.going.push(meId)
            if (!(ev.attended ?? []).includes(meId)) ev.attended = [...(ev.attended ?? []), meId]
          })
          return { ok: true }
        },
        setAttended: (eventId, userId, attended) =>
          set((s) => {
            const e = s.events.find((x) => x.id === eventId)
            if (!e || !can(s, e.communityId, s.meId, 'manage_events') || !e.going.includes(userId)) return
            e.attended = (e.attended ?? []).filter((x) => x !== userId)
            if (attended) e.attended.push(userId)
            run(supabase?.from('event_rsvps').update({ attended_at: attended ? new Date().toISOString() : null }).eq('event_id', eventId).eq('user_id', userId), e.communityId)
          }),

        joinCall: (communityId, channelId) =>
          set((s) => {
            if (!can(s, communityId, s.meId, 'start_calls') && !membership(s, communityId, s.meId)) return
            s.call = { communityId, channelId, muted: false, deafened: false, camera: false, sharing: false, since: Date.now() }
          }),
        leaveCall: () => set((s) => { s.call = null }),
        toggleCall: (k) =>
          set((s) => {
            if (!s.call) return
            s.call[k] = !s.call[k]
            if (k === 'deafened' && s.call.deafened) s.call.muted = true
          }),

        sendFriendRequest: (nickname) => {
          const q = nickname.trim().replace(/^@/, '').toLowerCase()
          const u = get().users.find((x) => x.nickname.toLowerCase() === q)
          if (!u) {
            if (REMOTE) {
              void supabase.rpc('find_person', { nick: q }).then(async ({ data }) => {
                const hit = (data as { id: ID }[] | null)?.[0]
                if (!hit) return toast('Nobody has that nickname.', 'bad')
                const { loadPeople } = await import('./sync')
                await loadPeople([hit.id])
                const r = get().sendFriendRequestTo(hit.id)
                toast(r.ok ? 'Friend request sent' : r.error, r.ok ? 'ok' : 'bad')
              })
              return { ok: true }
            }
            return { ok: false, error: 'Nobody has that nickname.' }
          }
          return get().sendFriendRequestTo(u.id)
        },
        sendFriendRequestTo: (userId) => {
          const s0 = get()
          const meId = s0.meId!
          if (userId === meId) return { ok: false, error: 'That is you.' }
          if (areFriends(s0, meId, userId)) return { ok: false, error: 'You are already friends.' }
          const incoming = s0.friendRequests.find((r) => r.from === userId && r.to === meId)
          if (incoming) { get().acceptFriend(incoming.id); return { ok: true } }
          if (s0.friendRequests.some((r) => r.from === meId && r.to === userId)) return { ok: false, error: 'Request already sent.' }
          const id = uid('fr')
          set((s) => {
            s.friendRequests.push({ id, from: meId, to: userId, at: Date.now() })
            const meU = s.users.find((x) => x.id === meId)!
            if (!REMOTE) notify(s, userId, `${meU.nickname} sent you a friend request`, { view: 'friends' })
          })
          run(supabase?.from('friend_requests').insert({ id, from_id: meId, to_id: userId }))
          return { ok: true }
        },
        acceptFriend: (reqId) =>
          set((s) => {
            const r = s.friendRequests.find((x) => x.id === reqId)
            if (!r || r.to !== s.meId) return
            const [a, b] = [r.from, r.to].sort() as [ID, ID]
            s.friends.push([a, b])
            s.friendRequests = s.friendRequests.filter((x) => x.id !== reqId)
            run(supabase?.rpc('accept_friend', { request: reqId }))
          }),
        declineFriend: (reqId) =>
          set((s) => {
            const r = s.friendRequests.find((x) => x.id === reqId)
            if (r && (r.to === s.meId || r.from === s.meId)) {
              s.friendRequests = s.friendRequests.filter((x) => x.id !== reqId)
              run(supabase?.from('friend_requests').delete().eq('id', reqId))
            }
          }),
        removeFriend: (userId) =>
          set((s) => {
            const a = s.meId!
            s.friends = s.friends.filter(([x, y]) => !((x === a && y === userId) || (x === userId && y === a)))
            const [lo, hi] = [a, userId].sort() as [ID, ID]
            run(supabase?.from('friendships').delete().eq('user_a', lo).eq('user_b', hi))
          }),

        markAllRead: () => set((s) => {
          for (const n of s.notices) if (n.userId === s.meId) n.read = true
          run(supabase?.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', s.meId!).is('read_at', null))
        }),
        readNotice: (id) => set((s) => {
          const n = s.notices.find((x) => x.id === id)
          if (n && !n.read) { n.read = true; run(supabase?.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)) }
        }),
        clearNotices: () => set((s) => {
          s.notices = s.notices.filter((n) => n.userId !== s.meId || !n.read)
          run(supabase?.from('notifications').delete().eq('user_id', s.meId!).not('read_at', 'is', null))
        }),
      }
    }),
    {
      name: STORAGE_KEY,
      version: 5,
      // offline demo only: older saved data has a different shape, so start fresh from the sample data
      migrate: () => ({ ...makeSeed(), ...initialUI, ...initialExtra() }) as unknown as Store,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => {
        // with a server nothing is kept in the browser: Supabase keeps the session, the server keeps the data
        if (REMOTE) return {} as Store
        // functions, the live call and the server-only inbox are not saved
        const { call: _call, inbox: _inbox, ready: _ready, ...rest } = s
        return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as unknown as Store
      },
    },
  ),
)

/* ---------- convenience hooks ---------- */
export const useMe = () => useStore((s) => s.users.find((u) => u.id === s.meId) ?? null)
export const useCommunity = () => useStore((s) => s.communities.find((c) => c.id === s.communityId) ?? null)
export const useCan = (perm: Perm, cid?: ID | null) =>
  useStore((s) => can(s, cid === undefined ? s.communityId : cid, s.meId, perm))

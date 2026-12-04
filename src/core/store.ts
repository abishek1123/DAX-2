import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { defaultRoles } from './perms'
import { checkAnswers, cleanAnswers, defaultQuestions } from './questions'
import { makeSeed, noVerification, type SeedState } from './seed'
import type {
  Answers, JoinQuestion,
  ChannelKind, ClubEvent, Community, CommunityKind, Doc, FileRef, ID, JoinPolicy, Perm, Post, Priority, Screen, Task, TaskStatus, User, View,
} from './types'
import { emailOk, hashPass, inviteCode, nickOk, uid } from './util'

/* ---------- storage that never throws (private mode, blocked storage) ---------- */
const mem = new Map<string, string>()
const safeStorage: StateStorage = {
  getItem: (k) => {
    try { return localStorage.getItem(k) } catch { return mem.get(k) ?? null }
  },
  setItem: (k, v) => {
    try { localStorage.setItem(k, v) } catch { mem.set(k, v) }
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
}

type Result = { ok: true } | { ok: false; error: string }
export interface VerifyInput { institution: string; officialName: string; contact: string; note: string }

export interface Store extends SeedState, UIState {
  call: CallState | null
  // nav
  go: (view: View, communityId?: ID | null) => void
  openChannel: (channelId: ID) => void
  openDM: (otherId: ID) => void
  // auth
  login: (idOrEmail: string, pass: string) => Promise<Result>
  register: (p: { name: string; nickname: string; email: string; pass: string }) => Promise<Result>
  finishOnboarding: (p: { interests: string[]; languages: string[]; bio: string }) => void
  setDomain: (domainId: ID | null) => void
  dismissWelcome: () => void
  logout: () => void
  resetDemo: () => void
  updateProfile: (patch: Partial<Pick<User, 'name' | 'nickname' | 'bio' | 'privacy' | 'interests' | 'hue' | 'languages' | 'age' | 'gender' | 'college' | 'year'>>) => Result
  // communities
  createCommunity: (p: { name: string; kind: CommunityKind; tagline: string; tags: string[]; color: string; joinPolicy: JoinPolicy; verify?: VerifyInput | null }) => ID
  requestVerification: (cid: ID, v: VerifyInput) => Result
  reviewVerification: (cid: ID, approve: boolean, reason?: string) => void
  addDomain: (cid: ID, name: string, color: string, description: string) => Result
  deleteDomain: (cid: ID, domainId: ID) => void
  toggleDomainMembership: (cid: ID, domainId: ID) => void
  joinCommunity: (id: ID, note?: string, answers?: Answers) => 'joined' | 'requested' | 'already' | 'incomplete'
  addQuestion: (cid: ID, q: Omit<JoinQuestion, 'id'>) => { ok: true } | { ok: false; error: string }
  updateQuestion: (cid: ID, qid: ID, patch: Partial<Omit<JoinQuestion, 'id'>>) => void
  deleteQuestion: (cid: ID, qid: ID) => void
  moveQuestion: (cid: ID, qid: ID, dir: -1 | 1) => void
  saveMyAnswers: (cid: ID, answers: Answers) => { ok: true } | { ok: false; error: string }
  joinByCode: (code: string) => { ok: boolean; message: string; id?: ID }
  leaveCommunity: (id: ID) => Result
  updateCommunity: (id: ID, patch: Partial<{ name: string; tagline: string; description: string; color: string; joinPolicy: JoinPolicy; tags: string[]; avatar: string | null; wallpaper: string | null }>) => void
  regenerateInvite: (id: ID) => void
  setAlias: (cid: ID, alias: string) => void
  approveRequest: (reqId: ID) => void
  declineRequest: (reqId: ID) => void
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
  addTaskComment: (taskId: ID, text: string) => void
  // chat
  sendMessage: (channelId: ID, text: string, extra?: { files?: FileRef[]; sticker?: string }) => void
  toggleReaction: (msgId: ID, emoji: string) => void
  deleteMessage: (msgId: ID) => void
  // posts
  addPost: (cid: ID, text: string, kind: Post['kind'], poll?: string[], images?: string[]) => void
  toggleLike: (postId: ID) => void
  addComment: (postId: ID, text: string) => void
  togglePin: (postId: ID) => void
  deletePost: (postId: ID) => void
  vote: (postId: ID, optionId: ID) => void
  // docs
  addDoc: (p: Omit<Doc, 'id' | 'at' | 'uploadedBy'>) => void
  updateNote: (id: ID, content: string, name?: string) => void
  deleteDoc: (id: ID) => void
  addFolder: (cid: ID, name: string) => void
  // events
  addEvent: (p: Omit<ClubEvent, 'id' | 'going' | 'createdBy'>) => void
  toggleGoing: (eventId: ID) => void
  deleteEvent: (eventId: ID) => void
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
}

const initialUI: UIState = { screen: 'login', meId: null, view: 'home', communityId: null, channelId: null, domainId: null, welcomeDismissed: false }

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

export const pointsOf = (s: SeedState, userId: ID, cid?: ID | null) =>
  s.awards.reduce((n, a) => (a.userId === userId && (!cid || a.communityId === cid) ? n + a.points : n), 0)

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
  let showReal = viewer === target || u.privacy === 'everyone'
  if (!showReal && viewer && u.privacy === 'friends' && areFriends(s, viewer, target)) showReal = true
  if (!showReal && viewer && cid && isHead(s, cid, viewer)) showReal = true
  return { display, real: showReal ? u.name : null, nickname: u.nickname }
}

export const dmKey = (a: ID, b: ID) => 'dm:' + [a, b].sort().join(':')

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
      const notify = (s: SeedState, userId: ID, text: string, link?: { communityId?: ID; view?: string }) => {
        if (userId === get().meId && !link) return
        s.notices.unshift({ id: uid('n'), userId, text, at: Date.now(), read: false, link })
      }
      const me = () => get().meId
      const nm = (s: SeedState, userId: ID, cid?: ID) => nameFor(s, null, userId, cid).display

      return {
        ...makeSeed(),
        ...initialUI,
        call: null,

        go: (view, communityId) =>
          set((s) => {
            s.view = view
            if (communityId !== undefined && communityId !== s.communityId) { s.communityId = communityId; s.domainId = null }
            if (view.startsWith('c:') && s.communityId) {
              const c = s.communities.find((x) => x.id === s.communityId)
              const cur = c?.channels.find((ch) => ch.id === s.channelId)
              if (view === 'c:chat' && (!cur || cur.kind !== 'text')) s.channelId = c?.channels.find((ch) => ch.kind === 'text')?.id ?? null
            }
          }),
        openChannel: (channelId) => set((s) => { s.channelId = channelId }),
        openDM: (otherId) =>
          set((s) => {
            s.view = 'friends'
            s.communityId = null
            s.channelId = dmKey(s.meId!, otherId)
          }),

        login: async (idOrEmail, pass) => {
          const q = idOrEmail.trim().toLowerCase()
          if (!q || !pass) return { ok: false, error: 'Enter your nickname or email and your password.' }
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

        register: async ({ name, nickname, email, pass }) => {
          name = name.trim(); nickname = nickname.trim(); email = email.trim().toLowerCase()
          if (name.length < 2) return { ok: false, error: 'Please enter your name.' }
          if (!nickOk(nickname)) return { ok: false, error: 'Nickname: 3 to 20 letters, numbers, dots or underscores.' }
          if (!emailOk(email)) return { ok: false, error: 'That email does not look right.' }
          if (pass.length < 8) return { ok: false, error: 'Password needs at least 8 characters.' }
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

        finishOnboarding: (p) => {
          set((s) => {
            const u = s.users.find((x) => x.id === s.meId)
            if (u) Object.assign(u, p)
            s.screen = 'app'
            s.view = 'home'
            s.communityId = null
            s.welcomeDismissed = false
          })
        },
        setDomain: (domainId) => set((s) => { s.domainId = domainId }),
        dismissWelcome: () => set((s) => { s.welcomeDismissed = true }),

        logout: () => set((s) => { Object.assign(s, initialUI); s.call = null }),

        resetDemo: () => set((s) => { Object.assign(s, makeSeed(), initialUI); s.call = null }),

        updateProfile: (patch) => {
          const id = me()
          if (!id) return { ok: false, error: 'Not signed in' }
          if (patch.nickname !== undefined) {
            if (!nickOk(patch.nickname)) return { ok: false, error: 'Nickname: 3 to 20 letters, numbers, dots or underscores.' }
            if (get().users.some((u) => u.id !== id && u.nickname.toLowerCase() === patch.nickname!.toLowerCase())) return { ok: false, error: 'That nickname is taken.' }
          }
          if (patch.name !== undefined && patch.name.trim().length < 2) return { ok: false, error: 'Please enter your name.' }
          set((s) => { Object.assign(s.users.find((u) => u.id === id)!, patch) })
          return { ok: true }
        },

        createCommunity: (p) => {
          const id = uid('c')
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
          set((s) => { s.communities.find((x) => x.id === cid)!.domains.push({ id: uid('dm'), name: n.slice(0, 24), color, description: description.trim().slice(0, 120) }) })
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
          }),
        toggleDomainMembership: (cid, domainId) =>
          set((s) => {
            const m = membership(s, cid, s.meId)
            if (!m) return
            m.domainIds = m.domainIds.includes(domainId) ? m.domainIds.filter((x) => x !== domainId) : [...m.domainIds, domainId]
          }),

        joinCommunity: (id, note = '', answers = {}) => {
          const s0 = get()
          const meId = s0.meId!
          if (membership(s0, id, meId)) return 'already'
          const c = s0.communities.find((x) => x.id === id)
          if (!c) return 'already'
          const qs = c.questions ?? []
          if (checkAnswers(qs, answers)) return 'incomplete'
          const a = cleanAnswers(qs, answers)
          if (c.joinPolicy === 'open') {
            set((s) => {
              const u = s.users.find((x) => x.id === meId)!
              s.memberships.push({ communityId: id, userId: meId, roleId: 'member', alias: u.nickname, domainIds: [], joinedAt: Date.now(), answers: a })
            })
            return 'joined'
          }
          if (s0.joinRequests.some((r) => r.communityId === id && r.userId === meId)) return 'requested'
          set((s) => {
            s.joinRequests.push({ id: uid('jr'), communityId: id, userId: meId, note: note.trim().slice(0, 300), at: Date.now(), answers: a })
            const u = s.users.find((x) => x.id === meId)!
            for (const m of s.memberships.filter((m) => m.communityId === id)) {
              if (can(s, id, m.userId, 'approve_members')) notify(s, m.userId, `${u.nickname} asked to join ${c.name}`, { communityId: id, view: 'c:members' })
            }
          })
          return 'requested'
        },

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
        }),
        deleteQuestion: (cid, qid) => set((s) => {
          if (!canEditQs(s, cid)) return
          const c = s.communities.find((x) => x.id === cid)!
          c.questions = (c.questions ?? []).filter((q) => q.id !== qid)
        }),
        moveQuestion: (cid, qid, dir) => set((s) => {
          if (!canEditQs(s, cid)) return
          const qs = s.communities.find((x) => x.id === cid)?.questions
          if (!qs) return
          const i = qs.findIndex((q) => q.id === qid), j = i + dir
          if (i < 0 || j < 0 || j >= qs.length) return
          ;[qs[i], qs[j]] = [qs[j]!, qs[i]!]
        }),
        saveMyAnswers: (cid, answers) => {
          const s0 = get()
          const c = s0.communities.find((x) => x.id === cid)
          if (!c || !membership(s0, cid, s0.meId)) return { ok: false, error: 'You are not in this community.' }
          const err = checkAnswers(c.questions ?? [], answers)
          if (err) return { ok: false, error: err }
          set((s) => { membership(s, cid, s.meId)!.answers = cleanAnswers(c.questions ?? [], answers) })
          return { ok: true }
        },

        joinByCode: (code) => {
          const c = get().communities.find((x) => x.inviteCode.toLowerCase() === code.trim().toLowerCase())
          if (!c) return { ok: false, message: 'No community has that invite code.' }
          if (membership(get(), c.id, me())) return { ok: true, message: `You are already in ${c.name}.`, id: c.id }
          // an invite code skips approval
          set((s) => {
            const u = s.users.find((x) => x.id === s.meId)!
            s.memberships.push({ communityId: c.id, userId: s.meId!, roleId: 'member', alias: u.nickname, domainIds: [], joinedAt: Date.now() })
            s.joinRequests = s.joinRequests.filter((r) => !(r.communityId === c.id && r.userId === s.meId))
          })
          return { ok: true, message: `You joined ${c.name}.`, id: c.id }
        },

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
          return { ok: true }
        },

        updateCommunity: (id, patch) => set((s) => { Object.assign(s.communities.find((c) => c.id === id)!, patch) }),
        regenerateInvite: (id) => set((s) => { s.communities.find((c) => c.id === id)!.inviteCode = inviteCode() }),

        setAlias: (cid, alias) =>
          set((s) => {
            const m = membership(s, cid, s.meId)
            if (m && alias.trim()) m.alias = alias.trim().slice(0, 24)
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
          }),
        declineRequest: (reqId) =>
          set((s) => {
            const r = s.joinRequests.find((x) => x.id === reqId)
            if (!r || !can(s, r.communityId, s.meId, 'approve_members')) return
            s.joinRequests = s.joinRequests.filter((x) => x.id !== reqId)
          }),

        removeMember: (cid, userId) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'remove_members') || userId === s.meId) return
            const myRank = roleOf(s, cid, s.meId)!.rank
            const theirRank = roleOf(s, cid, userId)?.rank ?? 99
            if (theirRank <= myRank) return // can only remove people below you
            s.memberships = s.memberships.filter((m) => !(m.communityId === cid && m.userId === userId))
            for (const t of s.tasks) if (t.communityId === cid) t.assigneeIds = t.assigneeIds.filter((a) => a !== userId)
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
          }),

        togglePerm: (cid, roleId, perm) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_roles')) return
            const r = s.communities.find((c) => c.id === cid)!.roles.find((x) => x.id === roleId)
            if (!r || r.locked) return
            r.perms = r.perms.includes(perm) ? r.perms.filter((p) => p !== perm) : [...r.perms, perm]
          }),
        addRole: (cid, name, color) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_roles') || !name.trim()) return
            const c = s.communities.find((x) => x.id === cid)!
            const rank = Math.max(...c.roles.map((r) => r.rank)) // sits just above the lowest role
            for (const r of c.roles) if (r.rank >= rank) r.rank += 1
            c.roles.push({ id: uid('r'), name: name.trim().slice(0, 24), color, rank, perms: ['start_calls'] })
            c.roles.sort((a, b) => a.rank - b.rank)
          }),
        deleteRole: (cid, roleId) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_roles')) return
            const c = s.communities.find((x) => x.id === cid)!
            const r = c.roles.find((x) => x.id === roleId)
            if (!r || r.locked || roleId === 'member') return
            for (const m of s.memberships) if (m.communityId === cid && m.roleId === roleId) m.roleId = 'member'
            c.roles = c.roles.filter((x) => x.id !== roleId)
          }),

        addChannel: (cid, name, kind, domainId = null) =>
          set((s) => {
            if (!can(s, cid, s.meId, 'manage_channels')) return
            const clean = kind === 'text' ? name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') : name.trim()
            if (!clean) return
            const id = uid(cid + '-ch')
            s.communities.find((c) => c.id === cid)!.channels.push({ id, name: clean.slice(0, 30), kind, domainId })
            if (kind === 'text') s.channelId = id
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
          }),

        addTask: (p) => {
          const id = uid('t')
          set((s) => {
            const meId = s.meId!
            const assignees = can(s, p.communityId, meId, 'assign_tasks') ? p.assigneeIds ?? [] : [meId]
            s.tasks.unshift({
              id, communityId: p.communityId, title: p.title.trim(), description: p.description?.trim() ?? '', status: p.status ?? 'todo', priority: p.priority ?? 'medium',
              assigneeIds: assignees, createdBy: meId, due: p.due ?? null, labels: p.labels ?? [], checklist: [], comments: [], createdAt: Date.now(),
              domainId: p.domainId ?? null, points: clampPts(p.points ?? defaultPoints(p.priority ?? 'medium')), submissions: [],
            })
            const c = s.communities.find((x) => x.id === p.communityId)!
            for (const a of assignees) if (a !== meId) notify(s, a, `${nm(s, meId, c.id)} assigned you "${p.title.trim()}" in ${c.name}`, { communityId: c.id, view: 'c:tasks' })
          })
          return id
        },
        updateTask: (id, patch) => {
          const s0 = get()
          const t0 = s0.tasks.find((x) => x.id === id)
          if (!t0) return { ok: false, error: 'Task not found' }
          const meId = s0.meId!
          const mine = t0.assigneeIds.includes(meId) || t0.createdBy === meId
          const manage = can(s0, t0.communityId, meId, 'manage_tasks')
          if (!mine && !manage) return { ok: false, error: 'You can only change your own tasks.' }
          if (patch.status === 'done' && t0.status !== 'done' && !canReview(s0, t0, meId)) return { ok: false, error: 'Submit your work instead. The person who set the task marks it done.' }
          if (patch.status && patch.status !== 'done' && t0.status === 'done' && !canReview(s0, t0, meId)) return { ok: false, error: 'Only the person who set the task can reopen it.' }
          set((s) => {
            const t = s.tasks.find((x) => x.id === id)!
            const p = { ...patch }
            if ((p.assigneeIds || p.points !== undefined) && !can(s, t.communityId, meId, 'assign_tasks')) { delete p.assigneeIds; delete p.points }
            if (p.points !== undefined) p.points = clampPts(p.points)
            if (p.assigneeIds) {
              const added = p.assigneeIds.filter((a) => !t.assigneeIds.includes(a))
              const c = s.communities.find((x) => x.id === t.communityId)!
              for (const a of added) if (a !== meId) notify(s, a, `${nm(s, meId, c.id)} assigned you "${t.title}" in ${c.name}`, { communityId: c.id, view: 'c:tasks' })
            }
            const becameDone = p.status === 'done' && t.status !== 'done'
            Object.assign(t, p)
            if (becameDone) award(s, t, meId)
          })
          return { ok: true }
        },
        submitTask: (taskId, note, files) => {
          const s0 = get()
          const t = s0.tasks.find((x) => x.id === taskId)
          if (!t) return { ok: false, error: 'Task not found' }
          if (!t.assigneeIds.includes(s0.meId!)) return { ok: false, error: 'Only people assigned to this task can submit work.' }
          if (t.status === 'done') return { ok: false, error: 'This task is already done.' }
          if (!note.trim() && files.length === 0) return { ok: false, error: 'Add a note or a file.' }
          set((s) => {
            const tk = s.tasks.find((x) => x.id === taskId)!
            tk.submissions.push({ id: uid('sub'), userId: s.meId!, note: note.trim(), files, at: Date.now(), status: 'pending', feedback: '', reviewedBy: null })
            tk.status = 'review'
            const c = s.communities.find((x) => x.id === tk.communityId)!
            const reviewers = new Set([tk.createdBy, ...s.memberships.filter((m) => m.communityId === c.id && can(s, c.id, m.userId, 'manage_tasks')).map((m) => m.userId)])
            for (const r of reviewers) if (r !== s.meId) notify(s, r, `${nm(s, s.meId!, c.id)} submitted work on "${tk.title}"`, { communityId: c.id, view: 'c:tasks' })
          })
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
            if (approve) {
              const wasDone = t.status === 'done'
              t.status = 'done'
              if (!wasDone) award(s, t, s.meId!)
            } else {
              t.status = 'doing'
              notify(s, sub.userId, `Changes requested on "${t.title}"${sub.feedback ? ': ' + sub.feedback : ''}`, { communityId: c.id, view: 'c:tasks' })
            }
          }),
        deleteTask: (id) =>
          set((s) => {
            const t = s.tasks.find((x) => x.id === id)
            if (!t) return
            if (t.createdBy !== s.meId && !can(s, t.communityId, s.meId, 'manage_tasks')) return
            s.tasks = s.tasks.filter((x) => x.id !== id)
          }),
        addChecklistItem: (taskId, text) =>
          set((s) => {
            const t = s.tasks.find((x) => x.id === taskId)
            if (t && text.trim()) t.checklist.push({ id: uid('ck'), text: text.trim(), done: false })
          }),
        toggleChecklistItem: (taskId, itemId) =>
          set((s) => {
            const i = s.tasks.find((x) => x.id === taskId)?.checklist.find((c) => c.id === itemId)
            if (i) i.done = !i.done
          }),
        addTaskComment: (taskId, text) =>
          set((s) => {
            const t = s.tasks.find((x) => x.id === taskId)
            if (t && text.trim()) t.comments.push({ id: uid('tc'), authorId: s.meId!, text: text.trim(), at: Date.now() })
          }),

        sendMessage: (channelId, text, extra) =>
          set((s) => {
            const files = (extra?.files ?? []).slice(0, 6)
            if (!text.trim() && !files.length && !extra?.sticker) return
            const meId = s.meId!
            let c: Community | undefined
            if (!channelId.startsWith('dm:')) {
              c = s.communities.find((x) => x.channels.some((ch) => ch.id === channelId))
              const ch = c?.channels.find((x) => x.id === channelId)
              if (!c || !membership(s, c.id, meId)) return
              if (ch?.headsOnly && !can(s, c.id, meId, 'post_announcements')) return
            }
            const body = text.trim().slice(0, 2000)
            s.messages.push({ id: uid('m'), channelId, authorId: meId, text: body, at: Date.now(), reactions: {}, files: files.length ? files : undefined, sticker: extra?.sticker })
            // @mentions: a person, a role, a domain, or everyone
            if (c) {
              const who = new Set<ID>()
              const members = s.memberships.filter((m) => m.communityId === c!.id)
              for (const [, kind, id] of body.matchAll(/<@(u|r|d|all):?([^>]*)>/g)) {
                for (const m of members) {
                  if (kind === 'all' || (kind === 'u' && m.userId === id) || (kind === 'r' && m.roleId === id) || (kind === 'd' && m.domainIds.includes(id!))) who.add(m.userId)
                }
              }
              who.delete(meId)
              const ch = c.channels.find((x) => x.id === channelId)
              for (const u of who) notify(s, u, `${nm(s, meId, c.id)} mentioned you in #${ch?.name ?? 'chat'}`, { communityId: c.id, view: 'c:chat' })
            }
          }),
        toggleReaction: (msgId, emoji) =>
          set((s) => {
            const m = s.messages.find((x) => x.id === msgId)
            if (!m) return
            const list = m.reactions[emoji] ?? []
            const meId = s.meId!
            m.reactions[emoji] = list.includes(meId) ? list.filter((x) => x !== meId) : [...list, meId]
            if (m.reactions[emoji]!.length === 0) delete m.reactions[emoji]
          }),
        deleteMessage: (msgId) =>
          set((s) => {
            const m = s.messages.find((x) => x.id === msgId)
            if (!m) return
            const c = s.communities.find((x) => x.channels.some((ch) => ch.id === m.channelId))
            // only the sender can delete, and the message stays as "deleted"
            if (m.authorId !== s.meId) return
            void c
            m.deleted = true
            m.text = ''
            m.files = undefined
            m.sticker = undefined
            m.reactions = {}
          }),

        addPost: (cid, text, kind, poll, images) =>
          set((s) => {
            const imgs = (images ?? []).slice(0, 4)
            if ((!text.trim() && !imgs.length) || !membership(s, cid, s.meId)) return
            if (kind === 'announcement' && !can(s, cid, s.meId, 'post_announcements')) kind = 'post'
            const opts = (poll ?? []).map((o) => o.trim()).filter(Boolean)
            s.posts.unshift({
              id: uid('p'), communityId: cid, authorId: s.meId!, kind, text: text.trim(), at: Date.now(), likes: [], comments: [], pinned: false, images: imgs.length ? imgs : undefined,
              poll: opts.length >= 2 ? { options: opts.map((t) => ({ id: uid('o'), text: t, votes: [] })) } : undefined,
            })
          }),
        toggleLike: (postId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (!p) return
            const meId = s.meId!
            p.likes = p.likes.includes(meId) ? p.likes.filter((x) => x !== meId) : [...p.likes, meId]
          }),
        addComment: (postId, text) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (p && text.trim()) p.comments.push({ id: uid('pc'), authorId: s.meId!, text: text.trim(), at: Date.now() })
          }),
        togglePin: (postId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (p && can(s, p.communityId, s.meId, 'pin_posts')) p.pinned = !p.pinned
          }),
        deletePost: (postId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (p && (p.authorId === s.meId || can(s, p.communityId, s.meId, 'pin_posts'))) s.posts = s.posts.filter((x) => x.id !== postId)
          }),
        vote: (postId, optionId) =>
          set((s) => {
            const p = s.posts.find((x) => x.id === postId)
            if (!p?.poll) return
            const meId = s.meId!
            const already = p.poll.options.find((o) => o.id === optionId)?.votes.includes(meId)
            for (const o of p.poll.options) o.votes = o.votes.filter((v) => v !== meId)
            if (!already) p.poll.options.find((o) => o.id === optionId)?.votes.push(meId)
          }),

        addDoc: (p) =>
          set((s) => {
            if (!membership(s, p.communityId, s.meId)) return
            s.docs.unshift({ ...p, id: uid('d'), at: Date.now(), uploadedBy: s.meId! })
          }),
        updateNote: (id, content, name) =>
          set((s) => {
            const d = s.docs.find((x) => x.id === id)
            if (!d || d.kind !== 'note') return
            if (d.uploadedBy !== s.meId && !can(s, d.communityId, s.meId, 'manage_docs')) return
            d.content = content
            d.size = content.length
            if (name?.trim()) d.name = name.trim()
            d.at = Date.now()
          }),
        deleteDoc: (id) =>
          set((s) => {
            const d = s.docs.find((x) => x.id === id)
            if (d && (d.uploadedBy === s.meId || can(s, d.communityId, s.meId, 'manage_docs'))) s.docs = s.docs.filter((x) => x.id !== id)
          }),
        addFolder: (cid, name) =>
          set((s) => {
            const c = s.communities.find((x) => x.id === cid)
            if (c && name.trim() && can(s, cid, s.meId, 'manage_docs') && !c.folders.includes(name.trim())) c.folders.push(name.trim().slice(0, 30))
          }),

        addEvent: (p) =>
          set((s) => {
            if (!can(s, p.communityId, s.meId, 'manage_events') || !p.title.trim()) return
            s.events.push({ ...p, title: p.title.trim(), id: uid('e'), going: [s.meId!], createdBy: s.meId! })
          }),
        toggleGoing: (eventId) =>
          set((s) => {
            const e = s.events.find((x) => x.id === eventId)
            if (!e) return
            const meId = s.meId!
            e.going = e.going.includes(meId) ? e.going.filter((x) => x !== meId) : [...e.going, meId]
          }),
        deleteEvent: (eventId) =>
          set((s) => {
            const e = s.events.find((x) => x.id === eventId)
            if (e && can(s, e.communityId, s.meId, 'manage_events')) s.events = s.events.filter((x) => x.id !== eventId)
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
          if (!u) return { ok: false, error: 'Nobody has that nickname.' }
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
          set((s) => {
            s.friendRequests.push({ id: uid('fr'), from: meId, to: userId, at: Date.now() })
            const meU = s.users.find((x) => x.id === meId)!
            notify(s, userId, `${meU.nickname} sent you a friend request`, { view: 'friends' })
          })
          return { ok: true }
        },
        acceptFriend: (reqId) =>
          set((s) => {
            const r = s.friendRequests.find((x) => x.id === reqId)
            if (!r || r.to !== s.meId) return
            s.friends.push([r.from, r.to])
            s.friendRequests = s.friendRequests.filter((x) => x.id !== reqId)
          }),
        declineFriend: (reqId) =>
          set((s) => {
            const r = s.friendRequests.find((x) => x.id === reqId)
            if (r && (r.to === s.meId || r.from === s.meId)) s.friendRequests = s.friendRequests.filter((x) => x.id !== reqId)
          }),
        removeFriend: (userId) =>
          set((s) => {
            const a = s.meId!
            s.friends = s.friends.filter(([x, y]) => !((x === a && y === userId) || (x === userId && y === a)))
          }),

        markAllRead: () => set((s) => { for (const n of s.notices) if (n.userId === s.meId) n.read = true }),
        readNotice: (id) => set((s) => { const n = s.notices.find((x) => x.id === id); if (n) n.read = true }),
      }
    }),
    {
      name: STORAGE_KEY,
      version: 4,
      // older saved data lacks domains, points and verification, so start fresh from the sample data
      migrate: () => ({ ...makeSeed(), ...initialUI }) as unknown as Store,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => {
        // functions and the live call are not saved
        const { call: _call, ...rest } = s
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

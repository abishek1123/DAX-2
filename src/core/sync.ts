/**
 * The bridge between the store and Supabase.
 *
 * The store stays the single place the UI reads from. In REMOTE mode:
 *  - loaders fetch only what a screen needs (my clubs at start, one club when opened, 50 messages at a time),
 *  - every row that arrives (from a query or a live update) goes through ingest(), so both paths share one mapping,
 *  - store actions update the screen straight away and then call `w.*` here to write to the database;
 *    the server is the authority (RLS + RPCs) and a refusal shows a toast and reloads that club.
 */
import { REMOTE, friendly, supabase } from './backend'
import type { Community, FileRef, ID, Invite, Message, Notice, Post, Task, User } from './types'
import { useStore, type Store } from './store'
import { toast } from '../shared/ui'
import type { RealtimeChannel } from '@supabase/supabase-js'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>
type S = Store

const ms = (t: string | null | undefined) => (t ? Date.parse(t) : 0)
const iso = (n: number | null | undefined) => (n ? new Date(n).toISOString() : null)
const upsert = <T extends { id: string }>(list: T[], item: T) => {
  const i = list.findIndex((x) => x.id === item.id)
  if (i < 0) list.push(item)
  else list[i] = item
}
const set = (fn: (s: S) => void) => useStore.setState(fn as never)

/* ------------------------------------------------------------------ */
/* Mapping rows into the store                                          */
/* ------------------------------------------------------------------ */
export function ingest(s: S, table: string, r: Row) {
  switch (table) {
    case 'people':
    case 'profiles': {
      const prev = s.users.find((u) => u.id === r.id)
      const u: User = {
        id: r.id, name: r.name ?? '', nickname: r.nickname, email: prev?.email ?? '', pass: '', isAdmin: r.is_admin ?? prev?.isAdmin,
        hue: r.hue ?? 200, bio: r.bio ?? '', interests: r.interests ?? [], privacy: r.privacy ?? prev?.privacy ?? 'friends',
        languages: r.languages ?? [], age: null, gender: '', college: '', year: '', createdAt: ms(r.created_at),
      }
      upsert(s.users, u)
      return
    }
    case 'communities': {
      const prev = s.communities.find((c) => c.id === r.id)
      const c: Community = {
        id: r.id, name: r.name, kind: r.kind, tagline: r.tagline, description: r.description, tags: r.tags ?? [], color: r.color,
        joinPolicy: r.join_policy, inviteCode: '', listed: r.listed, emailDomain: r.email_domain, memberCount: r.member_count,
        roles: prev?.roles ?? [], channels: prev?.channels ?? [], domains: prev?.domains ?? [], folders: r.folders ?? ['General'],
        questions: r.questions ?? [], avatar: r.avatar, wallpaper: r.wallpaper, createdBy: r.created_by, createdAt: ms(r.created_at),
        verification: {
          ...(prev?.verification ?? { officialName: '', contact: '', note: '', requestedAt: null, reviewedAt: null, reason: '' }),
          status: r.verify_status, institution: r.verify_institution || prev?.verification.institution || '',
        },
      }
      upsert(s.communities, c)
      return
    }
    case 'community_verifications': {
      const c = s.communities.find((x) => x.id === r.community_id)
      if (c) c.verification = { status: r.status, institution: r.institution, officialName: r.official_name, contact: r.contact, note: r.note, requestedAt: ms(r.requested_at), reviewedAt: r.reviewed_at ? ms(r.reviewed_at) : null, reason: r.reason }
      return
    }
    case 'roles': {
      const c = s.communities.find((x) => x.id === r.community_id)
      if (!c) return
      upsert(c.roles, { id: r.id, name: r.name, color: r.color, rank: r.rank, perms: r.perms, locked: r.locked })
      c.roles.sort((a, b) => a.rank - b.rank)
      return
    }
    case 'channels': {
      const c = s.communities.find((x) => x.id === r.community_id)
      if (!c) return
      upsert(c.channels, { id: r.id, name: r.name, kind: r.kind, topic: r.topic, headsOnly: r.heads_only, domainId: r.domain_id })
      return
    }
    case 'domains': {
      const c = s.communities.find((x) => x.id === r.community_id)
      if (c) upsert(c.domains, { id: r.id, name: r.name, color: r.color, description: r.description })
      return
    }
    case 'memberships': {
      const i = s.memberships.findIndex((m) => m.communityId === r.community_id && m.userId === r.user_id)
      const m = { communityId: r.community_id, userId: r.user_id, roleId: r.role_id, alias: r.alias, domainIds: r.domain_ids ?? [], joinedAt: ms(r.joined_at), points: r.points ?? 0, answers: i >= 0 ? s.memberships[i]!.answers : undefined }
      if (i < 0) s.memberships.push(m)
      else s.memberships[i] = m
      return
    }
    case 'member_answers': {
      const m = s.memberships.find((x) => x.communityId === r.community_id && x.userId === r.user_id)
      if (m) m.answers = r.answers
      return
    }
    case 'join_requests':
      upsert(s.joinRequests, { id: r.id, communityId: r.community_id, userId: r.user_id, note: r.note, at: ms(r.created_at), answers: r.answers, status: r.status, reason: r.reason })
      return
    case 'community_invites': {
      const inv: Invite = { code: r.code, communityId: r.community_id, expiresAt: ms(r.expires_at), maxUses: r.max_uses, uses: r.uses, createdBy: r.created_by }
      const i = s.invites.findIndex((x) => x.code === inv.code)
      if (i < 0) s.invites.push(inv)
      else s.invites[i] = inv
      return
    }
    case 'messages': {
      const prev = s.messages.find((m) => m.id === r.id)
      const m: Message = {
        id: r.id, channelId: r.channel_id ?? `dm:${r.dm_a}:${r.dm_b}`, authorId: r.author_id, text: r.text, at: ms(r.created_at),
        reactions: prev?.reactions ?? {}, edited: !!r.edited_at, deleted: !!r.deleted_at, deletedBy: r.deleted_by,
        files: r.files?.length ? r.files : undefined, sticker: r.sticker ?? undefined,
      }
      if (m.deleted) m.reactions = {}
      upsert(s.messages, m)
      return
    }
    case 'message_reactions': {
      const m = s.messages.find((x) => x.id === r.message_id)
      if (!m) return
      const list = m.reactions[r.emoji] ?? []
      if (!list.includes(r.user_id)) m.reactions[r.emoji] = [...list, r.user_id]
      return
    }
    case 'tasks': {
      const prev = s.tasks.find((t) => t.id === r.id)
      const t: Task = {
        id: r.id, communityId: r.community_id, title: r.title, description: r.description, status: r.status, priority: r.priority,
        assigneeIds: prev?.assigneeIds ?? [], createdBy: r.created_by, due: r.due, labels: r.labels ?? [], checklist: r.checklist ?? [],
        comments: prev?.comments ?? [], domainId: r.domain_id, points: r.points, submissions: prev?.submissions ?? [], createdAt: ms(r.created_at),
      }
      upsert(s.tasks, t)
      return
    }
    case 'task_assignees': {
      const t = s.tasks.find((x) => x.id === r.task_id)
      if (t && !t.assigneeIds.includes(r.user_id)) t.assigneeIds.push(r.user_id)
      return
    }
    case 'task_comments': {
      const t = s.tasks.find((x) => x.id === r.task_id)
      if (t) { upsert(t.comments, { id: r.id, authorId: r.author_id, text: r.text, at: ms(r.created_at), edited: !!r.edited_at }); t.comments.sort((a, b) => a.at - b.at) }
      return
    }
    case 'submissions': {
      const t = s.tasks.find((x) => x.id === r.task_id)
      if (t) { upsert(t.submissions, { id: r.id, userId: r.user_id, note: r.note, files: r.files ?? [], at: ms(r.created_at), status: r.status, feedback: r.feedback, reviewedBy: r.reviewed_by }); t.submissions.sort((a, b) => a.at - b.at) }
      return
    }
    case 'awards':
      upsert(s.awards, { id: r.id, userId: r.user_id, communityId: r.community_id, taskId: r.task_id, points: r.points, at: ms(r.created_at) })
      return
    case 'posts': {
      const prev = s.posts.find((p) => p.id === r.id)
      const p: Post = {
        id: r.id, communityId: r.community_id, authorId: r.author_id, kind: r.kind, text: r.text, at: ms(r.created_at),
        likes: prev?.likes ?? [], comments: prev?.comments ?? [], pinned: r.pinned, images: r.images?.length ? r.images : undefined,
        poll: r.poll ? { options: (r.poll as { id: string; text: string }[]).map((o) => ({ ...o, votes: prev?.poll?.options.find((x) => x.id === o.id)?.votes ?? [] })) } : undefined,
        edited: !!r.edited_at, reads: prev?.reads, readCount: r.read_count,
      }
      upsert(s.posts, p)
      s.posts.sort((a, b) => b.at - a.at)
      return
    }
    case 'post_likes': {
      const p = s.posts.find((x) => x.id === r.post_id)
      if (p && !p.likes.includes(r.user_id)) p.likes.push(r.user_id)
      return
    }
    case 'post_comments': {
      const p = s.posts.find((x) => x.id === r.post_id)
      if (p) { upsert(p.comments, { id: r.id, authorId: r.author_id, text: r.text, at: ms(r.created_at) }); p.comments.sort((a, b) => a.at - b.at) }
      return
    }
    case 'poll_votes': {
      const p = s.posts.find((x) => x.id === r.post_id)
      if (!p?.poll) return
      for (const o of p.poll.options) o.votes = o.votes.filter((v) => v !== r.user_id)
      p.poll.options.find((o) => o.id === r.option_id)?.votes.push(r.user_id)
      return
    }
    case 'post_reads': {
      const p = s.posts.find((x) => x.id === r.post_id)
      if (!p) return
      p.reads = (p.reads ?? []).filter((x) => x.userId !== r.user_id)
      p.reads.push({ userId: r.user_id, at: ms(r.read_at), ack: r.acknowledged })
      return
    }
    case 'events': {
      const prev = s.events.find((e) => e.id === r.id)
      upsert(s.events, {
        id: r.id, communityId: r.community_id, title: r.title, description: r.description, start: ms(r.starts_at), end: r.ends_at ? ms(r.ends_at) : null,
        place: r.place, capacity: r.capacity, going: prev?.going ?? [], attended: prev?.attended ?? [], checkinCode: prev?.checkinCode, createdBy: r.created_by,
      })
      return
    }
    case 'event_secrets': {
      const e = s.events.find((x) => x.id === r.event_id)
      if (e) e.checkinCode = r.checkin_code
      return
    }
    case 'event_rsvps': {
      const e = s.events.find((x) => x.id === r.event_id)
      if (!e) return
      if (!e.going.includes(r.user_id)) e.going.push(r.user_id)
      e.attended = (e.attended ?? []).filter((x) => x !== r.user_id)
      if (r.attended_at) e.attended.push(r.user_id)
      return
    }
    case 'docs':
      upsert(s.docs, {
        id: r.id, communityId: r.community_id, name: r.name, folder: r.folder, kind: r.kind, mime: r.mime, size: r.size,
        content: r.kind === 'file' ? 'sb:' + r.path : r.content, uploadedBy: r.uploaded_by, domainId: r.domain_id, at: ms(r.updated_at),
      })
      s.docs.sort((a, b) => b.at - a.at)
      return
    case 'notifications': {
      const n: Notice = { id: r.id, userId: r.user_id, text: r.text, at: ms(r.created_at), read: !!r.read_at, kind: r.kind, link: r.link }
      upsert(s.notices, n)
      s.notices.sort((a, b) => b.at - a.at)
      return
    }
    case 'friend_requests':
      upsert(s.friendRequests, { id: r.id, from: r.from_id, to: r.to_id, at: ms(r.created_at) })
      return
    case 'friendships':
      if (!s.friends.some(([a, b]) => a === r.user_a && b === r.user_b)) s.friends.push([r.user_a, r.user_b])
      return
  }
}

export function drop(s: S, table: string, r: Row) {
  switch (table) {
    case 'communities': s.communities = s.communities.filter((c) => c.id !== r.id); return
    case 'roles': { const c = s.communities.find((x) => x.id === r.community_id); if (c) c.roles = c.roles.filter((x) => x.id !== r.id); return }
    case 'channels': { const c = s.communities.find((x) => x.id === r.community_id); if (c) c.channels = c.channels.filter((x) => x.id !== r.id); return }
    case 'domains': { const c = s.communities.find((x) => x.id === r.community_id); if (c) c.domains = c.domains.filter((x) => x.id !== r.id); return }
    case 'memberships':
      s.memberships = s.memberships.filter((m) => !(m.communityId === r.community_id && m.userId === r.user_id))
      if (r.user_id === s.meId) {
        // removed or left: forget the club's private data
        const cid = r.community_id
        s.tasks = s.tasks.filter((t) => t.communityId !== cid); s.posts = s.posts.filter((p) => p.communityId !== cid)
        s.events = s.events.filter((e) => e.communityId !== cid); s.docs = s.docs.filter((d) => d.communityId !== cid)
        const ch = new Set(s.communities.find((c) => c.id === cid)?.channels.map((x) => x.id))
        s.messages = s.messages.filter((m) => !ch.has(m.channelId))
        if (s.communityId === cid) { s.communityId = null; s.view = 'home' }
        unsubscribe(cid)
      }
      return
    case 'join_requests': s.joinRequests = s.joinRequests.filter((x) => x.id !== r.id); return
    case 'community_invites': s.invites = s.invites.filter((x) => x.code !== r.code); return
    case 'messages': s.messages = s.messages.filter((m) => m.id !== r.id); return
    case 'message_reactions': {
      const m = s.messages.find((x) => x.id === r.message_id)
      if (!m) return
      const list = (m.reactions[r.emoji] ?? []).filter((x) => x !== r.user_id)
      if (list.length) m.reactions[r.emoji] = list
      else delete m.reactions[r.emoji]
      return
    }
    case 'tasks': s.tasks = s.tasks.filter((t) => t.id !== r.id); return
    case 'task_assignees': { const t = s.tasks.find((x) => x.id === r.task_id); if (t) t.assigneeIds = t.assigneeIds.filter((x) => x !== r.user_id); return }
    case 'task_comments': { const t = s.tasks.find((x) => x.id === r.task_id); if (t) t.comments = t.comments.filter((x) => x.id !== r.id); return }
    case 'posts': s.posts = s.posts.filter((p) => p.id !== r.id); return
    case 'post_likes': { const p = s.posts.find((x) => x.id === r.post_id); if (p) p.likes = p.likes.filter((x) => x !== r.user_id); return }
    case 'post_comments': { const p = s.posts.find((x) => x.id === r.post_id); if (p) p.comments = p.comments.filter((x) => x.id !== r.id); return }
    case 'poll_votes': { const p = s.posts.find((x) => x.id === r.post_id); if (p?.poll) for (const o of p.poll.options) o.votes = o.votes.filter((v) => v !== r.user_id); return }
    case 'events': s.events = s.events.filter((e) => e.id !== r.id); return
    case 'event_rsvps': { const e = s.events.find((x) => x.id === r.event_id); if (e) { e.going = e.going.filter((x) => x !== r.user_id); e.attended = (e.attended ?? []).filter((x) => x !== r.user_id) } return }
    case 'docs': s.docs = s.docs.filter((d) => d.id !== r.id); return
    case 'notifications': s.notices = s.notices.filter((n) => n.id !== r.id); return
    case 'friend_requests': s.friendRequests = s.friendRequests.filter((x) => x.id !== r.id); return
    case 'friendships': s.friends = s.friends.filter(([a, b]) => !(a === r.user_a && b === r.user_b)); return
  }
}

const put = (table: string, rows: Row[] | null | undefined) => { if (rows?.length) set((s) => { for (const r of rows) ingest(s, table, r) }) }

/* ------------------------------------------------------------------ */
/* Loading                                                              */
/* ------------------------------------------------------------------ */
async function q<T = Row[]>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return (data ?? ([] as unknown as T)) as T
}

/** One row or null (q() turns a missing result into [], which is wrong for single rows). */
async function q1(p: PromiseLike<{ data: Row | null; error: unknown }>): Promise<Row | null> {
  const { data, error } = await p
  if (error) throw error
  return data ?? null
}

/** Load public cards for people we don't have yet. */
export async function loadPeople(ids: ID[]) {
  const have = new Set(useStore.getState().users.map((u) => u.id))
  const need = [...new Set(ids)].filter((id) => id && !have.has(id))
  for (let i = 0; i < need.length; i += 400) put('people', await q(supabase.rpc('people', { ids: need.slice(i, i + 400) })))
}

let booting: Promise<void> | null = null
/** Everything the app needs right after sign-in. Safe to call twice: the second call joins the first. */
export function bootstrap(): Promise<void> {
  // errors are shown here, once, and never thrown: callers only need to await it
  booting ??= doBootstrap()
    .catch((e) => {
      toast(friendly(e), 'bad')
      useStore.setState({ screen: 'login' })
    })
    .finally(() => { booting = null })
  return booting
}
async function doBootstrap() {
  const me = (await supabase.auth.getUser()).data.user
  if (!me) return
  let profile = await q1(supabase.from('profiles').select('*').eq('id', me.id).maybeSingle())
  if (!profile) {
    // an account made before the database was set up has no profile yet: create it, then read it
    const { error } = await supabase.rpc('ensure_profile')
    if (error) throw new Error('Your account has no profile and the database is missing the repair step. Run dax-fix-profiles.sql in the Supabase SQL Editor, then sign in again.')
    profile = await q1(supabase.from('profiles').select('*').eq('id', me.id).maybeSingle())
    if (!profile) throw new Error('Your profile could not be created. Try signing in again in a minute.')
  }
  set((s) => {
    ingest(s, 'profiles', profile)
    const u = s.users.find((x) => x.id === me.id)
    if (u) u.email = me.email ?? ''
    s.meId = me.id
    s.screen = profile.onboarded ? 'app' : 'onboarding'
  })
  const mine = await q(supabase.from('memberships').select('*').eq('user_id', me.id))
  const cids = mine.map((m) => m.community_id as string)
  const [comms, roles, chans, doms, myTasksIdx, events, notes, fr, fs, reqs] = await Promise.all([
    cids.length ? q(supabase.from('communities').select('*').in('id', cids)) : [],
    cids.length ? q(supabase.from('roles').select('*').in('community_id', cids)) : [],
    cids.length ? q(supabase.from('channels').select('*').in('community_id', cids).order('position')) : [],
    cids.length ? q(supabase.from('domains').select('*').in('community_id', cids)) : [],
    q(supabase.from('task_assignees').select('task_id').eq('user_id', me.id).limit(300)),
    cids.length ? q(supabase.from('events').select('*').in('community_id', cids).gte('starts_at', new Date(Date.now() - 86400000).toISOString()).order('starts_at').limit(60)) : [],
    q(supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(60)),
    q(supabase.from('friend_requests').select('*')),
    q(supabase.from('friendships').select('*')),
    q(supabase.from('join_requests').select('*').eq('user_id', me.id)),
  ])
  put('communities', comms); put('roles', roles); put('channels', chans); put('domains', doms); put('memberships', mine)
  put('events', events); put('notifications', notes); put('friend_requests', fr); put('friendships', fs); put('join_requests', reqs)
  if (events.length) put('event_rsvps', await q(supabase.from('event_rsvps').select('*').in('event_id', events.map((e) => e.id))))
  // my tasks across all clubs
  const tids = myTasksIdx.map((x) => x.task_id)
  if (tids.length) {
    put('tasks', await q(supabase.from('tasks').select('*').in('id', tids)))
    put('task_assignees', await q(supabase.from('task_assignees').select('*').in('task_id', tids)))
  }
  const people = [...fr.flatMap((r) => [r.from_id, r.to_id]), ...fs.flatMap((r) => [r.user_a, r.user_b]), ...comms.map((c) => c.created_by)]
  await loadPeople(people)
  await Promise.all([refreshUnread(), refreshInbox()])
  for (const cid of cids.slice(0, 30)) subscribe(cid)
  subscribeUser(me.id)
  set((s) => { s.ready = true })
}

const loadedClubs = new Set<ID>()
/** Load one club's working data the first time it is opened (and again after a reload request). */
export async function loadCommunity(cid: ID, force = false) {
  if (!REMOTE || (!force && loadedClubs.has(cid))) return
  if (booting) await booting // a deep link can arrive before my memberships are known
  const st = useStore.getState()
  if (!st.memberships.some((m) => m.communityId === cid && m.userId === st.meId)) return
  if (!force && loadedClubs.has(cid)) return
  loadedClubs.add(cid)
  try {
    const since = new Date(Date.now() - 60 * 86400000).toISOString()
    const [comm, roles, chans, doms, members, posts, tasks, events, docs, verif] = await Promise.all([
      q1(supabase.from('communities').select('*').eq('id', cid).maybeSingle()),
      q(supabase.from('roles').select('*').eq('community_id', cid)),
      q(supabase.from('channels').select('*').eq('community_id', cid).order('position')),
      q(supabase.from('domains').select('*').eq('community_id', cid)),
      q(supabase.from('memberships').select('*').eq('community_id', cid).order('points', { ascending: false }).limit(2000)),
      q(supabase.from('posts').select('*').eq('community_id', cid).order('created_at', { ascending: false }).limit(30)),
      q(supabase.from('tasks').select('*').eq('community_id', cid).or(`status.neq.done,updated_at.gte.${since}`).order('created_at', { ascending: false }).limit(400)),
      q(supabase.from('events').select('*').eq('community_id', cid).gte('starts_at', since).order('starts_at').limit(100)),
      q(supabase.from('docs').select('*').eq('community_id', cid).order('updated_at', { ascending: false }).limit(300)),
      q(supabase.from('community_verifications').select('*').eq('community_id', cid)),
    ])
    set((s) => {
      // replace the club's lists so deletions made while we were away disappear
      s.memberships = s.memberships.filter((m) => m.communityId !== cid)
      const c = s.communities.find((x) => x.id === cid)
      if (c) { c.roles = []; c.channels = []; c.domains = [] }
      s.tasks = s.tasks.filter((t) => t.communityId !== cid || t.assigneeIds.includes(s.meId!))
      s.posts = s.posts.filter((p) => p.communityId !== cid)
      s.docs = s.docs.filter((d) => d.communityId !== cid)
      if (comm) ingest(s, 'communities', comm)
      for (const [t, rows] of [['roles', roles], ['channels', chans], ['domains', doms], ['memberships', members], ['posts', posts], ['tasks', tasks], ['events', events], ['docs', docs], ['community_verifications', verif]] as const) for (const r of rows) ingest(s, t, r)
    })
    const pids = posts.map((p) => p.id), tids = tasks.map((t) => t.id), eids = events.map((e) => e.id)
    const canApprove = useStore.getState().memberships.some((m) => m.communityId === cid && m.userId === st.meId && roleHas(cid, m.roleId, 'approve_members'))
    const canEvents = useStore.getState().memberships.some((m) => m.communityId === cid && m.userId === st.meId && roleHas(cid, m.roleId, 'manage_events'))
    const [likes, comments, votes, reads, assignees, tcomments, subs, rsvps, answers, requests, invites, secrets] = await Promise.all([
      pids.length ? q(supabase.from('post_likes').select('*').in('post_id', pids)) : [],
      pids.length ? q(supabase.from('post_comments').select('*').in('post_id', pids).order('created_at').limit(1000)) : [],
      pids.length ? q(supabase.from('poll_votes').select('*').in('post_id', pids)) : [],
      pids.length ? q(supabase.from('post_reads').select('*').in('post_id', pids)) : [],
      tids.length ? q(supabase.from('task_assignees').select('*').in('task_id', tids)) : [],
      tids.length ? q(supabase.from('task_comments').select('*').in('task_id', tids).order('created_at').limit(2000)) : [],
      tids.length ? q(supabase.from('submissions').select('*').in('task_id', tids).order('created_at')) : [],
      eids.length ? q(supabase.from('event_rsvps').select('*').in('event_id', eids)) : [],
      q(supabase.from('member_answers').select('*').eq('community_id', cid)),
      canApprove ? q(supabase.from('join_requests').select('*').eq('community_id', cid).eq('status', 'pending').order('created_at')) : [],
      canApprove ? q(supabase.from('community_invites').select('*').eq('community_id', cid)) : [],
      canEvents && eids.length ? q(supabase.from('event_secrets').select('*').in('event_id', eids)) : [],
    ])
    set((s) => {
      for (const p of s.posts) if (p.communityId === cid) { p.likes = []; p.comments = []; p.reads = undefined }
      for (const t of s.tasks) if (t.communityId === cid) { t.assigneeIds = []; t.comments = []; t.submissions = [] }
      for (const e of s.events) if (e.communityId === cid) { e.going = []; e.attended = [] }
      for (const [t, rows] of [['post_likes', likes], ['post_comments', comments], ['poll_votes', votes], ['post_reads', reads], ['task_assignees', assignees], ['task_comments', tcomments], ['submissions', subs], ['event_rsvps', rsvps], ['member_answers', answers], ['join_requests', requests], ['community_invites', invites], ['event_secrets', secrets]] as const) for (const r of rows) ingest(s, t, r)
    })
    await loadPeople([...members.map((m) => m.user_id), ...requests.map((r) => r.user_id)])
  } catch (e) {
    loadedClubs.delete(cid)
    toast(friendly(e), 'bad')
  }
}

function roleHas(cid: ID, roleId: ID, perm: string) {
  return !!useStore.getState().communities.find((c) => c.id === cid)?.roles.find((r) => r.id === roleId)?.perms.includes(perm as never)
}

const PAGE = 50
const loadedChats = new Set<string>()
/** Latest 50 messages of a channel or DM; call again with `older` to page back. Returns whether more exist. */
export async function loadMessages(key: string, older = false): Promise<boolean> {
  if (!REMOTE) return false
  if (!older && loadedChats.has(key)) return true
  loadedChats.add(key)
  let qb = supabase.from('messages').select('*').order('created_at', { ascending: false }).limit(PAGE)
  if (key.startsWith('dm:')) { const [, a, b] = key.split(':'); qb = qb.eq('dm_a', a!).eq('dm_b', b!) } else qb = qb.eq('channel_id', key)
  if (older) {
    const oldest = useStore.getState().messages.filter((m) => m.channelId === key).reduce((t, m) => Math.min(t, m.at), Infinity)
    if (Number.isFinite(oldest)) qb = qb.lt('created_at', new Date(oldest).toISOString())
  }
  try {
    const rows = await q(qb)
    put('messages', rows)
    if (rows.length) put('message_reactions', await q(supabase.from('message_reactions').select('*').in('message_id', rows.map((r) => r.id))))
    await loadPeople(rows.map((r) => r.author_id))
    return rows.length === PAGE
  } catch (e) {
    loadedChats.delete(key)
    toast(friendly(e), 'bad')
    return false
  }
}

/** Older posts for the feed. */
export async function loadOlderPosts(cid: ID): Promise<boolean> {
  const oldest = useStore.getState().posts.filter((p) => p.communityId === cid).reduce((t, p) => Math.min(t, p.at), Infinity)
  const rows = await q(supabase.from('posts').select('*').eq('community_id', cid).lt('created_at', new Date(oldest).toISOString()).order('created_at', { ascending: false }).limit(30))
  put('posts', rows)
  const ids = rows.map((r) => r.id)
  if (ids.length) {
    const [l, c, v, r] = await Promise.all([
      q(supabase.from('post_likes').select('*').in('post_id', ids)),
      q(supabase.from('post_comments').select('*').in('post_id', ids)),
      q(supabase.from('poll_votes').select('*').in('post_id', ids)),
      q(supabase.from('post_reads').select('*').in('post_id', ids)),
    ])
    put('post_likes', l); put('post_comments', c); put('poll_votes', v); put('post_reads', r)
    await loadPeople(rows.map((r) => r.author_id))
  }
  return rows.length === 30
}

/** Discover: listed communities, biggest first, optional search. */
export async function loadDiscover(search = '') {
  if (!REMOTE) return
  let qb = supabase.from('communities').select('*').eq('listed', true).order('member_count', { ascending: false }).limit(60)
  if (search.trim()) qb = qb.ilike('name', `%${search.trim().replace(/[%_]/g, '')}%`)
  try { put('communities', await q(qb)) } catch (e) { toast(friendly(e), 'bad') }
}

export async function refreshUnread() {
  if (!REMOTE) return
  const rows = await q<{ key: string; unread: number }[]>(supabase.rpc('unread_counts'))
  set((s) => { s.unread = Object.fromEntries(rows.map((r) => [r.key, r.unread])) })
}

export interface Inbox {
  requests: { id: ID; community_id: ID; community: string; user_id: ID; nickname: string; created_at: string }[]
  submissions: { id: ID; task_id: ID; title: string; community_id: ID; community: string; user_id: ID; created_at: string }[]
  overdue: { id: ID; title: string; community_id: ID; community: string; due: string }[]
}
export async function refreshInbox() {
  if (!REMOTE) return
  try {
    const inbox = await q<Inbox>(supabase.rpc('head_inbox'))
    set((s) => { s.inbox = inbox })
  } catch { /* inbox is a nicety */ }
}

/* ------------------------------------------------------------------ */
/* Live updates                                                         */
/* ------------------------------------------------------------------ */
const channels = new Map<string, RealtimeChannel>()

function onChange(msg: { event?: string; payload?: Row }) {
  const p = msg.payload ?? {}
  const table = p.table as string
  if (!table) return
  const op = (p.operation ?? msg.event) as string
  set((s) => {
    if (op === 'DELETE') drop(s, table, p.old_record ?? {})
    else ingest(s, table, p.record ?? {})
  })
  const r = (p.record ?? p.old_record ?? {}) as Row
  const st = useStore.getState()
  // fill in people we have not seen yet
  const who = r.author_id ?? r.user_id ?? r.from_id
  if (who && !st.users.some((u) => u.id === who)) void loadPeople([who])
  if (table === 'messages' && op === 'INSERT' && r.author_id !== st.meId) {
    const key = r.channel_id ?? `dm:${r.dm_a}:${r.dm_b}`
    if (st.channelId !== key || document.hidden) set((s) => { s.unread[key] = (s.unread[key] ?? 0) + 1 })
    else void markRead(key)
  }
  if (table === 'memberships' && op === 'INSERT' && r.user_id === st.meId) {
    // I just got in somewhere: load it and listen to it
    void supabase.from('communities').select('*').eq('id', r.community_id).maybeSingle().then(({ data }) => { if (data) put('communities', [data]) })
    subscribe(r.community_id)
    loadedClubs.delete(r.community_id)
    void loadCommunity(r.community_id)
  }
  if (['join_requests', 'submissions', 'tasks'].includes(table)) scheduleInbox()
}

let inboxTimer: number | undefined
function scheduleInbox() {
  clearTimeout(inboxTimer)
  inboxTimer = window.setTimeout(() => void refreshInbox(), 1500)
}

function listen(topic: string, onRefresh?: (p: Row) => void) {
  if (channels.has(topic)) return
  const ch = supabase.channel(topic, { config: { private: true } })
  ch.on('broadcast', { event: 'INSERT' }, onChange)
    .on('broadcast', { event: 'UPDATE' }, onChange)
    .on('broadcast', { event: 'DELETE' }, onChange)
  if (onRefresh) ch.on('broadcast', { event: 'refresh' }, (m) => onRefresh(m.payload ?? {}))
  ch.subscribe()
  channels.set(topic, ch)
}

export function subscribe(cid: ID) {
  if (!REMOTE) return
  void supabase.realtime.setAuth().then(() =>
    listen('community:' + cid, (p) => {
      // private rows (applications, answers) changed: refetch what we are allowed to see
      if (p.table === 'join_requests') void supabase.from('join_requests').select('*').eq('community_id', cid).eq('status', 'pending').then(({ data }) => {
        set((s) => { s.joinRequests = s.joinRequests.filter((r) => r.communityId !== cid || r.userId === s.meId) })
        put('join_requests', data); void loadPeople((data ?? []).map((r) => r.user_id)); scheduleInbox()
      })
      if (p.table === 'member_answers') void supabase.from('member_answers').select('*').eq('community_id', cid).eq('user_id', p.user_id).then(({ data }) => put('member_answers', data))
    }))
}
function unsubscribe(cid: ID) {
  const ch = channels.get('community:' + cid)
  if (ch) { void supabase.removeChannel(ch); channels.delete('community:' + cid) }
}
function subscribeUser(uid: ID) {
  void supabase.realtime.setAuth().then(() => listen('user:' + uid))
}

export function stopAll() {
  for (const ch of channels.values()) void supabase.removeChannel(ch)
  channels.clear(); loadedClubs.clear(); loadedChats.clear()
}

/* ------------------------------------------------------------------ */
/* Files                                                                */
/* ------------------------------------------------------------------ */
const MAX = 10 * 1024 * 1024
const dataUrlToBlob = async (u: string) => (await fetch(u)).blob()
const safeName = (n: string) => n.replace(/[^\w.\- ]+/g, '_').slice(-80) || 'file'

/** Upload a file (given as a data URL) to the private bucket. Returns a FileRef whose content is 'sb:<path>'. */
export async function uploadFile(scope: string, f: FileRef): Promise<FileRef> {
  if (!f.content.startsWith('data:')) return f
  if (f.size > MAX) throw new Error(`${f.name} is over 10 MB.`)
  const path = `${scope}/${crypto.randomUUID()}/${safeName(f.name)}`
  const { error } = await supabase.storage.from('club-files').upload(path, await dataUrlToBlob(f.content), { contentType: f.mime || 'application/octet-stream' })
  if (error) throw error
  return { ...f, content: 'sb:' + path }
}

/** Upload an image (data URL) to the public media bucket and return its public URL. */
export async function uploadMedia(cid: ID, dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:')) return dataUrl
  const blob = await dataUrlToBlob(dataUrl)
  const ext = blob.type.split('/')[1] ?? 'jpg'
  const path = `${cid}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('club-media').upload(path, blob, { contentType: blob.type })
  if (error) throw error
  return supabase.storage.from('club-media').getPublicUrl(path).data.publicUrl
}

const signed = new Map<string, { url: string; until: number }>()
/** A link that works for a stored file: data URLs and http links pass through, 'sb:' paths get a signed URL. */
export async function fileUrl(content: string, download?: string): Promise<string> {
  if (!content.startsWith('sb:')) return content
  const key = content + (download ?? '')
  const hit = signed.get(key)
  if (hit && hit.until > Date.now()) return hit.url
  const { data, error } = await supabase.storage.from('club-files').createSignedUrl(content.slice(3), 3600, download ? { download } : undefined)
  if (error || !data) throw error ?? new Error('File not found')
  signed.set(key, { url: data.signedUrl, until: Date.now() + 3300_000 })
  return data.signedUrl
}

/* ------------------------------------------------------------------ */
/* Writes                                                               */
/* ------------------------------------------------------------------ */
function fail(e: unknown, cid?: ID | null) {
  toast(friendly(e), 'bad')
  if (cid) { loadedClubs.delete(cid); void loadCommunity(cid, true) }
}
/** Run a write; on refusal tell the person and reload that club so the screen matches the server. */
export function run(p: PromiseLike<{ error: unknown }>, cid?: ID | null) {
  if (!REMOTE) return
  Promise.resolve(p).then(({ error }) => { if (error) fail(error, cid) }, (e) => fail(e, cid))
}
/** Same, for work that needs awaiting (uploads first). */
export function runAsync(fn: () => Promise<unknown>, cid?: ID | null) {
  if (!REMOTE) return
  fn().catch((e) => fail(e, cid))
}
const must = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) throw error }

export async function markRead(key: string) {
  if (!REMOTE) return
  set((s) => { s.unread[key] = 0 })
  await supabase.rpc('mark_chat_read', { chat_key: key })
}

const dmParts = (key: string) => { const [, a, b] = key.split(':'); return { dm_a: a!, dm_b: b! } }

/** Database writes for each store action. */
export const w = {
  sendMessage: (m: Message, cid: ID | null) => runAsync(async () => {
    const scope = cid ?? 'dm/' + m.channelId.slice(3).replace(':', '_')
    const files = await Promise.all((m.files ?? []).map((f) => uploadFile(scope, f)))
    await must(supabase.from('messages').insert({
      id: m.id, author_id: m.authorId, text: m.text, files, sticker: m.sticker ?? null,
      ...(cid ? { channel_id: m.channelId, community_id: cid } : dmParts(m.channelId)),
    }))
  }, cid),
  addPost: (p: Post) => runAsync(async () => {
    const images = await Promise.all((p.images ?? []).map((i) => uploadMedia(p.communityId, i)))
    await must(supabase.from('posts').insert({ id: p.id, community_id: p.communityId, author_id: p.authorId, kind: p.kind, text: p.text, images, poll: p.poll ? p.poll.options.map((o) => ({ id: o.id, text: o.text })) : null }))
  }, p.communityId),
  submitTask: (taskId: ID, cid: ID, note: string, files: FileRef[]) => runAsync(async () => {
    const up = await Promise.all(files.map((f) => uploadFile(cid, f)))
    const { error } = await supabase.rpc('submit_task', { task: taskId, note, files: up })
    if (error) throw error
  }, cid),
  addDoc: (d: { id: ID; communityId: ID; name: string; folder: string; kind: string; mime: string; size: number; content: string; domainId: ID | null }) => runAsync(async () => {
    let path: string | null = null, content = d.content
    if (d.kind === 'file') { path = (await uploadFile(d.communityId, { name: d.name, mime: d.mime, size: d.size, content: d.content })).content.slice(3); content = '' }
    await must(supabase.from('docs').insert({ id: d.id, community_id: d.communityId, name: d.name, folder: d.folder, kind: d.kind, mime: d.mime, size: d.size, content, path, domain_id: d.domainId }))
  }, d.communityId),
  updateCommunity: (cid: ID, patch: Partial<Community>) => runAsync(async () => {
    const row: Row = {}
    if (patch.name !== undefined) row.name = patch.name
    if (patch.tagline !== undefined) row.tagline = patch.tagline
    if (patch.description !== undefined) row.description = patch.description
    if (patch.color !== undefined) row.color = patch.color
    if (patch.joinPolicy !== undefined) row.join_policy = patch.joinPolicy
    if (patch.tags !== undefined) row.tags = patch.tags
    if (patch.listed !== undefined) row.listed = patch.listed
    if (patch.emailDomain !== undefined) row.email_domain = patch.emailDomain || null
    if (patch.questions !== undefined) row.questions = patch.questions
    if (patch.avatar !== undefined) row.avatar = patch.avatar ? await uploadMedia(cid, patch.avatar) : null
    if (patch.wallpaper !== undefined) row.wallpaper = patch.wallpaper?.startsWith('data:') ? await uploadMedia(cid, patch.wallpaper) : patch.wallpaper
    await must(supabase.from('communities').update(row).eq('id', cid))
  }, cid),
  updateProfile: (id: ID, patch: Partial<User> & { onboarded?: boolean; consent_at?: string }) => {
    const row: Row = {}
    for (const k of ['name', 'nickname', 'bio', 'privacy', 'interests', 'hue', 'languages', 'onboarded', 'consent_at'] as const) if ((patch as Row)[k] !== undefined) row[k] = (patch as Row)[k]
    run(supabase.from('profiles').update(row).eq('id', id))
  },
  task: (t: Task) => run(supabase.from('tasks').update({
    title: t.title, description: t.description, status: t.status, priority: t.priority, due: t.due, labels: t.labels, checklist: t.checklist, domain_id: t.domainId, points: t.points,
  }).eq('id', t.id), t.communityId),
  taskStatus: (t: Task) => run(supabase.from('tasks').update({ status: t.status }).eq('id', t.id), t.communityId),
  checklist: (t: Task) => run(supabase.from('tasks').update({ checklist: t.checklist }).eq('id', t.id), t.communityId),
  assignees: (t: Task, before: ID[]) => runAsync(async () => {
    const add = t.assigneeIds.filter((a) => !before.includes(a)), del = before.filter((a) => !t.assigneeIds.includes(a))
    if (del.length) await must(supabase.from('task_assignees').delete().eq('task_id', t.id).in('user_id', del))
    if (add.length) await must(supabase.from('task_assignees').insert(add.map((u) => ({ task_id: t.id, user_id: u, community_id: t.communityId }))))
  }, t.communityId),
  addTask: (t: Task) => runAsync(async () => {
    await must(supabase.from('tasks').insert({ id: t.id, community_id: t.communityId, title: t.title, description: t.description, status: t.status === 'doing' ? 'doing' : 'todo', priority: t.priority, created_by: t.createdBy, due: t.due, labels: t.labels, checklist: t.checklist, domain_id: t.domainId, points: t.points }))
    if (t.assigneeIds.length) await must(supabase.from('task_assignees').insert(t.assigneeIds.map((u) => ({ task_id: t.id, user_id: u, community_id: t.communityId }))))
  }, t.communityId),
  iso,
}

/** dax team: verification requests (newest reviewed and every pending one), with their clubs. */
export async function loadVerifications() {
  if (!REMOTE) return
  const rows = await q(supabase.from('community_verifications').select('*').order('requested_at', { ascending: false }).limit(200))
  const ids = [...new Set(rows.map((r) => r.community_id as string))]
  if (!ids.length) return
  const comms = await q(supabase.from('communities').select('*').in('id', ids))
  put('communities', comms)
  put('community_verifications', rows)
}

/** Friends page: the latest direct messages, enough to list conversations. Full history loads per chat. */
export async function loadRecentDMs() {
  if (!REMOTE) return
  const me = useStore.getState().meId
  if (!me) return
  const rows = await q(supabase.from('messages').select('*').is('channel_id', null).or(`dm_a.eq.${me},dm_b.eq.${me}`).order('created_at', { ascending: false }).limit(200))
  put('messages', rows)
  await loadPeople(rows.flatMap((r) => [r.dm_a, r.dm_b]))
}

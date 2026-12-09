/**
 * Backend rules, tested through the real Supabase API as different signed-in people.
 * Needs the local stack:  npx supabase start && npx supabase db reset
 * Run:                    npm run test:db
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'

const URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
const run = Date.now().toString(36)

type U = { c: SupabaseClient; id: string; nick: string }
async function user(nick: string): Promise<U> {
  const c = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const email = `${nick}.${run}@example.com`
  const { data, error } = await c.auth.signUp({ email, password: 'pass-word-123', options: { data: { name: nick.toUpperCase(), nickname: `${nick}_${run}`.slice(0, 20), consent: true } } })
  if (error) throw error
  return { c, id: data.user!.id, nick: `${nick}_${run}`.slice(0, 20) }
}
const ok = <T>(r: { data: T; error: unknown }) => {
  if (r.error) throw new Error(JSON.stringify(r.error))
  return r.data
}
const errOf = (r: { error: { message: string } | null }) => r.error?.message ?? ''

let head: U, core: U, member: U, applicant: U, outsider: U
let cid: string

beforeAll(async () => {
  ;[head, core, member, applicant, outsider] = await Promise.all(['head', 'core', 'mem', 'app', 'out'].map(user))
  cid = ok(await head.c.rpc('create_community', {
    p: {
      name: 'Robotics ' + run, kind: 'club', tagline: 'We build', tags: ['Robotics'], color: '#4f8cff', join_policy: 'approval',
      questions: [{ id: 'q_why', label: 'Why join?', kind: 'long', options: [], required: true }],
    },
  })) as string
  // core and member join through approval
  for (const u of [core, member]) {
    expect(ok(await u.c.rpc('join_community', { cid, note: 'hi', answers: { q_why: 'robots' } }))).toBe('requested')
    const req = ok(await head.c.from('join_requests').select('id').eq('community_id', cid).eq('user_id', u.id).single()) as { id: string }
    ok(await head.c.rpc('decide_request', { request_id: req.id, approve: true }))
  }
  ok(await head.c.rpc('set_member_role', { cid, target: core.id, new_role: 'core' }))
}, 60_000)

describe('accounts', () => {
  it('creates a profile on sign-up and hides it from others', async () => {
    const mine = ok(await member.c.from('profiles').select('*').eq('id', member.id).single()) as { nickname: string; is_admin: boolean; consent_at: string }
    expect(mine.nickname).toBe(member.nick)
    expect(mine.is_admin).toBe(false)
    expect(mine.consent_at).toBeTruthy()
    const others = ok(await member.c.from('profiles').select('*').eq('id', head.id))
    expect(others).toHaveLength(0)
  })
  it('cannot make yourself a dax admin', async () => {
    const r = await member.c.from('profiles').update({ is_admin: true }).eq('id', member.id)
    expect(r.error).toBeTruthy()
  })
  it('people() hides real names by privacy, heads still see them', async () => {
    const asOutsider = ok(await outsider.c.rpc('people', { ids: [member.id] })) as { name: string | null }[]
    expect(asOutsider[0]!.name).toBeNull()
    const asHead = ok(await head.c.rpc('people', { ids: [member.id] })) as { name: string | null }[]
    expect(asHead[0]!.name).toBe('MEM')
  })
})

describe('joining', () => {
  it('requires answers to required questions', async () => {
    const r = await applicant.c.rpc('join_community', { cid, note: '', answers: {} })
    expect(errOf(r)).toMatch(/Why join/)
  })
  it('hides applications and answers from plain members', async () => {
    ok(await applicant.c.rpc('join_community', { cid, note: 'pls', answers: { q_why: 'my room is 512' } }))
    expect(ok(await member.c.from('join_requests').select('*').eq('community_id', cid))).toHaveLength(0)
    expect(ok(await member.c.from('member_answers').select('*').eq('community_id', cid).neq('user_id', member.id))).toHaveLength(0)
    expect((ok(await core.c.from('join_requests').select('*').eq('community_id', cid)) as unknown[]).length).toBe(1)
  })
  it('tells a declined applicant and shows the reason', async () => {
    const req = ok(await head.c.from('join_requests').select('id').eq('user_id', applicant.id).single()) as { id: string }
    ok(await head.c.rpc('decide_request', { request_id: req.id, approve: false, why: 'Recruitment closed' }))
    const n = ok(await applicant.c.from('notifications').select('text')) as { text: string }[]
    expect(n.some((x) => x.text.includes('Recruitment closed'))).toBe(true)
  })
  it('invite codes: only approvers make them, they still ask the questions, and they skip approval', async () => {
    expect(errOf(await member.c.rpc('create_invite', { cid }))).toMatch(/approve/)
    const code = ok(await head.c.rpc('create_invite', { cid, days: 7, uses: 1 })) as string
    expect(ok(await member.c.from('community_invites').select('*'))).toHaveLength(0)
    expect(errOf(await outsider.c.rpc('join_community', { cid, invite: code, answers: {} }))).toMatch(/Why join/)
    expect(ok(await outsider.c.rpc('join_community', { cid, invite: code, answers: { q_why: 'friend' } }))).toBe('joined')
    // single use
    const late = await user('late')
    expect(errOf(await late.c.rpc('join_community', { cid, invite: code, answers: { q_why: 'x' } }))).toMatch(/expired|used/)
  })
  it('college email rule blocks other domains', async () => {
    ok(await head.c.from('communities').update({ email_domain: 'vitstudent.ac.in' }).eq('id', cid))
    const r = await (await user('gm')).c.rpc('join_community', { cid, answers: { q_why: 'x' } })
    expect(errOf(r)).toMatch(/vitstudent/)
    ok(await head.c.from('communities').update({ email_domain: null }).eq('id', cid))
  })
  it('plain members cannot edit the community or change roles', async () => {
    const r = await member.c.from('communities').update({ name: 'Hacked' }).eq('id', cid).select()
    expect(r.data ?? []).toHaveLength(0)
    expect(errOf(await member.c.rpc('set_member_role', { cid, target: member.id, new_role: 'head' }))).toBeTruthy()
    expect(errOf(await core.c.rpc('set_member_role', { cid, target: core.id, new_role: 'head' }))).toBeTruthy()
  })
  it('keeps at least one head', async () => {
    expect(errOf(await head.c.rpc('leave_community', { cid }))).toMatch(/only head/)
  })
})

describe('tasks and points', () => {
  let taskId: string
  it('assignees cannot rewrite the task or mark it done', async () => {
    const t = ok(await head.c.from('tasks').insert({ community_id: cid, title: 'Build chassis', created_by: head.id, points: 40 }).select('id').single()) as { id: string }
    taskId = t.id
    ok(await head.c.from('task_assignees').insert({ task_id: taskId, user_id: member.id, community_id: cid }))
    expect(errOf(await member.c.from('tasks').update({ due: '2030-01-01' }).eq('id', taskId))).toMatch(/details/)
    expect(errOf(await member.c.from('tasks').update({ status: 'done' }).eq('id', taskId))).toMatch(/Hand in/)
    ok(await member.c.from('tasks').update({ status: 'doing' }).eq('id', taskId))
  })
  it('members without assign rights cannot assign others', async () => {
    const r = await member.c.from('task_assignees').insert({ task_id: taskId, user_id: core.id, community_id: cid })
    expect(r.error).toBeTruthy()
  })
  it('hand-in, approve, points, reopen takes points back', async () => {
    const sid = ok(await member.c.rpc('submit_task', { task: taskId, note: 'done!', files: [] })) as string
    expect(errOf(await member.c.rpc('review_submission', { submission: sid, approve: true }))).toBeTruthy()
    ok(await head.c.rpc('review_submission', { submission: sid, approve: true, feedback: 'great' }))
    const pts = async () => (ok(await member.c.from('memberships').select('points').eq('community_id', cid).eq('user_id', member.id).single()) as { points: number }).points
    expect(await pts()).toBe(40)
    ok(await head.c.from('tasks').update({ points: 60 }).eq('id', taskId))
    expect(await pts()).toBe(60)
    ok(await head.c.from('tasks').update({ status: 'doing' }).eq('id', taskId))
    expect(await pts()).toBe(0)
  })
  it('head inbox lists open submissions', async () => {
    const t = ok(await head.c.from('tasks').insert({ community_id: cid, title: 'Poster', created_by: head.id }).select('id').single()) as { id: string }
    ok(await head.c.from('task_assignees').insert({ task_id: t.id, user_id: member.id, community_id: cid }))
    ok(await member.c.rpc('submit_task', { task: t.id, note: 'v1' }))
    const inbox = ok(await head.c.rpc('head_inbox')) as { submissions: { title: string }[] }
    expect(inbox.submissions.map((s) => s.title)).toContain('Poster')
  })
})

describe('chat', () => {
  let general: string, ann: string
  it('members chat, outsiders cannot read, announcements need permission', async () => {
    const chans = ok(await member.c.from('channels').select('id,name').eq('community_id', cid)) as { id: string; name: string }[]
    general = chans.find((c) => c.name === 'general')!.id
    ann = chans.find((c) => c.name === 'announcements')!.id
    ok(await member.c.from('messages').insert({ channel_id: general, community_id: cid, author_id: member.id, text: `hey <@u:${head.id}>` }))
    expect((await member.c.from('messages').insert({ channel_id: ann, community_id: cid, author_id: member.id, text: 'nope' })).error).toBeTruthy()
    const stranger = await user('str')
    expect(ok(await stranger.c.from('messages').select('*').eq('channel_id', general))).toHaveLength(0)
  })
  it('mentions notify and unread counts work', async () => {
    const n = ok(await head.c.from('notifications').select('kind').eq('kind', 'mention')) as unknown[]
    expect(n.length).toBeGreaterThan(0)
    const u = ok(await head.c.rpc('unread_counts')) as { key: string; unread: number }[]
    expect(u.find((x) => x.key === general)?.unread).toBe(1)
    ok(await head.c.rpc('mark_chat_read', { chat_key: general }))
    const u2 = ok(await head.c.rpc('unread_counts')) as { key: string; unread: number }[]
    expect(u2.find((x) => x.key === general)?.unread).toBe(0)
  })
  it('moderators can delete anyone, members only their own', async () => {
    const m = ok(await core.c.from('messages').insert({ channel_id: general, community_id: cid, author_id: core.id, text: 'core msg' }).select('id').single()) as { id: string }
    expect(errOf(await member.c.rpc('delete_message', { mid: m.id }))).toBeTruthy()
    const mm = ok(await member.c.from('messages').insert({ channel_id: general, community_id: cid, author_id: member.id, text: 'oops' }).select('id').single()) as { id: string }
    ok(await core.c.rpc('delete_message', { mid: mm.id }))
    const row = ok(await member.c.from('messages').select('text,deleted_at').eq('id', mm.id).single()) as { text: string; deleted_at: string }
    expect(row.text).toBe('')
    expect(row.deleted_at).toBeTruthy()
  })
  it('DMs need friendship', async () => {
    const [a, b] = [member.id, core.id].sort()
    expect((await member.c.from('messages').insert({ dm_a: a, dm_b: b, author_id: member.id, text: 'hi' })).error).toBeTruthy()
    ok(await member.c.from('friend_requests').insert({ from_id: member.id, to_id: core.id }))
    const fr = ok(await core.c.from('friend_requests').select('id').eq('from_id', member.id).single()) as { id: string }
    ok(await core.c.rpc('accept_friend', { request: fr.id }))
    ok(await member.c.from('messages').insert({ dm_a: a, dm_b: b, author_id: member.id, text: 'hi' }))
    expect(ok(await head.c.from('messages').select('*').eq('dm_a', a!).eq('dm_b', b!))).toHaveLength(0)
  })
})

describe('posts, announcements and events', () => {
  it('announcements notify, read receipts visible to announcers only', async () => {
    const p = ok(await core.c.from('posts').insert({ community_id: cid, author_id: core.id, kind: 'announcement', text: 'Venue moved to TT 4th floor' }).select('id').single()) as { id: string }
    expect((await member.c.from('posts').insert({ community_id: cid, author_id: member.id, kind: 'announcement', text: 'x' })).error).toBeTruthy()
    const n = ok(await member.c.from('notifications').select('text').eq('kind', 'announcement')) as { text: string }[]
    expect(n.some((x) => x.text.includes('Venue moved'))).toBe(true)
    ok(await member.c.from('post_reads').insert({ post_id: p.id, user_id: member.id, community_id: cid, acknowledged: true }))
    expect(ok(await core.c.from('post_reads').select('user_id').eq('post_id', p.id))).toHaveLength(1)
    expect(ok(await outsider.c.from('post_reads').select('user_id').eq('post_id', p.id))).toHaveLength(0)
    const post = ok(await member.c.from('posts').select('read_count').eq('id', p.id).single()) as { read_count: number }
    expect(post.read_count).toBe(1)
  })
  it('members cannot pin or edit others posts', async () => {
    const p = ok(await core.c.from('posts').insert({ community_id: cid, author_id: core.id, text: 'hello' }).select('id').single()) as { id: string }
    expect(errOf(await member.c.from('posts').update({ pinned: true }).eq('id', p.id))).toBe('')
    const after = ok(await member.c.from('posts').select('pinned').eq('id', p.id).single()) as { pinned: boolean }
    expect(after.pinned).toBe(false)
  })
  it('events: organisers see the check-in code, members check in with it, capacity holds', async () => {
    const e = ok(await core.c.from('events').insert({ community_id: cid, title: 'Build night', starts_at: new Date().toISOString(), capacity: 3 }).select('id').single()) as { id: string }
    expect(ok(await member.c.from('event_secrets').select('*').eq('event_id', e.id))).toHaveLength(0)
    const sec = ok(await core.c.from('event_secrets').select('checkin_code').eq('event_id', e.id).single()) as { checkin_code: string }
    expect(errOf(await member.c.rpc('check_in', { event: e.id, code: 'WRONG' }))).toMatch(/not right/)
    ok(await member.c.rpc('check_in', { event: e.id, code: sec.checkin_code }))
    const rs = ok(await core.c.from('event_rsvps').select('user_id,attended_at').eq('event_id', e.id)) as { attended_at: string | null }[]
    expect(rs.filter((r) => r.attended_at)).toHaveLength(1)
    ok(await head.c.from('event_rsvps').insert({ event_id: e.id, user_id: head.id, community_id: cid }))
    expect((await outsider.c.from('event_rsvps').insert({ event_id: e.id, user_id: outsider.id, community_id: cid })).error?.message).toMatch(/full/)
  })
})

describe('your data', () => {
  it('exports and deletes your account', async () => {
    const gone = await user('bye')
    const data = ok(await gone.c.rpc('export_my_data')) as { profile: { id: string } }
    expect(data.profile.id).toBe(gone.id)
    ok(await gone.c.rpc('delete_my_account'))
    const left = ok(await head.c.rpc('people', { ids: [gone.id] }))
    expect(left).toHaveLength(0)
  })
})

describe('missing profile', () => {
  it('ensure_profile recreates a profile for an account that has none', async () => {
    const u = await user('heal')
    // simulate an account made before the schema existed
    const { execSync } = await import('node:child_process')
    execSync(`docker exec supabase_db_dax-2 psql -U postgres -qc "delete from public.profiles where id = '${u.id}'"`)
    expect(ok(await u.c.from('profiles').select('id').eq('id', u.id).maybeSingle())).toBeNull()
    ok(await u.c.rpc('ensure_profile'))
    ok(await u.c.rpc('ensure_profile')) // twice is harmless
    const p = ok(await u.c.from('profiles').select('id, nickname').eq('id', u.id).single()) as { nickname: string }
    expect(p.nickname.length).toBeGreaterThanOrEqual(3)
  })
  it('anonymous callers cannot use it', async () => {
    const anon = createClient(URL, KEY, { auth: { persistSession: false } })
    expect(errOf(await anon.rpc('ensure_profile'))).not.toBe('')
  })
})

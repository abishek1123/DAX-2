/** Demo recruitment store (browser only) with the same rules as the database. Swapped for the Supabase RPCs with the other Phase 2 adapters. */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useStore } from '../../core/store'
import type { Answers, ID, Notice } from '../../core/types'
import { uid } from '../../core/util'
import { canPublish, checkApplication, cleanApplication, isOpen, slotLeft, type Application, type Booking, type Drive, type Review, type Slot, type Stage } from './model'

type R = { ok: true } | { ok: false; error: string }
const fail = (error: string): R => ({ ok: false, error })

function notify(userId: ID, text: string, link: Notice['link']) {
  if (userId === useStore.getState().meId) return
  useStore.setState((s) => { s.notices.unshift({ id: uid('n'), userId, text, at: Date.now(), read: false, kind: 'recruit', link }) })
}

interface S {
  drives: Drive[]
  apps: Application[]
  slots: Slot[]
  bookings: Booking[]
  reviews: Review[]
  addDrive: (cid: ID, title: string, closesAt: number) => ID
  editDrive: (id: ID, p: Partial<Pick<Drive, 'title' | 'description' | 'positions' | 'max_choices' | 'questions' | 'closes_at'>>) => void
  removeDrive: (id: ID) => R
  setStatus: (id: ID, to: 'open' | 'closed') => R
  apply: (driveId: ID, userId: ID, picks: string[], answers: Answers) => R
  withdraw: (driveId: ID, userId: ID) => void
  setStage: (ids: ID[], to: Exclude<Stage, 'withdrawn'>, pick?: string) => R
  addSlot: (driveId: ID, startsAt: number, minutes: number, place: string, capacity: number) => R
  removeSlot: (id: ID) => void
  book: (slotId: ID, userId: ID) => R
  cancelBooking: (driveId: ID, userId: ID) => void
  review: (appId: ID, reviewerId: ID, score: number, note: string) => void
  publish: (driveId: ID, note: string) => R
  promote: (appId: ID, pick?: string) => R
  accept: (driveId: ID, userId: ID) => R
}

export const useRecruit = create<S>()(persist((set, get) => ({
  drives: [], apps: [], slots: [], bookings: [], reviews: [],

  addDrive: (cid, title, closesAt) => {
    const id = uid('rd')
    set((s) => ({ drives: [{ id, community_id: cid, title: title.trim(), description: '', positions: [], max_choices: 2, questions: [], closes_at: closesAt, status: 'draft', result_note: '', created_at: Date.now() }, ...s.drives] }))
    return id
  },
  editDrive: (id, p) => set((s) => ({
    drives: s.drives.map((d) => {
      if (d.id !== id || d.status === 'published') return d
      const n = { ...d, ...p }
      return { ...n, max_choices: Math.max(1, Math.min(n.max_choices, Math.max(n.positions.length, 1))) }
    }),
  })),
  removeDrive: (id) => {
    if (get().apps.some((a) => a.drive_id === id)) return fail('People have applied. Close the drive instead.')
    set((s) => ({ drives: s.drives.filter((d) => d.id !== id), slots: s.slots.filter((x) => x.drive_id !== id) }))
    return { ok: true }
  },
  setStatus: (id, to) => {
    const d = get().drives.find((x) => x.id === id)
    if (!d) return fail('Drive not found.')
    if (d.status === 'published') return fail('Results are already out for this drive.')
    if (to === 'open') {
      if (d.closes_at <= Date.now()) return fail('Set a closing date in the future first.')
      if (!d.questions.length && !d.positions.length) return fail('Add at least one position or question before opening.')
    }
    set((s) => ({ drives: s.drives.map((x) => (x.id === id ? { ...x, status: to } : x)) }))
    return { ok: true }
  },

  apply: (driveId, userId, picks, answers) => {
    const d = get().drives.find((x) => x.id === driveId)
    if (!d || d.status === 'draft') return fail('Drive not found.')
    if (!isOpen(d)) return fail('Applications for this drive are closed.')
    const err = checkApplication(d, picks, answers)
    if (err) return fail(err)
    const clean = cleanApplication(d, picks, answers)
    const old = get().apps.find((a) => a.drive_id === driveId && a.user_id === userId)
    if (old) {
      set((s) => ({ apps: s.apps.map((a) => (a.id === old.id ? { ...a, ...clean, ...(a.stage === 'withdrawn' ? { stage: 'applied' as Stage, shortlisted_at: null } : {}) } : a)) }))
    } else {
      set((s) => ({ apps: [...s.apps, { id: uid('ra'), drive_id: driveId, user_id: userId, ...clean, stage: 'applied', offered: null, shortlisted_at: null, accepted_at: null, created_at: Date.now() }] }))
    }
    return { ok: true }
  },
  withdraw: (driveId, userId) => set((s) => {
    const a = s.apps.find((x) => x.drive_id === driveId && x.user_id === userId && !x.accepted_at)
    if (!a) return s
    return { apps: s.apps.map((x) => (x.id === a.id ? { ...x, stage: 'withdrawn', offered: null } : x)), bookings: s.bookings.filter((b) => b.application_id !== a.id) }
  }),

  setStage: (ids, to, pick) => {
    const st = get()
    for (const id of ids) {
      const a = st.apps.find((x) => x.id === id)
      const d = st.drives.find((x) => x.id === a?.drive_id)
      if (d?.status === 'published') return fail('Results are already out for this drive.')
    }
    set((s) => ({
      apps: s.apps.map((a) => {
        if (!ids.includes(a.id) || a.stage === 'withdrawn') return a
        if (to === 'shortlisted' && a.stage !== 'shortlisted') {
          const d = s.drives.find((x) => x.id === a.drive_id)!
          notify(a.user_id, `You're shortlisted for ${d.title}. Pick an interview slot.`, { view: 'discover' })
        }
        return {
          ...a, stage: to,
          offered: to === 'selected' ? (pick?.trim() || a.positions[0] || null) : null,
          shortlisted_at: to === 'applied' ? null : to === 'shortlisted' ? a.shortlisted_at ?? Date.now() : a.shortlisted_at,
        }
      }),
      bookings: to === 'applied' ? s.bookings.filter((b) => !ids.includes(b.application_id)) : s.bookings,
    }))
    return { ok: true }
  },

  addSlot: (driveId, startsAt, minutes, place, capacity) => {
    if (!(startsAt > Date.now())) return fail('Pick a time in the future.')
    set((s) => ({ slots: [...s.slots, { id: uid('rs'), drive_id: driveId, starts_at: startsAt, minutes, place: place.trim(), capacity: Math.max(1, Math.min(30, capacity)) }].sort((a, b) => a.starts_at - b.starts_at) }))
    return { ok: true }
  },
  removeSlot: (id) => set((s) => ({ slots: s.slots.filter((x) => x.id !== id), bookings: s.bookings.filter((b) => b.slot_id !== id) })),
  book: (slotId, userId) => {
    const st = get()
    const slot = st.slots.find((x) => x.id === slotId)
    if (!slot) return fail('Slot not found.')
    const a = st.apps.find((x) => x.drive_id === slot.drive_id && x.user_id === userId)
    if (!a || !a.shortlisted_at || a.stage === 'withdrawn') return fail('Only shortlisted applicants can book an interview.')
    if (slot.starts_at <= Date.now() + 30 * 60e3) return fail('This slot is too soon to book. Pick a later one.')
    if (slotLeft(slot, st.bookings.filter((b) => b.application_id !== a.id)) <= 0) return fail('That slot just filled up. Pick another.')
    set((s) => ({ bookings: [...s.bookings.filter((b) => b.application_id !== a.id), { application_id: a.id, slot_id: slotId }] }))
    return { ok: true }
  },
  cancelBooking: (driveId, userId) => set((s) => {
    const a = s.apps.find((x) => x.drive_id === driveId && x.user_id === userId)
    return a ? { bookings: s.bookings.filter((b) => b.application_id !== a.id) } : s
  }),

  review: (appId, reviewerId, score, note) => set((s) => ({
    reviews: [...s.reviews.filter((r) => !(r.application_id === appId && r.reviewer_id === reviewerId)), { application_id: appId, reviewer_id: reviewerId, score: Math.max(1, Math.min(5, Math.round(score))), note: note.slice(0, 1000) }],
  })),

  publish: (driveId, note) => {
    const st = get()
    const d = st.drives.find((x) => x.id === driveId)
    if (!d) return fail('Drive not found.')
    if (d.status === 'published') return fail('Results are already out.')
    const apps = st.apps.filter((a) => a.drive_id === driveId)
    const err = canPublish(apps)
    if (err) return fail(err)
    const club = useStore.getState().communities.find((c) => c.id === d.community_id)?.name ?? 'the club'
    for (const a of apps) {
      if (a.stage === 'withdrawn') continue
      notify(a.user_id, a.stage === 'selected' ? `You're selected for ${d.title}${a.offered ? ` (${a.offered})` : ''}. Accept the offer to join ${club}.`
        : a.stage === 'waitlisted' ? `You're on the waitlist for ${d.title}. ${club} will reach out if a place opens.`
          : `Results for ${d.title} are out. You weren't selected this time.`, { view: 'discover' })
    }
    set((s) => ({ drives: s.drives.map((x) => (x.id === driveId ? { ...x, status: 'published', result_note: note.trim().slice(0, 500) } : x)) }))
    return { ok: true }
  },
  promote: (appId, pick) => {
    const a = get().apps.find((x) => x.id === appId)
    if (!a || a.stage !== 'waitlisted') return fail('Only waitlisted people can be promoted.')
    const d = get().drives.find((x) => x.id === a.drive_id)!
    set((s) => ({ apps: s.apps.map((x) => (x.id === appId ? { ...x, stage: 'selected', offered: pick?.trim() || a.positions[0] || null } : x)) }))
    if (d.status === 'published') notify(a.user_id, `A place opened up: you're selected for ${d.title}. Accept the offer to join.`, { view: 'discover' })
    return { ok: true }
  },
  accept: (driveId, userId) => {
    const a = get().apps.find((x) => x.drive_id === driveId && x.user_id === userId)
    const d = get().drives.find((x) => x.id === driveId)
    if (!a || !d || d.status !== 'published' || a.stage !== 'selected') return fail('There is no offer to accept.')
    if (a.accepted_at) return { ok: true }
    useStore.setState((s) => {
      const c = s.communities.find((x) => x.id === d.community_id)
      const dom = c?.domains.find((x) => x.name.toLowerCase() === (a.offered ?? '').toLowerCase())
      const m = s.memberships.find((x) => x.communityId === d.community_id && x.userId === userId)
      if (m) { if (dom && !m.domainIds.includes(dom.id)) m.domainIds.push(dom.id) }
      else {
        const u = s.users.find((x) => x.id === userId)
        s.memberships.push({ communityId: d.community_id, userId, roleId: 'member', alias: u?.nickname ?? 'member', domainIds: dom ? [dom.id] : [], joinedAt: Date.now(), answers: {} })
      }
      s.joinRequests = s.joinRequests.filter((r) => !(r.communityId === d.community_id && r.userId === userId))
    })
    set((s) => ({ apps: s.apps.map((x) => (x.id === a.id ? { ...x, accepted_at: Date.now() } : x)) }))
    return { ok: true }
  },
}), { name: 'dax.recruit' }))

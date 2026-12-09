/** Demo store for the add-ons (browser only), with the same rules as the database. */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useStore } from '../../core/store'
import type { ID, Notice } from '../../core/types'
import { uid } from '../../core/util'
import { afterVerdict, isHttps, type CodeReview, type ReviewComment, type Setlist, type Song, type Verdict, type WorkItem } from './model'

type R = { ok: true } | { ok: false; error: string }
const fail = (error: string): R => ({ ok: false, error })
function notify(userId: ID | null, text: string, link: Notice['link']) {
  if (!userId || userId === useStore.getState().meId) return
  useStore.setState((s) => { s.notices.unshift({ id: uid('n'), userId, text, at: Date.now(), read: false, kind: 'addon', link }) })
}

interface S {
  reviews: CodeReview[]
  comments: ReviewComment[]
  work: WorkItem[]
  setlists: Setlist[]
  submitReview: (r: Pick<CodeReview, 'community_id' | 'author_id' | 'title' | 'url' | 'description' | 'language'>) => R
  claim: (id: ID, by: ID) => R
  comment: (id: ID, by: ID, body: string, verdict: Verdict) => R
  finish: (id: ID, outcome: 'merged' | 'closed' | 'open') => R
  removeReview: (id: ID) => void
  addWork: (w: Omit<WorkItem, 'id' | 'featured' | 'likes' | 'created_at'>) => R
  removeWork: (id: ID) => void
  toggleLike: (id: ID, by: ID) => void
  feature: (id: ID, on: boolean) => void
  addSetlist: (cid: ID, title: string, eventId: ID | null) => ID
  editSetlist: (id: ID, p: Partial<Pick<Setlist, 'title' | 'notes' | 'event_id'>>) => void
  removeSetlist: (id: ID) => void
  saveSong: (setlistId: ID, song: Omit<Song, 'id'> & { id?: ID }) => R
  removeSong: (setlistId: ID, songId: ID) => void
  reorder: (setlistId: ID, songs: Song[]) => void
}

export const useAddons = create<S>()(persist((set, get) => ({
  reviews: [], comments: [], work: [], setlists: [],

  submitReview: (r) => {
    if (r.title.trim().length < 3) return fail('Give it a title.')
    if (!isHttps(r.url)) return fail('Paste a full https:// link to the pull request or repo.')
    const now = Date.now()
    set((s) => ({ reviews: [{ ...r, id: uid('cr'), title: r.title.trim(), url: r.url.trim(), description: r.description.trim(), language: r.language.trim(), reviewer_id: null, status: 'open', created_at: now, updated_at: now }, ...s.reviews] }))
    return { ok: true }
  },
  claim: (id, by) => {
    const r = get().reviews.find((x) => x.id === id)
    if (!r) return fail('Review not found.')
    if (r.author_id === by) return fail('Ask someone else to review your own code.')
    if (r.status === 'merged' || r.status === 'closed') return fail('This review is finished.')
    set((s) => ({ reviews: s.reviews.map((x) => (x.id === id ? { ...x, reviewer_id: by, status: x.status === 'open' ? 'in_review' : x.status, updated_at: Date.now() } : x)) }))
    notify(r.author_id, `Someone picked up "${r.title}" for review`, { communityId: r.community_id, view: 'c:reviews' })
    return { ok: true }
  },
  comment: (id, by, body, verdict) => {
    const r = get().reviews.find((x) => x.id === id)
    if (!r) return fail('Review not found.')
    if (!body.trim()) return fail('Write something first.')
    if (verdict !== 'comment' && r.author_id === by) return fail("You can't approve your own code.")
    if (verdict !== 'comment' && (r.status === 'merged' || r.status === 'closed')) return fail('This review is finished.')
    const status = afterVerdict(r, by, verdict)
    set((s) => ({
      comments: [...s.comments, { id: uid('rc'), review_id: id, author_id: by, verdict, body: body.trim().slice(0, 4000), created_at: Date.now() }],
      reviews: s.reviews.map((x) => (x.id === id ? { ...x, status, reviewer_id: verdict !== 'comment' ? x.reviewer_id ?? by : x.reviewer_id, updated_at: Date.now() } : x)),
    }))
    notify(by === r.author_id ? r.reviewer_id : r.author_id, `${verdict === 'approve' ? 'Approved' : verdict === 'changes' ? 'Changes asked on' : 'New comment on'} "${r.title}"`, { communityId: r.community_id, view: 'c:reviews' })
    return { ok: true }
  },
  finish: (id, outcome) => {
    const r = get().reviews.find((x) => x.id === id)
    if (!r) return fail('Review not found.')
    if (outcome === 'merged' && r.status !== 'approved') return fail('Get an approval before marking it merged.')
    set((s) => ({ reviews: s.reviews.map((x) => (x.id === id ? { ...x, status: outcome, reviewer_id: outcome === 'open' ? null : x.reviewer_id, updated_at: Date.now() } : x)) }))
    return { ok: true }
  },
  removeReview: (id) => set((s) => ({ reviews: s.reviews.filter((x) => x.id !== id), comments: s.comments.filter((c) => c.review_id !== id) })),

  addWork: (w) => {
    if (!w.title.trim()) return fail('Give it a title.')
    if (!w.image && !w.link) return fail('Add an image or a link.')
    if (w.link && !isHttps(w.link)) return fail('Links need to start with https://')
    set((s) => ({ work: [{ ...w, id: uid('pw'), title: w.title.trim().slice(0, 80), caption: w.caption.trim().slice(0, 600), featured: false, likes: [], created_at: Date.now() }, ...s.work] }))
    return { ok: true }
  },
  removeWork: (id) => set((s) => ({ work: s.work.filter((x) => x.id !== id) })),
  toggleLike: (id, by) => set((s) => ({ work: s.work.map((x) => (x.id === id ? { ...x, likes: x.likes.includes(by) ? x.likes.filter((u) => u !== by) : [...x.likes, by] } : x)) })),
  feature: (id, on) => {
    const w = get().work.find((x) => x.id === id)
    set((s) => ({ work: s.work.map((x) => (x.id === id ? { ...x, featured: on } : x)) }))
    if (w && on) notify(w.author_id, `Your "${w.title}" is featured on the club's gallery`, { communityId: w.community_id, view: 'c:gallery' })
  },

  addSetlist: (cid, title, eventId) => {
    const id = uid('sl')
    set((s) => ({ setlists: [{ id, community_id: cid, event_id: eventId, title: title.trim().slice(0, 80), notes: '', songs: [], created_at: Date.now() }, ...s.setlists] }))
    return id
  },
  editSetlist: (id, p) => set((s) => ({ setlists: s.setlists.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
  removeSetlist: (id) => set((s) => ({ setlists: s.setlists.filter((x) => x.id !== id) })),
  saveSong: (setlistId, song) => {
    if (!song.title.trim()) return fail('Name the song.')
    if (song.bpm != null && (song.bpm < 20 || song.bpm > 300)) return fail('Tempo should be between 20 and 300 bpm.')
    const clean: Song = { ...song, id: song.id ?? uid('so'), title: song.title.trim().slice(0, 100), artist: song.artist.trim().slice(0, 80), notes: song.notes.trim().slice(0, 300) }
    set((s) => ({
      setlists: s.setlists.map((x) => (x.id !== setlistId ? x : {
        ...x, songs: song.id ? x.songs.map((y) => (y.id === song.id ? clean : y)) : x.songs.length >= 200 ? x.songs : [...x.songs, clean],
      })),
    }))
    return { ok: true }
  },
  removeSong: (setlistId, songId) => set((s) => ({ setlists: s.setlists.map((x) => (x.id === setlistId ? { ...x, songs: x.songs.filter((y) => y.id !== songId) } : x)) })),
  reorder: (setlistId, songs) => set((s) => ({ setlists: s.setlists.map((x) => (x.id === setlistId ? { ...x, songs } : x)) })),
}), { name: 'dax.addons' }))

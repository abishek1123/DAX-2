/** Domain add-ons: the catalog, and the rules shared by the demo store, the pages and the tests. */
import type { Addon, ID } from '../../core/types'

export const ADDONS: { key: Addon; label: string; hint: string; view: 'c:reviews' | 'c:gallery' | 'c:setlists'; fits: string[] }[] = [
  { key: 'code_review', label: 'Code review queue', hint: 'Members post pull requests or repos, others claim and review them.', view: 'c:reviews', fits: ['Coding', 'AI / ML', 'Robotics', 'Startups'] },
  { key: 'portfolio', label: 'Portfolio gallery', hint: "A wall of members' work. Heads feature the best pieces on the club's public page.", view: 'c:gallery', fits: ['Photography', 'Design', 'Art', 'Film'] },
  { key: 'setlists', label: 'Setlists', hint: 'Songs in order for each gig, with key, tempo, length and who plays.', view: 'c:setlists', fits: ['Music', 'Dance'] },
]
export const addonFor = (view: string) => ADDONS.find((a) => a.view === view)
/** Add-ons that match the club's topics, for the "suggested" label in Settings. */
export const suggestedAddons = (tags: string[]) => ADDONS.filter((a) => a.fits.some((t) => tags.includes(t))).map((a) => a.key)

// ---------- code review ----------
export type ReviewStatus = 'open' | 'in_review' | 'changes' | 'approved' | 'merged' | 'closed'
export type Verdict = 'comment' | 'changes' | 'approve'
export interface CodeReview {
  id: ID; community_id: ID; author_id: ID; title: string; url: string; description: string; language: string
  reviewer_id: ID | null; status: ReviewStatus; created_at: number; updated_at: number
}
export interface ReviewComment { id: ID; review_id: ID; author_id: ID; verdict: Verdict; body: string; created_at: number }
export const REVIEW_STATUS: Record<ReviewStatus, { label: string; cls: string }> = {
  open: { label: 'Waiting', cls: 'warn' }, in_review: { label: 'In review', cls: 'info' }, changes: { label: 'Changes asked', cls: 'bad' },
  approved: { label: 'Approved', cls: 'ok' }, merged: { label: 'Merged', cls: 'ok' }, closed: { label: 'Closed', cls: '' },
}
export const isHttps = (u: string) => /^https:\/\/\S+$/.test(u.trim()) && u.trim().length <= 300
/** "github.com/org/repo #12" from a pull request link, for compact display. */
export function shortLink(u: string) {
  try {
    const x = new URL(u)
    const m = x.pathname.match(/^\/([^/]+\/[^/]+)\/(?:pull|pulls|merge_requests|-\/merge_requests)\/(\d+)/)
    return m ? `${x.host.replace(/^www\./, '')}/${m[1]} #${m[2]}` : x.host.replace(/^www\./, '') + x.pathname.replace(/\/$/, '')
  } catch { return u }
}
/** Status after a verdict, same as comment_review() in SQL. */
export function afterVerdict(r: Pick<CodeReview, 'status' | 'reviewer_id' | 'author_id'>, by: ID, v: Verdict): ReviewStatus {
  if (v === 'approve') return 'approved'
  if (v === 'changes') return 'changes'
  if (by === r.author_id && r.status === 'changes') return r.reviewer_id ? 'in_review' : 'open'
  return r.status
}

// ---------- portfolio ----------
export type WorkKind = 'photo' | 'design' | 'art' | 'video' | 'other'
export const WORK_KINDS: { key: WorkKind; label: string }[] = [
  { key: 'photo', label: 'Photo' }, { key: 'design', label: 'Design' }, { key: 'art', label: 'Art' }, { key: 'video', label: 'Video' }, { key: 'other', label: 'Other' },
]
export interface WorkItem {
  id: ID; community_id: ID; author_id: ID; title: string; caption: string; kind: WorkKind
  image: string | null; link: string | null; tags: string[]; featured: boolean; likes: ID[]; created_at: number
}

// ---------- setlists ----------
export interface Song { id: ID; title: string; artist: string; key: string; bpm: number | null; seconds: number | null; performers: ID[]; notes: string }
export interface Setlist { id: ID; community_id: ID; event_id: ID | null; title: string; notes: string; songs: Song[]; created_at: number }
export const KEYS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'].flatMap((k) => [k, k + 'm'])

/** "3:45" ⇄ seconds. Accepts "3:45", "225" or "3m 45s". */
export function parseLength(v: string): number | null {
  const t = v.trim()
  if (!t) return null
  let m = t.match(/^(\d{1,3}):([0-5]\d)$/)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  m = t.match(/^(?:(\d{1,3})\s*m)?\s*(?:(\d{1,2})\s*s)?$/i)
  if (m && (m[1] || m[2])) return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)
  return /^\d{1,4}$/.test(t) ? Number(t) : null
}
export const fmtLength = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
export const totalLength = (songs: Pick<Song, 'seconds'>[]) => songs.reduce((a, x) => a + (x.seconds ?? 0), 0)
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = [...list]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x!)
  return next
}
/** Plain text for printing or pasting into a group chat. */
export function setlistText(sl: Setlist, name: (id: ID) => string) {
  const lines = sl.songs.map((x, i) => `${i + 1}. ${x.title}${x.artist ? ' - ' + x.artist : ''}${x.key ? `  [${x.key}]` : ''}${x.bpm ? `  ${x.bpm} bpm` : ''}${x.seconds ? `  ${fmtLength(x.seconds)}` : ''}${x.performers.length ? `  (${x.performers.map(name).join(', ')})` : ''}`)
  return [sl.title, `${sl.songs.length} songs · ${fmtLength(totalLength(sl.songs))}`, '', ...lines].join('\n')
}

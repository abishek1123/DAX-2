/** Recruitment drives: types and the rules shared by the demo store, the UI and the tests (same as the SQL). */
import { checkAnswers, cleanAnswers } from '../../core/questions'
import type { Answers, ID, JoinQuestion } from '../../core/types'
import { toCsv } from '../../core/util'

export type DriveStatus = 'draft' | 'open' | 'closed' | 'published'
export type Stage = 'applied' | 'shortlisted' | 'selected' | 'waitlisted' | 'rejected' | 'withdrawn'

export interface Drive {
  id: ID
  community_id: ID
  title: string
  description: string
  positions: string[]
  max_choices: number
  questions: JoinQuestion[]
  closes_at: number
  status: DriveStatus
  result_note: string
  created_at: number
}
export interface Application {
  id: ID
  drive_id: ID
  user_id: ID
  positions: string[]
  answers: Answers
  stage: Stage
  offered: string | null
  shortlisted_at: number | null
  accepted_at: number | null
  created_at: number
}
export interface Slot { id: ID; drive_id: ID; starts_at: number; minutes: number; place: string; capacity: number }
export interface Booking { application_id: ID; slot_id: ID }
export interface Review { application_id: ID; reviewer_id: ID; score: number; note: string }

export const STAGES: { key: Stage; label: string }[] = [
  { key: 'applied', label: 'Applied' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'selected', label: 'Selected' },
  { key: 'waitlisted', label: 'Waitlist' },
  { key: 'rejected', label: 'Not selected' },
  { key: 'withdrawn', label: 'Withdrawn' },
]
export const stageLabel = (s: Stage) => STAGES.find((x) => x.key === s)?.label ?? s
export const STATUS_LABEL: Record<DriveStatus, string> = { draft: 'Draft', open: 'Open', closed: 'Closed', published: 'Results out' }

/** What the applicant sees: decisions stay hidden until results are published (shortlisting shows at once). */
export function applicantStage(a: Pick<Application, 'stage' | 'shortlisted_at'>, d: Pick<Drive, 'status'>): Stage {
  if (a.stage === 'withdrawn' || d.status === 'published') return a.stage
  return a.shortlisted_at ? 'shortlisted' : 'applied'
}

export const isOpen = (d: Pick<Drive, 'status' | 'closes_at'>, now = Date.now()) => d.status === 'open' && d.closes_at > now

/** Positions picked, in order, real ones only, no repeats. */
export function cleanPicks(d: Pick<Drive, 'positions'>, picks: string[]) {
  return [...new Set(picks)].filter((p) => d.positions.includes(p))
}

export function checkApplication(d: Pick<Drive, 'positions' | 'max_choices' | 'questions'>, picks: string[], answers: Answers): string | null {
  const p = cleanPicks(d, picks)
  if (d.positions.length && !p.length) return 'Pick at least one position.'
  if (p.length > d.max_choices) return `Pick at most ${d.max_choices} positions.`
  return checkAnswers(d.questions, answers)
}
export const cleanApplication = (d: Drive, picks: string[], answers: Answers) => ({ positions: cleanPicks(d, picks), answers: cleanAnswers(d.questions, answers) })

export function canPublish(apps: Pick<Application, 'stage'>[]): string | null {
  const open = apps.filter((a) => a.stage === 'applied' || a.stage === 'shortlisted').length
  return open ? `Decide on everyone first: ${open} ${open === 1 ? 'person is' : 'people are'} still applied or shortlisted.` : null
}

export const slotLeft = (s: Slot, bookings: Booking[]) => s.capacity - bookings.filter((b) => b.slot_id === s.id).length

export function avgScore(reviews: Review[], appId: ID): number | null {
  const r = reviews.filter((x) => x.application_id === appId)
  return r.length ? Math.round((r.reduce((a, x) => a + x.score, 0) / r.length) * 10) / 10 : null
}

export function counts(apps: Pick<Application, 'stage'>[]) {
  const c = Object.fromEntries(STAGES.map((s) => [s.key, 0])) as Record<Stage, number>
  for (const a of apps) c[a.stage]++
  return c
}

/** Excel export of applicants with their answers, scores and interview slot. */
export function applicantsCsv(d: Drive, rows: { name: string; email?: string; app: Application; score: number | null; slot?: Slot }[]) {
  const head = ['Name', 'Positions', 'Stage', 'Offered', 'Avg score', 'Interview', ...d.questions.map((q) => q.label), 'Applied on']
  const body = rows.map(({ name, app, score, slot }) => [
    name, app.positions.join(' > '), stageLabel(app.stage), app.offered ?? '', score ?? '',
    slot ? new Date(slot.starts_at).toLocaleString() + (slot.place ? ' @ ' + slot.place : '') : '',
    ...d.questions.map((q) => { const v = app.answers[q.id]; return Array.isArray(v) ? v.join(', ') : v ?? '' }),
    new Date(app.created_at).toLocaleDateString(),
  ])
  return toCsv([head, ...body])
}

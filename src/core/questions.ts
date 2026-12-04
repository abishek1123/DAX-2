import type { Answers, CommunityKind, JoinQuestion } from './types'

export const QUESTION_KINDS: { key: JoinQuestion['kind']; label: string }[] = [
  { key: 'short', label: 'Short answer' },
  { key: 'long', label: 'Paragraph' },
  { key: 'single', label: 'Pick one' },
  { key: 'multi', label: 'Pick any' },
  { key: 'number', label: 'Number' },
]

/** The starter set every new club gets. Heads can edit, reorder or remove any of them. */
export function defaultQuestions(kind: CommunityKind, skills?: string[]): JoinQuestion[] {
  if (kind !== 'club') {
    return [
      { id: 'q_about', label: 'Say hi! What brings you here?', kind: 'long', options: [], required: false },
      { id: 'q_time', label: 'When are you usually around?', kind: 'multi', options: ['Mornings', 'Afternoons', 'Evenings', 'Late nights', 'Weekends'], required: false },
    ]
  }
  return [
    { id: 'q_year', label: 'Year of study', kind: 'single', options: ['1st year', '2nd year', '3rd year', '4th year', 'PG / PhD'], required: true },
    { id: 'q_branch', label: 'Branch / programme', kind: 'short', options: [], required: true, hint: 'e.g. B.Tech ECE' },
    { id: 'q_reg', label: 'Registration number', kind: 'short', options: [], required: true, hint: 'e.g. 22BEC1234' },
    { id: 'q_stay', label: 'Hosteller or day scholar?', kind: 'single', options: ['Hosteller', 'Day scholar'], required: true },
    { id: 'q_room', label: 'Hostel block and room number', kind: 'short', options: [], required: false, hint: 'Hostellers only, e.g. Q-block 512' },
    { id: 'q_skills', label: 'Skills', kind: 'multi', options: skills ?? ['Programming', 'Design', 'Video editing', 'Photography', 'Writing', 'Public speaking', 'Event management', 'Marketing'], required: true },
    { id: 'q_free', label: 'When are you usually free?', kind: 'multi', options: ['Weekday mornings', 'Weekday evenings', 'Weekday nights', 'Saturday', 'Sunday'], required: true },
    { id: 'q_hours', label: 'Hours a week you can give the club', kind: 'number', options: [], required: false },
    { id: 'q_why', label: 'Why do you want to join?', kind: 'long', options: [], required: true },
  ]
}

const empty = (v: string | string[] | undefined) => v == null || (Array.isArray(v) ? v.length === 0 : !String(v).trim())

/** Returns the first problem with a set of answers, or null when they are fine. */
export function checkAnswers(qs: JoinQuestion[], a: Answers): string | null {
  for (const q of qs) {
    const v = a[q.id]
    if (q.required && empty(v)) return `Please answer "${q.label}".`
    if (q.kind === 'number' && !empty(v) && Number.isNaN(Number(v))) return `"${q.label}" needs a number.`
  }
  return null
}

/** Keeps only answers to questions that still exist, trimmed and capped. */
export function cleanAnswers(qs: JoinQuestion[], a: Answers): Answers {
  const out: Answers = {}
  for (const q of qs) {
    const v = a[q.id]
    if (empty(v)) continue
    if (q.kind === 'multi') out[q.id] = (Array.isArray(v) ? v : [String(v)]).filter((x) => q.options.includes(x))
    else if (q.kind === 'single') { if (q.options.includes(String(v))) out[q.id] = String(v) }
    else out[q.id] = String(v).trim().slice(0, q.kind === 'long' ? 600 : 120)
  }
  return out
}

export const answerText = (v: string | string[] | undefined) => (v == null ? '' : Array.isArray(v) ? v.join(', ') : v)

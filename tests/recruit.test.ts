import { describe, expect, it } from 'vitest'
import { applicantStage, applicantsCsv, avgScore, canPublish, checkApplication, cleanPicks, counts, slotLeft, type Drive } from '../src/features/recruit/model'

const d: Drive = {
  id: 'd', community_id: 'c', title: 'Fresher drive', description: '', positions: ['Firmware', 'Design', 'Outreach'], max_choices: 2,
  questions: [{ id: 'why', label: 'Why join?', kind: 'long', options: [], required: true }], closes_at: Date.now() + 1e9, status: 'open', result_note: '', created_at: 0,
}

describe('recruitment rules', () => {
  it('keeps picks real, ordered and unique', () => {
    expect(cleanPicks(d, ['Design', 'Nope', 'Design', 'Firmware'])).toEqual(['Design', 'Firmware'])
  })
  it('checks positions and required answers', () => {
    expect(checkApplication(d, [], { why: 'x' })).toBe('Pick at least one position.')
    expect(checkApplication(d, ['Firmware', 'Design', 'Outreach'], { why: 'x' })).toBe('Pick at most 2 positions.')
    expect(checkApplication(d, ['Firmware'], {})).toBe('Please answer "Why join?".')
    expect(checkApplication(d, ['Firmware'], { why: 'robots' })).toBeNull()
  })
  it('hides decisions until results are published', () => {
    expect(applicantStage({ stage: 'rejected', shortlisted_at: null }, { status: 'closed' })).toBe('applied')
    expect(applicantStage({ stage: 'rejected', shortlisted_at: 1 }, { status: 'closed' })).toBe('shortlisted')
    expect(applicantStage({ stage: 'selected', shortlisted_at: 1 }, { status: 'published' })).toBe('selected')
    expect(applicantStage({ stage: 'withdrawn', shortlisted_at: 1 }, { status: 'open' })).toBe('withdrawn')
  })
  it('blocks publishing while people are undecided', () => {
    expect(canPublish([{ stage: 'selected' }, { stage: 'shortlisted' }])).toMatch(/1 person is still/)
    expect(canPublish([{ stage: 'selected' }, { stage: 'rejected' }, { stage: 'withdrawn' }])).toBeNull()
  })
  it('counts, averages and slots', () => {
    expect(counts([{ stage: 'applied' }, { stage: 'applied' }, { stage: 'selected' }]).applied).toBe(2)
    expect(avgScore([{ application_id: 'a', reviewer_id: '1', score: 4, note: '' }, { application_id: 'a', reviewer_id: '2', score: 5, note: '' }], 'a')).toBe(4.5)
    expect(avgScore([], 'a')).toBeNull()
    expect(slotLeft({ id: 's', drive_id: 'd', starts_at: 0, minutes: 15, place: '', capacity: 2 }, [{ slot_id: 's', application_id: 'a' }])).toBe(1)
  })
  it('exports answers safely', () => {
    const csv = applicantsCsv(d, [{ name: '=cmd', app: { id: 'a', drive_id: 'd', user_id: 'u', positions: ['Firmware'], answers: { why: 'robots, mostly' }, stage: 'selected', offered: 'Firmware', shortlisted_at: 1, accepted_at: null, created_at: 0 }, score: 4.5 }])
    expect(csv).toContain("'=cmd")
    expect(csv).toContain('"robots, mostly"')
    expect(csv.split('\r\n')[0]).toContain('Why join?')
  })
})

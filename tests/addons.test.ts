import { describe, expect, it } from 'vitest'
import { afterVerdict, fmtLength, isHttps, moveItem, parseLength, setlistText, shortLink, suggestedAddons, totalLength } from '../src/features/addons/model'

describe('add-ons', () => {
  it('suggests add-ons from club topics', () => {
    expect(suggestedAddons(['Robotics', 'Coding'])).toEqual(['code_review'])
    expect(suggestedAddons(['Photography'])).toEqual(['portfolio'])
    expect(suggestedAddons(['Music'])).toEqual(['setlists'])
    expect(suggestedAddons(['Debate'])).toEqual([])
  })
  it('only takes https links and shortens pull request links', () => {
    expect(isHttps('https://github.com/a/b/pull/3')).toBe(true)
    expect(isHttps('javascript:alert(1)')).toBe(false)
    expect(isHttps('http://x.y')).toBe(false)
    expect(shortLink('https://github.com/vit-robotics/rover/pull/12')).toBe('github.com/vit-robotics/rover #12')
    expect(shortLink('https://gitlab.com/g/p/-/merge_requests/7')).toBe('gitlab.com/g/p #7')
  })
  it('moves review status the same way as the database', () => {
    const r = { status: 'in_review' as const, reviewer_id: 'rev', author_id: 'dev' }
    expect(afterVerdict(r, 'rev', 'changes')).toBe('changes')
    expect(afterVerdict({ ...r, status: 'changes' }, 'dev', 'comment')).toBe('in_review')
    expect(afterVerdict({ ...r, status: 'changes', reviewer_id: null }, 'dev', 'comment')).toBe('open')
    expect(afterVerdict(r, 'rev', 'approve')).toBe('approved')
    expect(afterVerdict(r, 'rev', 'comment')).toBe('in_review')
  })
  it('reads and writes song lengths', () => {
    expect(parseLength('3:45')).toBe(225)
    expect(parseLength('225')).toBe(225)
    expect(parseLength('3m 5s')).toBe(185)
    expect(parseLength('')).toBeNull()
    expect(parseLength('abc')).toBeNull()
    expect(fmtLength(225)).toBe('3:45')
    expect(totalLength([{ seconds: 200 }, { seconds: null }, { seconds: 25 }])).toBe(225)
  })
  it('reorders and prints a setlist', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1])
    expect(moveItem([1, 2, 3], 0, 5)).toEqual([1, 2, 3])
    const txt = setlistText({ id: 's', community_id: 'c', event_id: null, title: 'Riviera', notes: '', created_at: 0,
      songs: [{ id: '1', title: 'Opener', artist: 'Band', key: 'E', bpm: 120, seconds: 240, performers: ['u1'], notes: '' }] }, () => 'Ishi')
    expect(txt).toContain('1. Opener - Band  [E]  120 bpm  4:00  (Ishi)')
    expect(txt).toContain('1 songs · 4:00')
  })
})

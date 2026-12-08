import { describe, expect, it } from 'vitest'
import { toCsv, toIcs } from '../src/core/util'

describe('toCsv', () => {
  it('quotes commas, quotes and new lines, and starts with a BOM', () => {
    const out = toCsv([['a', 'b,c'], ['say "hi"', 'x\ny']])
    expect(out.startsWith('﻿')).toBe(true)
    expect(out.slice(1)).toBe('a,"b,c"\r\n"say ""hi""","x\ny"')
  })
  it('defuses spreadsheet formulas', () => {
    expect(toCsv([['=HYPERLINK("x")', '+1', '-2', '@a']]).slice(1)).toBe(`"'=HYPERLINK(""x"")",'+1,'-2,'@a`)
  })
})

describe('toIcs', () => {
  it('writes a valid single event with escaped text', () => {
    const ics = toIcs({ id: 'e1', title: 'Build, night; 2', description: 'line1\nline2', place: 'Lab', start: Date.UTC(2026, 11, 10, 12, 30) })
    expect(ics).toContain('DTSTART:20261210T123000Z')
    expect(ics).toContain('DTEND:20261210T143000Z')
    expect(ics).toContain('SUMMARY:Build\\, night\\; 2')
    expect(ics).toContain('DESCRIPTION:line1\\nline2')
  })
})

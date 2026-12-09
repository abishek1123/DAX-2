import { describe, expect, it } from 'vitest'
import { MAX_IN_ROOM, offersTo } from '../src/features/calls/mesh'
import { micError } from '../src/features/calls/store'

describe('voice calls', () => {
  it('lets exactly one side of each pair send the offer', () => {
    const keys = ['aarav:x1', 'kabir:q9', 'diya:a0', 'aarav:z7']
    for (const a of keys) for (const b of keys) if (a !== b) expect(offersTo(a, b)).not.toBe(offersTo(b, a))
  })
  it('keeps rooms small enough for peer to peer audio', () => {
    expect(MAX_IN_ROOM).toBeLessThanOrEqual(8)
  })
  it('explains microphone problems in plain words', () => {
    expect(micError({ name: 'NotAllowedError' })).toMatch(/Allow it/)
    expect(micError({ name: 'NotFoundError' })).toMatch(/No microphone/)
    expect(micError({ name: 'NotReadableError' })).toMatch(/another app/)
  })
})

import { describe, expect, it } from 'vitest'
import { authCode, isDesktopApp } from '../src/features/desktop/native'

describe('desktop shell bridge', () => {
  it('is off in a plain browser or test run', () => {
    expect(isDesktopApp()).toBe(false)
  })
  it('reads the sign-in code from a dax:// link', () => {
    expect(authCode('dax://auth?code=abc123')).toEqual({ code: 'abc123' })
    expect(authCode('dax://auth/?code=abc123')).toEqual({ code: 'abc123' })
    expect(authCode('dax://auth#error=access_denied&error_description=User+cancelled')).toEqual({ error: 'User cancelled' })
  })
  it('ignores links that are not sign-in links', () => {
    expect(authCode('dax://club/123')).toBeNull()
    expect(authCode('https://evil.example/auth?code=x')).toBeNull()
    expect(authCode('not a url')).toBeNull()
    expect(authCode('dax://auth')).toBeNull()
  })
})

import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ session: {} }))

import { isGoogleSignInURL, withoutChromiumClientHints } from './google-sign-in'

describe('Google sign-in', () => {
  it('matches only secure Google account pages', () => {
    expect(isGoogleSignInURL('https://accounts.google.com/v3/signin/identifier')).toBe(true)
    expect(isGoogleSignInURL('http://accounts.google.com/')).toBe(false)
    expect(isGoogleSignInURL('https://accounts.google.com.evil.example/')).toBe(false)
    expect(isGoogleSignInURL('https://www.google.com/')).toBe(false)
  })

  it('drops Chromium client hints so requests match the Firefox user agent', () => {
    expect(
      withoutChromiumClientHints({
        Accept: 'text/html',
        'sec-ch-ua': '"Chromium";v="150"',
        'Sec-CH-UA-Platform': '"Linux"',
        'Sec-Fetch-Mode': 'navigate',
      }),
    ).toEqual({ Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate' })
  })
})

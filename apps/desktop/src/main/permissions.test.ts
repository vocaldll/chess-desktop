import { describe, expect, it, vi } from 'vitest'
import { isPermissionAllowed, restrictPermissions } from './permissions'

describe('permission policy', () => {
  it.each(['fullscreen', 'clipboard-sanitized-write'])(
    'allows supported main-frame permission %s',
    (permission) => {
      expect(isPermissionAllowed('chesscom', permission, 'https://www.chess.com/play', true)).toBe(
        true,
      )
    },
  )

  it.each([
    'notifications',
    'media',
    'geolocation',
    'display-capture',
    'clipboard-read',
    'unknown',
  ])('denies unsupported permission %s', (permission) => {
    expect(isPermissionAllowed('lichess', permission, 'https://lichess.org/game', true)).toBe(false)
  })

  it.each([
    ['fullscreen', true],
    ['clipboard-sanitized-write', false],
    ['media', false],
  ])('limits embedded videos to full screen (%s)', (permission, allowed) => {
    expect(
      isPermissionAllowed('lichess', permission, 'https://www.youtube-nocookie.com/embed/1', false),
    ).toBe(allowed)
  })

  it.each([
    'https://chess.com.example.org/',
    'https://lichess.org/',
    'file:///tmp/test',
    'invalid',
  ])('denies requests from untrusted URL %s', (url) => {
    expect(isPermissionAllowed('chesscom', 'fullscreen', url, true)).toBe(false)
  })
})

describe('site sessions', () => {
  it('refuses site notifications because the app sends its own', () => {
    const siteSession = {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
    }
    restrictPermissions(siteSession as never, 'chesscom')

    const details = { requestingUrl: 'https://www.chess.com/', isMainFrame: true }
    const callback = vi.fn()
    siteSession.setPermissionRequestHandler.mock.calls[0][0]({}, 'notifications', callback, details)
    expect(callback).toHaveBeenCalledWith(false)

    const check = siteSession.setPermissionCheckHandler.mock.calls[0][0]
    expect(check({}, 'notifications', 'https://www.chess.com', details)).toBe(false)
    expect(check({}, 'fullscreen', 'https://www.chess.com', details)).toBe(true)
  })
})

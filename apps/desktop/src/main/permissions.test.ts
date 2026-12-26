import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fromPartition: vi.fn(),
}))

vi.mock('electron', () => ({
  session: { fromPartition: mocks.fromPartition },
}))

import { isPermissionAllowed, registerPermissions } from './permissions'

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

describe('permission registration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers request and check handlers for both site partitions', () => {
    const sessions = [
      { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() },
      { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() },
    ]
    mocks.fromPartition.mockReturnValueOnce(sessions[0]).mockReturnValueOnce(sessions[1])

    registerPermissions()

    expect(mocks.fromPartition.mock.calls).toEqual([['persist:chess'], ['persist:lichess']])
    for (const siteSession of sessions) {
      expect(siteSession.setPermissionRequestHandler).toHaveBeenCalledOnce()
      expect(siteSession.setPermissionCheckHandler).toHaveBeenCalledOnce()
    }
  })

  it('refuses site notifications because the app sends its own', () => {
    const siteSession = {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
    }
    mocks.fromPartition.mockReturnValue(siteSession)
    registerPermissions()

    const handler = siteSession.setPermissionRequestHandler.mock.calls[0][0]
    const callback = vi.fn()

    handler({}, 'notifications', callback, {
      requestingUrl: 'https://www.chess.com/',
      isMainFrame: true,
    })

    expect(callback).toHaveBeenCalledWith(false)
  })
})

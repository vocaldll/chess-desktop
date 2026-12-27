import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../shared/settings'

const mocks = vi.hoisted(() => ({
  fromPartition: vi.fn((partition: string) => partition),
  getSettings: vi.fn(),
  restrictPermissions: vi.fn(),
  sendClientHints: vi.fn(),
  trackDownloads: vi.fn(),
}))

vi.mock('electron', () => ({ session: { fromPartition: mocks.fromPartition } }))
vi.mock('./store', () => ({ getSettings: mocks.getSettings }))
vi.mock('./permissions', () => ({ restrictPermissions: mocks.restrictPermissions }))
vi.mock('./client-hints', () => ({ sendClientHints: mocks.sendClientHints }))
vi.mock('./downloads', () => ({ trackDownloads: mocks.trackDownloads }))

describe('site sessions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    mocks.getSettings.mockReturnValue(defaultSettings)
  })

  it('protects each current account once, including ones added later', async () => {
    const { prepareSiteSessions } = await import('./site-sessions')
    prepareSiteSessions(() => null)

    const list = [
      { id: 'main', name: 'Main' },
      { id: 'alt', name: 'Alt' },
    ]
    mocks.getSettings.mockReturnValue({
      ...defaultSettings,
      accounts: { ...defaultSettings.accounts, chesscom: { active: 'alt', list } },
    })
    prepareSiteSessions(() => null)
    prepareSiteSessions(() => null)

    expect(mocks.restrictPermissions.mock.calls).toEqual([
      ['persist:chess', 'chesscom'],
      ['persist:lichess', 'lichess'],
      ['persist:chess-alt', 'chesscom'],
    ])
    expect(mocks.sendClientHints).toHaveBeenCalledTimes(3)
    expect(mocks.trackDownloads).toHaveBeenCalledTimes(3)
  })
})

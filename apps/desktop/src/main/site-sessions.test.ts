import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../shared/settings'

const mocks = vi.hoisted(() => ({
  fromPartition: vi.fn((partition: string) => partition),
  getSettings: vi.fn(),
  getRemovedPartitions: vi.fn(),
  setRemovedPartitions: vi.fn(),
  userData: '',
  restrictPermissions: vi.fn(),
  sendClientHints: vi.fn(),
  trackDownloads: vi.fn(),
}))

vi.mock('electron', () => ({
  app: { getPath: () => mocks.userData },
  session: { fromPartition: mocks.fromPartition },
}))
vi.mock('./store', () => ({
  getSettings: mocks.getSettings,
  getRemovedPartitions: mocks.getRemovedPartitions,
  setRemovedPartitions: mocks.setRemovedPartitions,
}))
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

  describe('files of removed accounts', () => {
    const folder = (name: string) => join(mocks.userData, 'Partitions', name)

    beforeEach(() => {
      mocks.userData = mkdtempSync(join(tmpdir(), 'chess-desktop-accounts-'))
    })

    afterEach(() => rmSync(mocks.userData, { recursive: true, force: true }))

    it('deletes only accounts that were removed and are no longer listed', async () => {
      for (const name of ['chess', 'chess-gone', 'chess-unlisted', 'lichess']) {
        mkdirSync(join(folder(name), 'Local Storage'), { recursive: true })
      }
      mocks.getRemovedPartitions.mockReturnValue(['persist:chess', 'persist:chess-gone'])

      const { deleteRemovedAccounts } = await import('./site-sessions')
      deleteRemovedAccounts()

      expect(existsSync(folder('chess-gone'))).toBe(false)
      for (const name of ['chess', 'chess-unlisted', 'lichess']) {
        expect(existsSync(folder(name))).toBe(true)
      }
      expect(mocks.setRemovedPartitions).toHaveBeenCalledExactlyOnceWith([])
    })
  })
})

import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../shared/settings'

const mocks = vi.hoisted(() => ({
  fromPartition: vi.fn((partition: string): unknown => partition),
  getAllWebContents: vi.fn((): unknown[] => []),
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
  webContents: { getAllWebContents: mocks.getAllWebContents },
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

  describe('workers of the previous account', () => {
    const clearStorageData = vi.fn(async () => undefined)
    const siteSession = { clearStorageData }

    beforeEach(() => {
      mocks.fromPartition.mockReturnValueOnce(siteSession)
    })

    it('stops them without touching other site data', async () => {
      const { stopWorkers } = await import('./site-sessions')
      stopWorkers('persist:chess-alt')

      expect(clearStorageData).toHaveBeenCalledExactlyOnceWith({ storages: ['serviceworkers'] })
    })

    it.each([
      ['stops', 'persist:chess-alt', 1],
      ['keeps', 'persist:chess', 0],
    ])(
      '%s them once the page closes, depending on the account in use',
      async (_, partition, calls) => {
        let close = () => {}
        const once = vi.fn((_event: string, listener: () => void) => (close = listener))
        mocks.getAllWebContents.mockReturnValueOnce([
          { session: 'other' },
          { session: siteSession, once },
        ])
        const { stopWorkers } = await import('./site-sessions')
        stopWorkers(partition)
        expect(clearStorageData).not.toHaveBeenCalled()

        close()
        expect(once).toHaveBeenCalledWith('destroyed', close)
        expect(clearStorageData).toHaveBeenCalledTimes(calls)
      },
    )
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

      const { deleteRemovedPartitions } = await import('./site-sessions')
      deleteRemovedPartitions()

      expect(existsSync(folder('chess-gone'))).toBe(false)
      for (const name of ['chess', 'chess-unlisted', 'lichess']) {
        expect(existsSync(folder(name))).toBe(true)
      }
      expect(mocks.setRemovedPartitions).toHaveBeenCalledExactlyOnceWith([])
    })
  })
})

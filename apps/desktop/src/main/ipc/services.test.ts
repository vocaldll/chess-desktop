import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  handle: vi.fn(),
  on: vi.fn(),
  openExternal: vi.fn(),
  applyVolume: vi.fn(),
  getSiteWebContents: vi.fn(),
  getSettings: vi.fn(),
  getRemovedPartitions: vi.fn(),
  setRemovedPartitions: vi.fn(),
  clearData: vi.fn(),
  gameBlockingSwitch: vi.fn(),
  importGameOnLichess: vi.fn(),
  requestLichessAnalysis: vi.fn(),
  rememberLichessReview: vi.fn(),
  showTestNotification: vi.fn(),
}))

vi.mock('electron', () => ({
  ipcMain: { handle: mocks.handle, on: mocks.on },
  shell: { openExternal: mocks.openExternal },
  session: {
    fromPartition: (partition: string) => ({ clearData: () => mocks.clearData(partition) }),
  },
}))
vi.mock('../audio', () => ({ applyVolume: mocks.applyVolume }))
vi.mock('../game-alerts', () => ({ showTestNotification: mocks.showTestNotification }))
vi.mock('../webview', () => ({
  gameBlockingSwitch: mocks.gameBlockingSwitch,
  getSiteWebContents: mocks.getSiteWebContents,
}))
vi.mock('../store', () => ({
  getSettings: mocks.getSettings,
  getRemovedPartitions: mocks.getRemovedPartitions,
  setRemovedPartitions: mocks.setRemovedPartitions,
}))
vi.mock('../lichess-import', () => ({
  importGameOnLichess: mocks.importGameOnLichess,
  requestLichessAnalysis: mocks.requestLichessAnalysis,
}))
vi.mock('../lichess-review-state', () => ({ rememberLichessReview: mocks.rememberLichessReview }))

import { IPC } from '../../shared/ipc-channels'
import { defaultSettings } from '../../shared/settings'
import { registerAudioIpc } from './audio'
import { registerLichessReviewIpc } from './lichess-review'
import { registerLinksIpc } from './links'
import { registerNotificationsIpc } from './notifications'
import { registerWebviewIpc } from './webview'

type Handler = (...args: unknown[]) => unknown

function registered(mock: typeof mocks.handle | typeof mocks.on, channel: string): Handler {
  const call = mock.mock.calls.find(([registeredChannel]) => registeredChannel === channel)
  if (!call) {
    throw new Error(`Missing handler for ${channel}`)
  }
  return call[1] as Handler
}

describe('supporting IPC services', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getSettings.mockReturnValue(defaultSettings)
    mocks.openExternal.mockResolvedValue(undefined)
  })

  it('routes volume updates to the active site contents', () => {
    const contents = { id: 'site' }
    mocks.getSiteWebContents.mockReturnValue(contents)
    registerAudioIpc(mocks)

    registered(mocks.on, IPC.audio.setVolume)({}, 45)

    expect(mocks.applyVolume).toHaveBeenCalledWith(contents, 45)
  })

  it('tests only known notifications on the active site', () => {
    const window = {} as never
    mocks.getSettings.mockReturnValue({ ...defaultSettings, activeSite: 'lichess' })
    registerNotificationsIpc(mocks, () => window)
    const test = registered(mocks.on, IPC.notifications.test)

    test({}, 'move')
    test({}, 'unknown')

    expect(mocks.showTestNotification).toHaveBeenCalledExactlyOnceWith(window, 'lichess', 'move')
  })

  it('clears only the chosen site', async () => {
    mocks.clearData.mockResolvedValue(undefined)
    registerWebviewIpc(mocks)
    const clearData = registered(mocks.handle, IPC.webview.clearData)

    mocks.getRemovedPartitions.mockReturnValue([])
    await clearData({}, 'lichess')
    expect(mocks.clearData.mock.calls).toEqual([['persist:lichess']])

    await expect(clearData({}, 'example')).rejects.toThrow('Unknown site')
    expect(mocks.clearData).toHaveBeenCalledOnce()
  })

  it('clears every account on a site, or only the chosen one, and marks their files for deletion', async () => {
    const list = [
      { id: 'main', name: 'Main' },
      { id: 'alt', name: 'Alt' },
    ]
    mocks.getSettings.mockReturnValue({
      ...defaultSettings,
      accounts: { ...defaultSettings.accounts, chesscom: { active: 'main', list } },
    })
    mocks.clearData.mockResolvedValue(undefined)
    registerWebviewIpc(mocks)
    const clearData = registered(mocks.handle, IPC.webview.clearData)

    mocks.getRemovedPartitions.mockReturnValue(['persist:lichess-old'])
    await clearData({}, 'chesscom')
    expect(mocks.clearData.mock.calls).toEqual([['persist:chess'], ['persist:chess-alt']])
    expect(mocks.setRemovedPartitions).toHaveBeenCalledExactlyOnceWith([
      'persist:lichess-old',
      'persist:chess',
      'persist:chess-alt',
    ])

    mocks.clearData.mockClear()
    mocks.setRemovedPartitions.mockClear()
    await clearData({}, 'chesscom', 'alt')
    expect(mocks.clearData.mock.calls).toEqual([['persist:chess-alt']])
    expect(mocks.setRemovedPartitions).toHaveBeenCalledExactlyOnceWith([
      'persist:lichess-old',
      'persist:chess-alt',
    ])

    await expect(clearData({}, 'lichess', 'alt')).rejects.toThrow('Unknown account')
    expect(mocks.clearData).toHaveBeenCalledOnce()
  })

  it('checks for a blocking game only on known sites', async () => {
    mocks.gameBlockingSwitch.mockResolvedValue('lichess')
    registerWebviewIpc(mocks)
    const blockingGame = registered(mocks.handle, IPC.webview.gameBlockingSwitch)

    await expect(blockingGame({}, 'lichess')).resolves.toBe('lichess')
    expect(() => blockingGame({}, 'example')).toThrow('Unknown site')
    expect(mocks.gameBlockingSwitch).toHaveBeenCalledExactlyOnceWith('lichess')
  })

  it('opens the repository in the system browser', () => {
    registerLinksIpc(mocks)

    registered(mocks.on, IPC.links.openRepository)()

    expect(mocks.openExternal).toHaveBeenCalledWith('https://github.com/vocaldll/chess-desktop')
  })

  it('opens only the fixed Chess.com help and account destinations', () => {
    registerLinksIpc(mocks)
    registered(mocks.on, IPC.links.signInGuide)({}, 'https://example.com')
    expect(mocks.openExternal).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/support\.chess\.com\/en\/articles\/15905869-/),
    )
    registered(mocks.on, IPC.links.accountSettings)({}, 'https://example.com')
    expect(mocks.openExternal).toHaveBeenLastCalledWith('https://www.chess.com/settings/account')
  })

  it('blocks public imports when only Chess.com is enabled', async () => {
    mocks.getSettings.mockReturnValue({ ...defaultSettings, singleSite: 'chesscom' })
    registerLichessReviewIpc(mocks)
    const start = registered(mocks.handle, IPC.reviewOnLichess.start)

    await expect(start({}, '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 1-0')).rejects.toThrow(
      'Lichess review is disabled',
    )
    expect(mocks.importGameOnLichess).not.toHaveBeenCalled()
  })

  it('validates and imports review PGNs', async () => {
    const pgn = '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 1-0'
    const url = 'https://lichess.org/AbCd1234'
    mocks.importGameOnLichess.mockResolvedValue(url)
    registerLichessReviewIpc(mocks)
    const start = registered(mocks.handle, IPC.reviewOnLichess.start)

    await expect(start({}, 'invalid')).rejects.toThrow('Invalid PGN')
    await expect(start({}, pgn)).resolves.toBe(url)
    expect(mocks.requestLichessAnalysis).toHaveBeenCalledExactlyOnceWith(url)
    expect(mocks.rememberLichessReview).toHaveBeenCalledWith(url)
  })
})

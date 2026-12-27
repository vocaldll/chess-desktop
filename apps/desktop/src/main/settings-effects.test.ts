import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../shared/settings'

const mocks = vi.hoisted(() => ({
  cancelReviews: vi.fn(),
  applyVolume: vi.fn(),
  applyChatVisibility: vi.fn(),
  applyPlayerAnonymity: vi.fn(),
  applyNumberedArrows: vi.fn(),
  applyReviewOnLichess: vi.fn(),
  applyPresenceSettings: vi.fn(),
  activateSite: vi.fn(),
  getSiteWebContents: vi.fn(),
  prepareSiteSessions: vi.fn(),
  stopWorkers: vi.fn(),
  releaseReplacedAccounts: vi.fn(),
}))

vi.mock('./audio', () => ({ applyVolume: mocks.applyVolume }))
vi.mock('./chat-visibility', () => ({ applyChatVisibility: mocks.applyChatVisibility }))
vi.mock('./discord', () => ({ applyPresenceSettings: mocks.applyPresenceSettings }))
vi.mock('./player-anonymity', () => ({ applyPlayerAnonymity: mocks.applyPlayerAnonymity }))
vi.mock('./numbered-arrows', () => ({ applyNumberedArrows: mocks.applyNumberedArrows }))
vi.mock('./lichess-import', () => ({ cancelReviews: mocks.cancelReviews }))
vi.mock('./lichess-review', () => ({ applyReviewOnLichess: mocks.applyReviewOnLichess }))
vi.mock('./site-sessions', () => ({
  prepareSiteSessions: mocks.prepareSiteSessions,
  stopWorkers: mocks.stopWorkers,
}))
vi.mock('./webview', () => ({
  activateSite: mocks.activateSite,
  getSiteWebContents: mocks.getSiteWebContents,
  releaseReplacedAccounts: mocks.releaseReplacedAccounts,
}))

import { applySetting } from './settings-effects'

describe('applySetting', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    ['hideChat', mocks.applyChatVisibility, [true]],
    ['hideOpponent', mocks.applyPlayerAnonymity, [true, false]],
    ['hideRatings', mocks.applyPlayerAnonymity, [false, true]],
    ['numberedArrows', mocks.applyNumberedArrows, [true]],
    ['reviewOnLichess', mocks.applyReviewOnLichess, [true]],
  ] as const)('applies %s to the active site', (key, effect, args) => {
    const contents = {}
    const settings = {
      ...defaultSettings,
      activeSite: 'lichess' as const,
      hideOpponent: false,
      hideRatings: false,
      [key]: true,
    }
    mocks.getSiteWebContents.mockReturnValue(contents)

    applySetting(null, settings, key, defaultSettings)

    expect(effect).toHaveBeenCalledExactlyOnceWith(contents, 'lichess', ...args)
  })

  it.each([
    'discordRpcEnabled',
    'discordActivity',
    'discordGameMode',
    'discordOwnRating',
    'discordOpponentName',
    'discordOpponentRating',
    'discordTimer',
    'hideOpponent',
    'hideRatings',
  ] as const)('refreshes Discord when %s changes', (key) => {
    applySetting(null, defaultSettings, key, defaultSettings)

    expect(mocks.applyPresenceSettings).toHaveBeenCalledExactlyOnceWith(defaultSettings)
  })

  it('prepares the new account before letting go of the old one', () => {
    applySetting(null, defaultSettings, 'accounts', defaultSettings)

    expect(mocks.prepareSiteSessions).toHaveBeenCalledOnce()
    expect(mocks.releaseReplacedAccounts).toHaveBeenCalledOnce()
    expect(mocks.prepareSiteSessions).toHaveBeenCalledBefore(mocks.releaseReplacedAccounts)
  })

  it('ends what the previous account was doing when switching, but not when renaming', () => {
    const withAccount = (active: string, name: string) => ({
      ...defaultSettings,
      accounts: {
        ...defaultSettings.accounts,
        lichess: {
          active,
          list: [
            { id: 'main', name: 'Main' },
            { id: 'alt', name },
          ],
        },
      },
    })

    applySetting(null, withAccount('main', 'New'), 'accounts', withAccount('main', 'Old'))
    expect(mocks.cancelReviews).not.toHaveBeenCalled()
    expect(mocks.stopWorkers).not.toHaveBeenCalled()

    applySetting(null, withAccount('alt', 'New'), 'accounts', withAccount('main', 'New'))
    expect(mocks.cancelReviews).toHaveBeenCalledOnce()
    expect(mocks.stopWorkers.mock.calls.map(([partition]) => partition)).toEqual([
      'persist:lichess',
    ])
  })

  it('applies always on top to the window and zoom to the active site', () => {
    const window = { setAlwaysOnTop: vi.fn() }
    const contents = { setZoomFactor: vi.fn() }
    const settings = {
      ...defaultSettings,
      activeSite: 'lichess' as const,
      alwaysOnTop: true,
      zoom: { chesscom: 80, lichess: 125 },
    }
    mocks.getSiteWebContents.mockReturnValue(contents)

    applySetting(window as never, settings, 'alwaysOnTop', defaultSettings)
    applySetting(window as never, settings, 'zoom', defaultSettings)

    expect(window.setAlwaysOnTop).toHaveBeenCalledExactlyOnceWith(true)
    expect(contents.setZoomFactor).toHaveBeenCalledExactlyOnceWith(1.25)
  })

  it('applies only the effect associated with an individual setting', () => {
    const window = { setAlwaysOnTop: vi.fn() }
    const contents = { setAudioMuted: vi.fn(), setZoomFactor: vi.fn() }
    const settings = { ...defaultSettings, volume: { chesscom: 35, lichess: 70 } }
    mocks.getSiteWebContents.mockReturnValue(contents)

    applySetting(window as never, settings, 'volume', defaultSettings)

    expect(mocks.applyVolume).toHaveBeenCalledWith(contents, 35)
    expect(window.setAlwaysOnTop).not.toHaveBeenCalled()
    expect(contents.setAudioMuted).not.toHaveBeenCalled()
    expect(contents.setZoomFactor).not.toHaveBeenCalled()
    expect(mocks.applyChatVisibility).not.toHaveBeenCalled()
    expect(mocks.applyPlayerAnonymity).not.toHaveBeenCalled()
    expect(mocks.applyNumberedArrows).not.toHaveBeenCalled()
    expect(mocks.applyReviewOnLichess).not.toHaveBeenCalled()
    expect(mocks.applyPresenceSettings).not.toHaveBeenCalled()
  })

  it('gives each loaded site its own volume', () => {
    const pages = { chesscom: { id: 1 }, lichess: { id: 2 } }
    mocks.getSiteWebContents.mockImplementation((site: 'chesscom' | 'lichess' = 'chesscom') => {
      return pages[site]
    })

    applySetting(
      null,
      { ...defaultSettings, volume: { chesscom: 35, lichess: 70 } },
      'volume',
      defaultSettings,
    )

    expect(mocks.applyVolume.mock.calls).toEqual([
      [pages.chesscom, 35],
      [pages.lichess, 70],
    ])
  })

  it('defers active-site webview effects until the new webview is ready', () => {
    const contents = { setAudioMuted: vi.fn(), setZoomFactor: vi.fn() }
    const settings = { ...defaultSettings, activeSite: 'lichess' as const }
    mocks.getSiteWebContents.mockReturnValue(contents)

    applySetting(null, settings, 'activeSite', defaultSettings)

    expect(mocks.activateSite).toHaveBeenCalledWith(null)
    expect(mocks.applyPresenceSettings).toHaveBeenCalledWith(settings)
    expect(contents.setAudioMuted).not.toHaveBeenCalled()
    expect(contents.setZoomFactor).not.toHaveBeenCalled()
    expect(mocks.applyVolume).not.toHaveBeenCalled()
    expect(mocks.applyNumberedArrows).not.toHaveBeenCalled()
  })
})

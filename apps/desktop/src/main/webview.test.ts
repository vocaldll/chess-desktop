import type { WebContents } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { coerceSiteAccounts } from '../shared/accounts'
import { SITES } from '../shared/sites'

const mocks = vi.hoisted(() => ({
  appOn: vi.fn(),
  openExternal: vi.fn(),
  showMessageBoxSync: vi.fn(),
  getSettings: vi.fn(),
  applyVolume: vi.fn(),
  applyChatVisibility: vi.fn(),
  applyPlayerAnonymity: vi.fn(),
  applyNumberedArrows: vi.fn(),
  applyReviewOnLichess: vi.fn(),
  rejectCookieBanners: vi.fn(),
  updatePresenceLocation: vi.fn(),
  clearPresenceLocation: vi.fn(),
  probeGameRole: vi.fn(),
  probeOwnTurn: vi.fn(),
  probeGameMode: vi.fn(),
  probeGameInfo: vi.fn(),
  probePuzzleRating: vi.fn(),
  showGameNotification: vi.fn(),
  clearGameAlerts: vi.fn(),
  updatePlayingState: vi.fn(),
}))

vi.mock('electron', () => ({
  app: { on: mocks.appOn },
  dialog: { showMessageBoxSync: mocks.showMessageBoxSync },
  session: { fromPartition: (partition: string) => partition },
  shell: { openExternal: mocks.openExternal },
}))

vi.mock('./store', () => ({
  getSettings: mocks.getSettings,
}))

vi.mock('./audio', () => ({ applyVolume: mocks.applyVolume }))
vi.mock('./chat-visibility', () => ({ applyChatVisibility: mocks.applyChatVisibility }))
vi.mock('./consent', () => ({ rejectCookieBanners: mocks.rejectCookieBanners }))
vi.mock('./discord', () => ({
  updatePresenceLocation: mocks.updatePresenceLocation,
  clearPresenceLocation: mocks.clearPresenceLocation,
}))
vi.mock('./game-role', () => ({
  probeGame: async (...args: unknown[]) => {
    const [role, ownTurn, info] = await Promise.all([
      mocks.probeGameRole(...args),
      mocks.probeOwnTurn(...args),
      mocks.probeGameInfo(...args),
    ])
    return { role, ownTurn, info }
  },
  probeOwnTurn: mocks.probeOwnTurn,
  probeGameMode: mocks.probeGameMode,
  probePuzzleRating: mocks.probePuzzleRating,
}))
vi.mock('./game-alerts', () => ({
  showGameNotification: mocks.showGameNotification,
  clearGameAlerts: mocks.clearGameAlerts,
}))
vi.mock('./keep-awake', () => ({ updatePlayingState: mocks.updatePlayingState }))
vi.mock('./player-anonymity', () => ({ applyPlayerAnonymity: mocks.applyPlayerAnonymity }))
vi.mock('./numbered-arrows', () => ({ applyNumberedArrows: mocks.applyNumberedArrows }))
vi.mock('./lichess-review', () => ({ applyReviewOnLichess: mocks.applyReviewOnLichess }))

type Handler = (...args: unknown[]) => void

class FakeContents {
  readonly handlers = new Map<string, Handler[]>()
  readonly setUserAgent = vi.fn()
  readonly isLoadingMainFrame = vi.fn().mockReturnValue(false)
  readonly setAudioMuted = vi.fn()
  readonly setWindowOpenHandler = vi.fn()
  readonly setZoomFactor = vi.fn()
  readonly loadURL = vi.fn().mockResolvedValue(undefined)
  readonly navigationHistory = {
    canGoBack: vi.fn(),
    canGoForward: vi.fn(),
    goBack: vi.fn(),
    goForward: vi.fn(),
  }
  destroyed = false
  session = SITES.chesscom.partition
  url = 'https://www.chess.com/home'

  getType(): string {
    return 'webview'
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  getURL(): string {
    return this.url
  }

  on(event: string, handler: Handler): this {
    const handlers = this.handlers.get(event) ?? []
    handlers.push(handler)
    this.handlers.set(event, handlers)
    return this
  }

  emit(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) {
      handler(...args)
    }
  }
}

function click(contents: FakeContents): void {
  contents.emit('before-mouse-event', {}, { type: 'mouseUp' })
}

async function configure(contents: FakeContents, send = vi.fn()) {
  const webview = await import('./webview')
  const window = {
    webContents: { send },
    isFocused: vi.fn().mockReturnValue(true),
    isDestroyed: vi.fn().mockReturnValue(false),
    flashFrame: vi.fn(),
    on: vi.fn(),
  }
  webview.registerWebviewHandling(() => window as never)

  const created = mocks.appOn.mock.calls.find(([event]) => event === 'web-contents-created')?.[1]
  if (!created) {
    throw new Error('web-contents-created handler was not registered')
  }

  created({}, contents as unknown as WebContents)
  return { send, webview, window }
}

Object.defineProperty(process.versions, 'chrome', { value: '156.0.8078.129' })

describe('webview event scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    mocks.openExternal.mockResolvedValue(undefined)
    mocks.getSettings.mockReturnValue({
      activeSite: 'chesscom',
      accounts: coerceSiteAccounts(null),
      soundMuted: false,
      hideChat: false,
      hideOpponent: true,
      hideRatings: true,
      numberedArrows: true,
      reviewOnLichess: true,
      volume: { chesscom: 100, lichess: 60 },
      zoom: { chesscom: 100, lichess: 100 },
    })
    mocks.probeGameRole.mockResolvedValue('unknown')
    mocks.probeOwnTurn.mockResolvedValue(false)
    mocks.probeGameMode.mockResolvedValue('Blitz 5+5')
    mocks.probeGameInfo.mockResolvedValue(null)
  })

  it('reports only the major browser version, like Chrome', async () => {
    const contents = new FakeContents()
    await configure(contents)

    expect(contents.setUserAgent).toHaveBeenCalledWith(
      expect.stringMatching(/ Chrome\/156\.0\.0\.0 Safari\/537\.36$/),
    )
  })

  it('detects a game on the other site when checking whether closing is safe', async () => {
    const contents = new FakeContents()
    contents.url = 'https://www.chess.com/game/live/123456'
    const { webview } = await configure(contents)
    mocks.getSettings.mockReturnValue({ activeSite: 'lichess' })
    mocks.probeGameRole.mockResolvedValue('playing')

    expect(await webview.hasOngoingGame()).toBe(true)

    mocks.probeGameRole.mockResolvedValue('finished')
    expect(await webview.hasOngoingGame()).toBe(false)
    mocks.probeGameRole.mockResolvedValue('spectating')
    expect(await webview.hasOngoingGame()).toBe(false)
  })

  it('keeps an unresolved or live background game until it is safe to release', async () => {
    const contents = new FakeContents()
    contents.url = 'https://www.chess.com/game/live/123456'
    const { webview } = await configure(contents)
    mocks.getSettings.mockReturnValue({ activeSite: 'lichess' })
    mocks.probeGameRole
      .mockResolvedValueOnce('unknown')
      .mockResolvedValueOnce('playing')
      .mockResolvedValueOnce('finished')
    expect(await webview.canUnloadSite('chesscom')).toBe(false)
    expect(await webview.canUnloadSite('chesscom')).toBe(false)
    expect(await webview.canUnloadSite('chesscom')).toBe(true)
  })

  it('lets the player leave a correspondence game', async () => {
    mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), keepSitesLoaded: false })
    const contents = new FakeContents()
    contents.url = 'https://www.chess.com/game/daily/123456'
    mocks.probeGameRole.mockResolvedValue('playing')
    mocks.probeGameInfo.mockResolvedValue({ correspondence: true })
    const { webview, send } = await configure(contents)
    contents.emit('did-navigate', {}, contents.url)
    await vi.waitFor(() =>
      expect(mocks.updatePresenceLocation).toHaveBeenLastCalledWith(
        expect.objectContaining({ role: 'playing' }),
      ),
    )

    expect(mocks.updatePlayingState).not.toHaveBeenCalledWith(true)
    expect(send).not.toHaveBeenCalled()
    expect(webview.isPlayingOnSite('chesscom')).toBe(false)
    expect(await webview.hasOngoingGame()).toBe(false)
    expect(await webview.gameBlockingSwitch('lichess')).toBeNull()

    mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), activeSite: 'lichess' })
    expect(await webview.canUnloadSite('chesscom')).toBe(true)
  })

  it('stops treating a game as live once the page shows it is correspondence', async () => {
    vi.useFakeTimers()
    try {
      const contents = new FakeContents()
      contents.url = 'https://lichess.org/Ab12Cd34EfGh'
      mocks.probeGameRole.mockResolvedValue('playing')
      mocks.probeGameInfo.mockResolvedValue({ correspondence: false })
      await configure(contents)
      contents.emit('did-navigate', {}, contents.url)
      await vi.advanceTimersByTimeAsync(0)
      expect(mocks.updatePlayingState).toHaveBeenLastCalledWith(true)

      mocks.probeGameInfo.mockResolvedValue({ correspondence: true })
      await vi.advanceTimersByTimeAsync(3_000)
      expect(mocks.updatePlayingState).toHaveBeenLastCalledWith(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not probe destroyed webviews when checking ongoing games', async () => {
    const contents = new FakeContents()
    const { webview } = await configure(contents)
    contents.destroyed = true

    expect(await webview.hasOngoingGame()).toBe(false)
    expect(mocks.probeGameRole).not.toHaveBeenCalled()
  })

  it('ignores loading and navigation events from a superseded webview', async () => {
    const first = new FakeContents()
    const second = new FakeContents()
    const send = vi.fn()

    await configure(first, send)
    await configure(second, send)

    first.emit('did-start-loading')
    first.emit('did-stop-loading')
    first.emit('did-navigate', {}, first.url)

    expect(send).not.toHaveBeenCalled()

    second.emit('did-start-loading')
    second.emit('did-stop-loading')
    second.emit('did-navigate', {}, second.url)

    expect(send.mock.calls).toEqual([['webview:load-start'], ['webview:load-stop']])
  })

  it('clears the active contents only when the current webview is destroyed', async () => {
    const first = new FakeContents()
    const second = new FakeContents()

    const { webview } = await configure(first)
    await configure(second)
    first.destroyed = true
    first.emit('destroyed')

    expect(webview.getSiteWebContents()).toBe(second)

    second.destroyed = true
    second.emit('destroyed')
    expect(webview.getSiteWebContents()).toBeNull()
    expect(mocks.updatePlayingState).toHaveBeenCalledWith(false)
  })

  it('targets the selected site while a different site webview remains alive', async () => {
    const settings = {
      activeSite: 'chesscom' as 'chesscom' | 'lichess',
      soundMuted: false,
      hideChat: false,
      hideOpponent: true,
      hideRatings: true,
      numberedArrows: true,
      reviewOnLichess: true,
      volume: { chesscom: 100, lichess: 60 },
      zoom: { chesscom: 100, lichess: 100 },
    }
    mocks.getSettings.mockReturnValue(settings)
    const chesscom = new FakeContents()
    const lichess = new FakeContents()
    lichess.url = 'https://lichess.org/'
    const send = vi.fn()

    const { webview } = await configure(chesscom, send)
    await configure(lichess, send)

    expect(webview.getSiteWebContents()).toBe(chesscom)

    settings.activeSite = 'lichess'
    webview.activateSite({ webContents: { send } } as never)
    expect(webview.getSiteWebContents()).toBe(lichess)

    chesscom.emit('dom-ready')
    lichess.emit('dom-ready')
    expect(mocks.applyVolume).toHaveBeenCalledWith(chesscom, 100)
    expect(mocks.applyVolume).toHaveBeenCalledWith(lichess, 60)

    send.mockClear()
    chesscom.emit('did-start-loading')
    lichess.emit('did-start-loading')
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith('webview:load-start')

    const navigation = { preventDefault: vi.fn() }
    chesscom.emit('will-navigate', navigation, 'https://www.chess.com/game/123')
    expect(navigation.preventDefault).not.toHaveBeenCalled()
    expect(mocks.openExternal).not.toHaveBeenCalled()
  })

  it('blocks disabled site attachments and restores review buttons when both sites return', async () => {
    const settings = mocks.getSettings()
    mocks.getSettings.mockReturnValue({ ...settings, singleSite: 'chesscom' })
    const contents = new FakeContents()
    const { webview } = await configure(contents)
    const host = new FakeContents()
    webview.hardenWebviewAttachment(host as unknown as WebContents)
    const event = { preventDefault: vi.fn() }
    host.emit('will-attach-webview', event, { partition: SITES.lichess.partition }, {})
    expect(event.preventDefault).toHaveBeenCalledOnce()

    contents.emit('dom-ready')
    expect(mocks.applyReviewOnLichess).toHaveBeenCalledWith(contents, 'chesscom', false, true)
    mocks.getSettings.mockReturnValue(settings)
    webview.activateSite(null)
    expect(mocks.applyReviewOnLichess).toHaveBeenLastCalledWith(contents, 'chesscom', true, false)
  })

  it('hardens attachment preferences and replaces untrusted initial URLs', async () => {
    const host = new FakeContents()
    const webview = await import('./webview')
    webview.hardenWebviewAttachment(host as unknown as WebContents)
    const preferences: Record<string, unknown> = {
      nodeIntegration: true,
      partition: SITES.chesscom.partition,
    }
    const params = { src: 'https://example.com/' }

    host.emit('will-attach-webview', {}, preferences, params)

    expect(preferences).toMatchObject({
      nodeIntegration: false,
      contextIsolation: true,
    })
    expect(String(preferences.preload)).toMatch(/preload[\\/]webview\.js$/)
    expect(params.src).toBe('https://www.chess.com/')

    params.src = 'https://www.chess.com/puzzles'
    host.emit('will-attach-webview', {}, preferences, params)
    expect(params.src).toBe('https://www.chess.com/puzzles')

    preferences.partition = SITES.lichess.partition
    host.emit('will-attach-webview', {}, preferences, params)
    expect(params.src).toBe(SITES.lichess.startUrl)
    params.src = 'https://lichess.org/training'
    host.emit('will-attach-webview', {}, preferences, params)
    expect(params.src).toBe('https://lichess.org/training')
  })

  it("loads only each site's current account", async () => {
    const list = [
      { id: 'main', name: 'Main' },
      { id: 'alt', name: 'Alt' },
    ]
    mocks.getSettings.mockReturnValue({
      ...mocks.getSettings(),
      accounts: { ...coerceSiteAccounts(null), chesscom: { active: 'alt', list } },
    })
    const host = new FakeContents()
    const webview = await import('./webview')
    webview.hardenWebviewAttachment(host as unknown as WebContents)
    const blocked = (partition?: string) => {
      const event = { preventDefault: vi.fn() }
      host.emit('will-attach-webview', event, { partition }, { src: 'https://www.chess.com/' })
      return event.preventDefault.mock.calls.length > 0
    }

    expect(blocked('persist:chess-alt')).toBe(false)
    expect(blocked('persist:lichess')).toBe(false)
    expect(blocked('persist:chess')).toBe(true)
    expect(blocked('persist:chess-unknown')).toBe(true)
    expect(blocked()).toBe(true)
  })

  it('stops following the page of an account as soon as it is replaced', async () => {
    const contents = new FakeContents()
    contents.url = 'https://www.chess.com/puzzles'
    const { webview, window } = await configure(contents)
    contents.emit('did-navigate', {}, contents.url)

    webview.releaseReplacedAccounts(window as never)
    expect(mocks.clearPresenceLocation).not.toHaveBeenCalled()

    const settings = mocks.getSettings()
    const chesscom = { active: 'alt', list: [{ id: 'alt', name: 'Alt' }] }
    mocks.getSettings.mockReturnValue({
      ...settings,
      accounts: { ...settings.accounts, chesscom },
    })
    webview.releaseReplacedAccounts(window as never)

    expect(mocks.clearPresenceLocation).toHaveBeenCalledExactlyOnceWith('chesscom')
    expect(webview.getSiteWebContents('chesscom')).toBeNull()

    mocks.updatePresenceLocation.mockClear()
    contents.emit('did-navigate', {}, 'https://www.chess.com/play')
    expect(mocks.updatePresenceLocation).not.toHaveBeenCalled()
  })

  it('keeps same-site popups internal and sends external URLs to the browser', async () => {
    const contents = new FakeContents()
    await configure(contents)
    const openWindow = contents.setWindowOpenHandler.mock.calls[0][0]

    expect(openWindow({ url: 'https://www.chess.com/puzzles' })).toEqual({ action: 'deny' })
    expect(contents.loadURL).toHaveBeenCalledWith('https://www.chess.com/puzzles')

    click(contents)
    expect(openWindow({ url: 'https://example.com/' })).toEqual({ action: 'deny' })
    expect(mocks.openExternal).toHaveBeenCalledWith('https://example.com/')
  })

  it.each([
    ['a click', 'before-mouse-event', 'mouseUp'],
    ['a key press', 'before-input-event', 'keyDown'],
    ['a tap', 'input-event', 'gestureTap'],
  ])('only lets a page open the browser shortly after %s', async (_label, event, type) => {
    vi.useFakeTimers()
    try {
      const contents = new FakeContents()
      await configure(contents)
      const openWindow = contents.setWindowOpenHandler.mock.calls[0][0]
      const tryToLeave = () => {
        openWindow({ url: 'https://example.com/popup' })
        contents.emit('will-navigate', { preventDefault: vi.fn() }, 'https://example.com/page')
      }

      contents.emit('before-mouse-event', {}, { type: 'mouseMove' })
      tryToLeave()
      expect(mocks.openExternal).not.toHaveBeenCalled()

      contents.emit(event, {}, { type })
      tryToLeave()
      expect(mocks.openExternal).toHaveBeenCalledTimes(2)

      vi.advanceTimersByTime(5_000)
      tryToLeave()
      expect(mocks.openExternal).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  describe('links to the other site', () => {
    const lichessLink = 'https://lichess.org/Ab12Cd34'

    function clickLink(contents: FakeContents, url: string): void {
      click(contents)
      const openWindow = contents.setWindowOpenHandler.mock.calls[0][0]
      expect(openWindow({ url })).toEqual({ action: 'deny' })
    }

    it.each([
      ['a new window', lichessLink],
      ['a new window', 'http://lichess.org/Ab12Cd34'],
      ['the same page', lichessLink],
    ])('opens a link from %s to %s in the app', async (opener, url) => {
      const contents = new FakeContents()
      const { send } = await configure(contents)

      if (opener === 'a new window') {
        clickLink(contents, url)
      } else {
        const event = { preventDefault: vi.fn() }
        contents.emit('will-navigate', event, url)
        expect(event.preventDefault).toHaveBeenCalledOnce()
      }

      await vi.waitFor(() =>
        expect(send).toHaveBeenCalledExactlyOnceWith('webview:open-link', {
          siteId: 'lichess',
          url: lichessLink,
        }),
      )
      expect(contents.loadURL).not.toHaveBeenCalled()
      expect(mocks.openExternal).not.toHaveBeenCalled()
    })

    it('uses the browser when the other site is turned off', async () => {
      mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), singleSite: 'chesscom' })
      const contents = new FakeContents()
      const { send } = await configure(contents)

      clickLink(contents, lichessLink)

      await vi.waitFor(() => expect(mocks.openExternal).toHaveBeenCalledWith(lichessLink))
      expect(send).not.toHaveBeenCalled()
    })

    it('uses the browser for a page that is not on screen', async () => {
      const contents = new FakeContents()
      const { send } = await configure(contents)
      mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), activeSite: 'lichess' })

      clickLink(contents, lichessLink)

      await vi.waitFor(() => expect(mocks.openExternal).toHaveBeenCalledWith(lichessLink))
      expect(send).not.toHaveBeenCalled()
    })

    it.each([
      ['playing', false],
      ['finished', true],
    ])('checks a Lichess game that is %s before replacing it', async (role, opensInApp) => {
      const contents = new FakeContents()
      const { send } = await configure(contents)
      const lichess = new FakeContents()
      lichess.url = 'https://lichess.org/Zz98Yy76Xx54'
      await configure(lichess, send)
      mocks.probeGameRole.mockResolvedValue(role)

      clickLink(contents, lichessLink)

      if (opensInApp) {
        await vi.waitFor(() => expect(send).toHaveBeenCalledOnce())
        expect(mocks.openExternal).not.toHaveBeenCalled()
      } else {
        await vi.waitFor(() => expect(mocks.openExternal).toHaveBeenCalledWith(lichessLink))
        expect(send).not.toHaveBeenCalled()
      }
    })

    it.each([
      [false, 'chesscom'],
      [true, null],
    ])(
      'protects the game being left when keeping sites loaded is %s',
      async (keepSitesLoaded, blockedBy) => {
        mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), keepSitesLoaded })
        const contents = new FakeContents()
        contents.url = 'https://www.chess.com/game/live/123456'
        mocks.probeGameRole.mockResolvedValue('playing')
        const { webview } = await configure(contents)
        contents.emit('did-navigate', {}, contents.url)
        await vi.waitFor(() => expect(webview.isPlayingOnSite('chesscom')).toBe(true))

        expect(await webview.gameBlockingSwitch('lichess')).toBe(blockedBy)
      },
    )
  })

  describe('switching to a site that is already open', () => {
    async function openLichess(url: string) {
      mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), keepSitesLoaded: true })
      const lichess = new FakeContents()
      lichess.url = url
      const { webview } = await configure(lichess)
      return { lichess, webview }
    }

    it('does not mistake a loading page for a game', async () => {
      const { lichess, webview } = await openLichess('https://lichess.org/')
      lichess.isLoadingMainFrame.mockReturnValue(true)

      expect(await webview.gameBlockingSwitch('lichess')).toBeNull()
    })

    it('does not mistake a challenge waiting for an opponent for a game', async () => {
      const { webview } = await openLichess('https://lichess.org/Ab12Cd34')

      expect(await webview.gameBlockingSwitch('lichess')).toBeNull()
    })

    it.each([
      ['playing', 'lichess'],
      ['finished', null],
    ])('checks a game page that is still loading (%s)', async (role, blockedBy) => {
      const { lichess, webview } = await openLichess('https://lichess.org/Ab12Cd34EfGh')
      lichess.isLoadingMainFrame.mockReturnValue(true)
      mocks.probeGameRole.mockResolvedValue(role)

      expect(await webview.gameBlockingSwitch('lichess')).toBe(blockedBy)
    })

    it('protects a live game when the page stops answering', async () => {
      const { lichess, webview } = await openLichess('https://lichess.org/Ab12Cd34')
      mocks.probeGameRole.mockResolvedValue('playing')
      lichess.emit('did-navigate', {}, lichess.url)
      await vi.waitFor(() => expect(webview.isPlayingOnSite('lichess')).toBe(true))
      mocks.probeGameRole.mockResolvedValue('unknown')

      expect(await webview.gameBlockingSwitch('lichess')).toBe('lichess')
    })
  })

  it('contains failed same-site popup navigation', async () => {
    const contents = new FakeContents()
    contents.loadURL.mockRejectedValue(new Error('navigation failed'))
    await configure(contents)
    const openWindow = contents.setWindowOpenHandler.mock.calls[0][0]

    expect(openWindow({ url: 'https://www.chess.com/puzzles' })).toEqual({ action: 'deny' })
    await Promise.resolve()

    expect(contents.loadURL).toHaveBeenCalledOnce()
  })

  it('blocks external top-level navigation and reapplies page settings on readiness', async () => {
    const contents = new FakeContents()
    await configure(contents)
    const event = { preventDefault: vi.fn() }

    click(contents)
    contents.emit('will-navigate', event, 'https://example.com/')
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(mocks.openExternal).toHaveBeenCalledWith('https://example.com/')

    contents.emit('dom-ready')
    expect(contents.setZoomFactor).toHaveBeenCalledWith(1)
    expect(mocks.applyVolume).toHaveBeenCalledWith(contents, 100)
    expect(mocks.applyNumberedArrows).toHaveBeenCalledWith(contents, 'chesscom', true)
    expect(mocks.applyReviewOnLichess).toHaveBeenCalledWith(contents, 'chesscom', true, true)
    expect(mocks.rejectCookieBanners).toHaveBeenCalledWith(contents)
  })

  it('zooms the page on screen with Ctrl and the mouse wheel', async () => {
    const contents = new FakeContents()
    const { send } = await configure(contents)

    contents.emit('zoom-changed', {}, 'in')
    contents.emit('zoom-changed', {}, 'out')
    expect(send.mock.calls).toEqual([
      ['shortcuts:triggered', 'zoom-in'],
      ['shortcuts:triggered', 'zoom-out'],
    ])

    mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), activeSite: 'lichess' })
    contents.emit('zoom-changed', {}, 'in')
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('handles mouse navigation commands through the active history', async () => {
    const webview = await import('./webview')
    const handlers = new Map<string, Handler>()
    const window = { on: (event: string, handler: Handler) => handlers.set(event, handler) }
    const contents = new FakeContents()
    contents.navigationHistory.canGoBack.mockReturnValue(true)
    contents.navigationHistory.canGoForward.mockReturnValue(true)
    await configure(contents)
    webview.registerAppCommands(window as never)

    handlers.get('app-command')?.({}, 'browser-backward')
    handlers.get('app-command')?.({}, 'browser-forward')

    expect(contents.navigationHistory.goBack).toHaveBeenCalledOnce()
    expect(contents.navigationHistory.goForward).toHaveBeenCalledOnce()
  })

  describe('pages that ask before they are left', () => {
    it.each([
      ['Leave', 1, true],
      ['Stay', 0, false],
    ])('follows the answer %s', async (_label, answer, leaves) => {
      mocks.showMessageBoxSync.mockReturnValue(answer)
      const contents = new FakeContents()
      const { window } = await configure(contents)
      const event = { preventDefault: vi.fn() }

      contents.emit('will-prevent-unload', event)

      expect(mocks.showMessageBoxSync).toHaveBeenCalledExactlyOnceWith(
        window,
        expect.objectContaining({ message: 'Leave this page?', cancelId: 0 }),
      )
      expect(event.preventDefault).toHaveBeenCalledTimes(leaves ? 1 : 0)
    })

    it('warns about the clock during a live game', async () => {
      const contents = new FakeContents()
      contents.url = 'https://lichess.org/Ab12Cd34EfGh'
      mocks.probeGameRole.mockResolvedValue('playing')
      const { webview } = await configure(contents)
      contents.emit('did-navigate', {}, contents.url)
      await vi.waitFor(() => expect(webview.isPlayingOnSite('lichess')).toBe(true))

      contents.emit('will-prevent-unload', { preventDefault: vi.fn() })

      expect(mocks.showMessageBoxSync).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ message: 'Leave your game?' }),
      )
    })
  })

  it('hides page content as soon as a new page opens', async () => {
    const contents = new FakeContents()
    await configure(contents)

    contents.emit('did-navigate', {}, 'https://www.chess.com/game/123')
    expect(mocks.applyChatVisibility).toHaveBeenCalledWith(contents, 'chesscom', false, true)
    expect(mocks.applyPlayerAnonymity).toHaveBeenCalledWith(contents, 'chesscom', true, true, true)

    contents.emit('dom-ready')
    contents.emit('did-navigate-in-page', {}, 'https://www.chess.com/game/456', true)
    expect(mocks.applyChatVisibility).toHaveBeenCalledOnce()
    expect(mocks.applyPlayerAnonymity).toHaveBeenCalledOnce()
  })

  it('publishes a probed playing role for active games', async () => {
    const contents = new FakeContents()
    contents.url = 'https://www.chess.com/game/123'
    mocks.probeGameRole.mockResolvedValue('playing')
    await configure(contents)

    contents.emit('did-navigate', {}, contents.url)

    await vi.waitFor(() => {
      expect(mocks.updatePresenceLocation).toHaveBeenCalledWith({
        siteId: 'chesscom',
        url: contents.url,
        role: 'playing',
        game: null,
      })
    })
    expect(mocks.updatePlayingState).toHaveBeenCalledWith(true)

    contents.destroyed = true
    contents.emit('destroyed')
    expect(mocks.clearPresenceLocation).toHaveBeenCalledExactlyOnceWith('chesscom')
  })

  it('keeps tracking a game after switching sites until it ends', async () => {
    vi.useFakeTimers()
    try {
      const settings = { ...mocks.getSettings(), activeSite: 'chesscom' }
      mocks.getSettings.mockReturnValue(settings)
      const chesscom = new FakeContents()
      const lichess = new FakeContents()
      chesscom.url = 'https://www.chess.com/game/123'
      lichess.url = 'https://lichess.org/'
      const { webview, send, window } = await configure(chesscom)
      await configure(lichess, send)

      mocks.probeGameRole.mockResolvedValue('playing')
      chesscom.emit('did-navigate', {}, chesscom.url)
      await vi.advanceTimersByTimeAsync(0)
      expect(mocks.updatePlayingState).toHaveBeenLastCalledWith(true)
      expect(webview.isPlayingOnSite('chesscom')).toBe(true)
      expect(webview.isPlayingOnSite('lichess')).toBe(false)

      settings.activeSite = 'lichess'
      webview.activateSite(window as never)
      lichess.emit('did-navigate', {}, 'https://lichess.org/training')
      expect(mocks.updatePlayingState).toHaveBeenLastCalledWith(true)
      expect(mocks.updatePresenceLocation).toHaveBeenLastCalledWith({
        siteId: 'lichess',
        url: 'https://lichess.org/training',
        role: 'unknown',
        game: null,
        puzzleRating: null,
      })

      mocks.probeGameRole.mockResolvedValue('finished')
      await vi.advanceTimersByTimeAsync(6_000)
      expect(mocks.updatePlayingState).toHaveBeenLastCalledWith(false)
      expect(mocks.updatePresenceLocation).toHaveBeenLastCalledWith({
        siteId: 'chesscom',
        url: chesscom.url,
        role: 'finished',
        game: null,
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('publishes game details as they load and times each game on the same page', async () => {
    vi.useFakeTimers({ now: 1_000 })
    try {
      const contents = new FakeContents()
      contents.url = 'https://www.chess.com/play/computer'
      const loading = { mode: 'Rapid 10+5', opponent: null }
      const loaded = { mode: 'Rapid 10+5', opponent: 'SomePlayer' }
      const publishedGame = () => mocks.updatePresenceLocation.mock.lastCall?.[0].game
      mocks.probeGameRole.mockResolvedValue('playing')
      mocks.probeGameInfo.mockResolvedValue(loading)
      await configure(contents)

      contents.emit('did-navigate', {}, contents.url)
      await vi.advanceTimersByTimeAsync(0)
      expect(publishedGame()).toEqual({ ...loading, startedAt: 1_000 })

      mocks.probeGameInfo.mockResolvedValue(loaded)
      await vi.advanceTimersByTimeAsync(3_000)
      expect(publishedGame()).toEqual({ ...loaded, startedAt: 1_000 })

      mocks.probeGameRole.mockResolvedValue('spectating')
      await vi.advanceTimersByTimeAsync(6_000)
      expect(publishedGame()).toBeNull()

      mocks.probeGameRole.mockResolvedValue('playing')
      await vi.advanceTimersByTimeAsync(3_000)
      expect(publishedGame()).toEqual({ ...loaded, startedAt: 13_000 })
    } finally {
      vi.useRealTimers()
    }
  })

  describe('puzzle ratings', () => {
    const published = () => mocks.updatePresenceLocation.mock.lastCall?.[0]

    beforeEach(() => {
      vi.useFakeTimers()
      mocks.probePuzzleRating.mockResolvedValue('2100')
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    async function openPuzzles(settings: object) {
      mocks.getSettings.mockReturnValue({
        ...mocks.getSettings(),
        activeSite: 'lichess',
        discordActivity: true,
        hideRatings: false,
        ...settings,
      })
      const contents = new FakeContents()
      contents.url = 'https://lichess.org/training'
      await configure(contents)
      contents.emit('did-navigate', {}, contents.url)
      await vi.advanceTimersByTimeAsync(3_000)
      return contents
    }

    it('keeps the rating between puzzles and drops it on other pages', async () => {
      const contents = await openPuzzles({ discordRpcEnabled: true, discordOwnRating: true })
      expect(published()).toMatchObject({ puzzleRating: '2100' })

      contents.emit('did-navigate-in-page', {}, 'https://lichess.org/training/mix/Ab12C', true)
      expect(published()).toMatchObject({
        url: expect.stringContaining('/mix/'),
        puzzleRating: '2100',
      })

      contents.emit('did-navigate', {}, 'https://lichess.org/storm')
      expect(published()).not.toHaveProperty('puzzleRating')
      mocks.probePuzzleRating.mockClear()
      await vi.advanceTimersByTimeAsync(6_000)
      expect(mocks.probePuzzleRating).not.toHaveBeenCalled()
    })

    it.each([
      { discordRpcEnabled: false, discordOwnRating: true },
      { discordRpcEnabled: true, discordOwnRating: false },
      { discordRpcEnabled: true, discordOwnRating: true, hideRatings: true },
      { discordRpcEnabled: true, discordOwnRating: true, discordActivity: false },
    ])('does not read the rating with %j', async (settings) => {
      await openPuzzles(settings)
      expect(mocks.probePuzzleRating).not.toHaveBeenCalled()
    })
  })

  it('waits for a slow page to answer before checking the game again', async () => {
    vi.useFakeTimers()
    try {
      const contents = new FakeContents()
      contents.url = 'https://www.chess.com/game/123'
      let answer = (_role: string) => {}
      mocks.probeGameRole.mockReturnValueOnce(
        new Promise<string>((resolve) => {
          answer = resolve
        }),
      )
      await configure(contents)

      contents.emit('did-navigate', {}, contents.url)
      await vi.advanceTimersByTimeAsync(9_000)
      expect(mocks.probeGameRole).toHaveBeenCalledOnce()

      answer('playing')
      await vi.advanceTimersByTimeAsync(3_000)
      expect(mocks.probeGameRole).toHaveBeenCalledTimes(2)
      expect(mocks.updatePlayingState).toHaveBeenLastCalledWith(true)
    } finally {
      vi.useRealTimers()
    }
  })

  describe('game alerts', () => {
    beforeEach(() => {
      vi.useFakeTimers()
      mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), notificationsEnabled: true })
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    async function startGame(focused: boolean, url = 'https://www.chess.com/game/123') {
      const contents = new FakeContents()
      contents.url = url
      mocks.probeGameRole.mockResolvedValue('playing')
      const { webview, window } = await configure(contents)
      window.isFocused.mockReturnValue(focused)
      webview.registerGameAlerts(window as never)
      contents.emit('did-navigate', {}, contents.url)
      await vi.advanceTimersByTimeAsync(0)
      const leave = async () => {
        window.isFocused.mockReturnValue(false)
        window.on.mock.calls.find(([event]) => event === 'blur')?.[1]()
        await vi.advanceTimersByTimeAsync(0)
      }
      return { window, leave }
    }

    it('flashes and announces a game that starts in the background', async () => {
      const { window } = await startGame(false)
      expect(window.flashFrame).toHaveBeenCalledExactlyOnceWith(true)
      expect(mocks.showGameNotification).toHaveBeenCalledExactlyOnceWith(
        window,
        'chesscom',
        'start',
        'Blitz 5+5',
      )
    })

    it('announces a game on the site that is not on screen', async () => {
      mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), activeSite: 'lichess' })
      await startGame(true)
      expect(mocks.showGameNotification).toHaveBeenCalledOnce()
    })

    it('stays quiet while the window is focused', async () => {
      const { window } = await startGame(true)
      mocks.probeOwnTurn.mockResolvedValue(true)
      await vi.advanceTimersByTimeAsync(3_000)
      expect(window.flashFrame).not.toHaveBeenCalled()
      expect(mocks.showGameNotification).not.toHaveBeenCalled()
    })

    it('flashes once each time the opponent moves', async () => {
      const { window, leave } = await startGame(true)
      await leave()
      mocks.probeOwnTurn.mockResolvedValue(true)
      await vi.advanceTimersByTimeAsync(9_000)
      expect(window.flashFrame).toHaveBeenCalledExactlyOnceWith(true)
      expect(mocks.showGameNotification).not.toHaveBeenCalled()
    })

    it('notifies about moves but not game starts when only moves are enabled', async () => {
      mocks.getSettings.mockReturnValue({
        ...mocks.getSettings(),
        notificationsEnabled: false,
        moveNotifications: true,
      })
      const { window } = await startGame(false)
      expect(mocks.showGameNotification).not.toHaveBeenCalled()
      mocks.probeOwnTurn.mockResolvedValue(true)
      await vi.advanceTimersByTimeAsync(3_000)
      expect(mocks.showGameNotification).toHaveBeenCalledExactlyOnceWith(
        window,
        'chesscom',
        'move',
        'Blitz 5+5',
      )
    })

    it('still announces moves in a correspondence game', async () => {
      mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), moveNotifications: true })
      mocks.probeGameInfo.mockResolvedValue({ correspondence: true })
      const { leave } = await startGame(true)
      await leave()
      mocks.probeOwnTurn.mockResolvedValue(true)
      await vi.advanceTimersByTimeAsync(3_000)
      expect(mocks.showGameNotification).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        'chesscom',
        'move',
        'Blitz 5+5',
      )
    })

    it('notices a reply to a move made just before leaving', async () => {
      mocks.probeOwnTurn.mockResolvedValue(true)
      const { window, leave } = await startGame(true)
      mocks.probeOwnTurn.mockResolvedValue(false)
      await leave()
      mocks.probeOwnTurn.mockResolvedValue(true)
      await vi.advanceTimersByTimeAsync(3_000)
      expect(window.flashFrame).toHaveBeenCalledExactlyOnceWith(true)
    })

    it('does not flash for a turn that was already visible', async () => {
      mocks.probeOwnTurn.mockResolvedValue(true)
      const { window, leave } = await startGame(true)
      await leave()
      await vi.advanceTimersByTimeAsync(6_000)
      expect(window.flashFrame).not.toHaveBeenCalled()
    })

    it('stays quiet when both notification settings are off', async () => {
      mocks.getSettings.mockReturnValue({ ...mocks.getSettings(), notificationsEnabled: false })
      const { window } = await startGame(false)
      expect(window.flashFrame).not.toHaveBeenCalled()
      expect(mocks.showGameNotification).not.toHaveBeenCalled()
    })

    it('clears alerts when the window is focused', async () => {
      const { window } = await startGame(false)
      window.on.mock.calls.find(([event]) => event === 'focus')?.[1]()
      expect(mocks.clearGameAlerts).toHaveBeenCalledExactlyOnceWith(window)
    })
  })

  it('keeps imported Lichess boards in the reviewing state without probing', async () => {
    const contents = new FakeContents()
    contents.url = 'https://lichess.org/Ab12Cd34'
    mocks.getSettings.mockReturnValue({
      ...mocks.getSettings(),
      activeSite: 'lichess',
    })
    await configure(contents)
    const { rememberLichessReview } = await import('./lichess-review-state')
    rememberLichessReview(contents.url)

    contents.emit('did-navigate', {}, contents.url)

    expect(mocks.updatePresenceLocation).toHaveBeenLastCalledWith({
      siteId: 'lichess',
      url: contents.url,
      role: 'reviewing',
      game: null,
    })
    expect(mocks.probeGameRole).not.toHaveBeenCalled()
  })

  it.each([
    ['/login/google', 'Google'],
    ['/login-facebook', 'Facebook'],
    ['/login/apple/?next=/play', 'Apple'],
  ])('shows login help for %s without leaving Chess.com', async (path, provider) => {
    const contents = new FakeContents()
    const { send } = await configure(contents)
    const url = new URL(path, contents.url).href
    const event = { preventDefault: vi.fn() }
    contents.emit('will-navigate', event, url)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith('webview:sign-in-help', provider)
    const popup = contents.setWindowOpenHandler.mock.calls[0][0]
    expect(popup({ url })).toEqual({ action: 'deny' })
    expect(send).toHaveBeenCalledTimes(2)
    expect(contents.loadURL).not.toHaveBeenCalled()
    expect(mocks.openExternal).not.toHaveBeenCalled()
  })

  it.each([
    ['https://accounts.google.com/', true],
    ['https://chess.com/login/google', true],
    ['https://www.chess.com/login/google/redirect', false],
    ['https://www.chess.com/login', false],
    ['https://example.com/', true],
    ['https://lichess.org/', true],
    ['http://www.chess.com/', true],
    ['https://www.chess.com/home', false],
  ])('checks main-frame redirects to %s before loading them', async (url, blocked) => {
    const contents = new FakeContents()
    await configure(contents)
    const event = { url, isMainFrame: true, preventDefault: vi.fn() }
    contents.emit('will-redirect', event)
    expect(event.preventDefault).toHaveBeenCalledTimes(blocked ? 1 : 0)
    expect(contents.loadURL).not.toHaveBeenCalled()
    expect(mocks.openExternal).not.toHaveBeenCalled()
  })

  it('opens a clicked link that redirects to another website in the browser', async () => {
    const contents = new FakeContents()
    await configure(contents)
    const redirect = (url: string, isMainFrame: boolean) =>
      contents.emit('will-redirect', { url, isMainFrame, preventDefault: vi.fn() })

    click(contents)
    redirect('https://ads.example.com/', false)
    redirect('https://www.twitch.tv/streamer', true)

    expect(mocks.openExternal).toHaveBeenCalledExactlyOnceWith('https://www.twitch.tv/streamer')
  })
})

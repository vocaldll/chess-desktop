import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { accounts } from './accounts.svelte'
import { activeGame } from './active-game.svelte'
import { lichessReview } from './lichess-review.svelte'
import Notice from './Notice.svelte'
import { notices } from './notices.svelte'
import SiteWebview from './SiteWebview.svelte'
import { settings } from './settings.svelte'

const pgn = '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 1-0'
const reviewUrl = 'https://lichess.org/Ab12Cd34'
const start = vi.fn<(source: string) => Promise<string>>()
const canUnload = vi.fn<() => Promise<boolean>>()

const webviewMethods = {
  send: vi.fn(),
  loadURL: vi.fn(async () => undefined),
  isLoading: () => false,
  getURL: () => '',
  canGoBack: () => false,
  canGoForward: () => false,
}

function renderSites(): HTMLElement[] {
  const { container } = render(SiteWebview)
  return [...container.querySelectorAll<HTMLElement>('webview')].map((webview) =>
    Object.assign(webview, webviewMethods),
  )
}

function guestMessage(webview: HTMLElement, channel: string, ...args: unknown[]): void {
  webview.dispatchEvent(Object.assign(new Event('ipc-message'), { channel, args }))
}

describe('Lichess reviews', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    settings.current = { ...defaultSettings }
    activeGame.playing = false
    activeGame.retainedSites = []
    notices.current = null
    lichessReview.ready = null
    start.mockResolvedValue(reviewUrl)
    canUnload.mockResolvedValue(true)
    window.api = {
      reviewOnLichess: { start },
      shortcuts: { onCommand: () => () => undefined },
      settings: {
        set: async (key: string, value: unknown) => ({ ...settings.current, [key]: value }),
      },
      webview: {
        canUnload,
        gameBlockingSwitch: async () => null,
        onLoadStart: () => () => undefined,
        onLoadStop: () => () => undefined,
      },
    } as unknown as typeof window.api
  })

  it('discards a late review and ignores new requests after disabling Lichess', async () => {
    const [chesscom] = renderSites()
    guestMessage(chesscom, 'review-on-lichess', pgn)
    settings.current.singleSite = 'chesscom'
    await tick()
    await vi.waitFor(() => expect(webviewMethods.send).toHaveBeenCalled())

    guestMessage(chesscom, 'review-on-lichess', pgn)
    expect(start).toHaveBeenCalledOnce()
    expect(settings.current.activeSite).toBe('chesscom')
    expect(lichessReview.ready).toBeNull()
    expect(webviewMethods.loadURL).not.toHaveBeenCalled()
  })

  it('opens a finished import in the loaded Lichess page', async () => {
    activeGame.retainedSites = ['lichess']
    const [chesscom] = renderSites()

    guestMessage(chesscom, 'review-on-lichess', pgn)

    await vi.waitFor(() => expect(webviewMethods.loadURL).toHaveBeenCalledWith(reviewUrl))
    expect(settings.current.activeSite).toBe('lichess')
    expect(webviewMethods.send).toHaveBeenCalledWith('review-on-lichess-finished')
  })

  it('opens a finished import directly when Lichess is closed, then its home page next time', async () => {
    settings.current.keepSitesLoaded = false
    const [chesscom] = renderSites()
    const lichess = () => document.querySelector('webview[partition="persist:lichess"]')

    guestMessage(chesscom, 'review-on-lichess', pgn)

    await vi.waitFor(() => expect(lichess()).toHaveAttribute('src', reviewUrl))
    expect(webviewMethods.loadURL).not.toHaveBeenCalled()

    await activeGame.switchTo('chesscom')
    await tick()
    expect(lichess()).toBeNull()
    await activeGame.switchTo('lichess')
    await tick()
    expect(lichess()).toHaveAttribute('src', 'https://lichess.org/')
  })

  it('leaves a live Lichess game alone and offers the review once it ends', async () => {
    activeGame.retainedSites = ['lichess']
    activeGame.playing = true
    canUnload.mockResolvedValue(false)
    render(Notice)
    const [chesscom] = renderSites()

    guestMessage(chesscom, 'review-on-lichess', pgn)

    await vi.waitFor(() => expect(lichessReview.ready).toBe(reviewUrl))
    expect(webviewMethods.loadURL).not.toHaveBeenCalled()
    expect(settings.current.activeSite).toBe('chesscom')
    expect(notices.current?.title).toContain('after your game')
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument()

    activeGame.playing = false
    notices.current = null
    await tick()
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))

    await vi.waitFor(() => expect(webviewMethods.loadURL).toHaveBeenCalledWith(reviewUrl))
    expect(settings.current.activeSite).toBe('lichess')
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument()
  })

  it('keeps a review for later when opening it would close a live Chess.com game', async () => {
    settings.current.keepSitesLoaded = false
    activeGame.playing = true
    const [chesscom] = renderSites()

    guestMessage(chesscom, 'review-on-lichess', pgn)

    await vi.waitFor(() => expect(lichessReview.ready).toBe(reviewUrl))
    expect(settings.current.activeSite).toBe('chesscom')
    expect(chesscom.isConnected).toBe(true)
  })

  it('finishes a review after switching sites while the game is being read', async () => {
    const [chesscom] = renderSites()
    guestMessage(chesscom, 'review-on-lichess-started')
    await activeGame.switchTo('lichess')
    await tick()

    guestMessage(chesscom, 'review-on-lichess', pgn)

    await vi.waitFor(() => expect(lichessReview.ready).toBe(reviewUrl))
    expect(start).toHaveBeenCalledWith(pgn)
    expect(webviewMethods.send).toHaveBeenCalledWith('review-on-lichess-finished')
    expect(webviewMethods.loadURL).not.toHaveBeenCalled()
  })

  describe('switching accounts', () => {
    const list = [
      { id: 'main', name: 'Main' },
      { id: 'alt', name: 'Alt' },
    ]

    beforeEach(() => {
      settings.current.accounts = {
        chesscom: { active: 'main', list },
        lichess: { active: 'main', list },
      }
    })

    it('drops a review that is still being imported', async () => {
      let finish = (_url: string) => {}
      start.mockReturnValue(new Promise((resolve) => (finish = resolve)))
      const [chesscom] = renderSites()
      guestMessage(chesscom, 'review-on-lichess-started')
      guestMessage(chesscom, 'review-on-lichess', pgn)

      await accounts.switchTo('lichess', 'alt')
      await activeGame.switchTo('chesscom')
      finish(reviewUrl)

      await vi.waitFor(() =>
        expect(webviewMethods.send).toHaveBeenCalledWith('review-on-lichess-failed'),
      )
      expect(settings.current.activeSite).toBe('chesscom')
      expect(lichessReview.ready).toBeNull()
      expect(notices.current).toBeNull()
    })

    it('never imports a game that was read for the previous account', async () => {
      const [chesscom] = renderSites()
      guestMessage(chesscom, 'review-on-lichess-started')
      await accounts.switchTo('lichess', 'alt')
      guestMessage(chesscom, 'review-on-lichess', pgn)

      await vi.waitFor(() => expect(webviewMethods.send).toHaveBeenCalled())
      expect(start).not.toHaveBeenCalled()
    })

    it('stops offering a finished review', async () => {
      lichessReview.ready = reviewUrl
      await accounts.rename('lichess', 'alt', 'Renamed')
      expect(lichessReview.ready).toBe(reviewUrl)

      await accounts.switchTo('lichess', 'alt')
      expect(lichessReview.ready).toBeNull()
    })

    it('closes the page being read without reporting a failure', async () => {
      const [chesscom] = renderSites()
      guestMessage(chesscom, 'review-on-lichess-started')
      await accounts.switchTo('chesscom', 'alt')
      await tick()

      expect(chesscom.isConnected).toBe(false)
      expect(notices.current).toBeNull()
    })
  })

  it('reports a failure when the page goes away while the game is being read', async () => {
    settings.current.keepSitesLoaded = false
    const [chesscom] = renderSites()
    guestMessage(chesscom, 'review-on-lichess-started')
    expect(notices.current?.icon).toBe('review')

    await activeGame.switchTo('lichess')
    await tick()

    expect(chesscom.isConnected).toBe(false)
    expect(notices.current?.icon).toBe('error')
  })

  it.each([
    ['Lichess import timed out', 'Lichess import timed out. Try again.'],
    ['Lichess import limit reached', 'Too many Lichess imports. Try again in a minute.'],
    ['Lichess import failed', "Couldn't import this game to Lichess. Try again."],
  ])('restores the button and explains why an import failed: %s', async (reason, title) => {
    start.mockRejectedValue(
      new Error(`Error invoking remote method 'review-on-lichess:start': Error: ${reason}`),
    )
    const [chesscom] = renderSites()

    guestMessage(chesscom, 'review-on-lichess', pgn)

    await vi.waitFor(() =>
      expect(webviewMethods.send).toHaveBeenCalledWith('review-on-lichess-failed'),
    )
    expect(notices.current?.title).toBe(title)
    expect(lichessReview.ready).toBeNull()
  })
})

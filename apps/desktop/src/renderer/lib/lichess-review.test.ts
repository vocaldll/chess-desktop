import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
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

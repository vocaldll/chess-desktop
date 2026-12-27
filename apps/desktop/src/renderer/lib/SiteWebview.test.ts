import { render, screen, waitFor } from '@testing-library/svelte'
import { tick } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { accounts } from './accounts.svelte'
import { activeGame } from './active-game.svelte'
import { browser } from './browser.svelte'
import { notices } from './notices.svelte'
import SiteWebview from './SiteWebview.svelte'
import { settings } from './settings.svelte'

function failLoad(webview: Element | null, details = {}): void {
  webview?.dispatchEvent(
    Object.assign(new Event('did-fail-load'), {
      errorCode: -105,
      errorDescription: 'ERR_NAME_NOT_RESOLVED',
      isMainFrame: true,
      ...details,
    }),
  )
}

describe('SiteWebview', () => {
  beforeEach(() => {
    settings.current = { ...defaultSettings, zoom: { ...defaultSettings.zoom } }
    activeGame.retainedSites = []
    window.api = {
      shortcuts: {
        onCommand: () => () => undefined,
      },
      webview: {
        onLoadStart: () => () => undefined,
        onLoadStop: () => () => undefined,
      },
    } as unknown as typeof window.api
  })

  it('shows a review failure even without a button on the current page', () => {
    const { container } = render(SiteWebview)
    container
      .querySelector('webview')
      ?.dispatchEvent(
        Object.assign(new Event('ipc-message'), { channel: 'review-on-lichess-failed', args: [] }),
      )
    expect(notices.current?.title).toContain("Couldn't read this game")
  })

  it('keeps showing why a site failed to load after visiting the other one', async () => {
    const { container } = render(SiteWebview)
    activeGame.retainedSites = ['chesscom']
    failLoad(container.querySelector('webview'))
    await tick()
    expect(screen.getByRole('heading')).toHaveTextContent("Can't reach Chess.com")
    expect(screen.getByText('ERR_NAME_NOT_RESOLVED')).toBeInTheDocument()

    settings.current = { ...settings.current, activeSite: 'lichess' }
    await tick()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()

    settings.current = { ...settings.current, activeSite: 'chesscom' }
    await tick()
    expect(screen.getByRole('heading')).toHaveTextContent("Can't reach Chess.com")
  })

  it('ignores cancelled loads and failures inside the page', async () => {
    const { container } = render(SiteWebview)
    failLoad(container.querySelector('webview'), { errorCode: -3 })
    failLoad(container.querySelector('webview'), { isMainFrame: false })
    await tick()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  it('offers to reload a site that crashed until it loads again', async () => {
    const { container } = render(SiteWebview)
    const webview = container.querySelector('webview') as HTMLElement
    const reload = vi.fn()
    Object.assign(webview, { reload })

    webview.dispatchEvent(new Event('render-process-gone'))
    await tick()
    expect(screen.getByRole('heading')).toHaveTextContent('Chess.com stopped working')
    screen.getByRole('button', { name: 'Reload' }).click()
    expect(reload).toHaveBeenCalledOnce()

    webview.dispatchEvent(new Event('did-start-loading'))
    await tick()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  describe('when the connection comes back', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    function openSites() {
      activeGame.retainedSites = ['lichess']
      const { container } = render(SiteWebview)
      return [...container.querySelectorAll('webview')].map((webview) =>
        Object.assign(webview, { reload: vi.fn() }),
      )
    }

    async function reconnect(): Promise<void> {
      await tick()
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(10_000)
    }

    it('reloads only the sites that failed to load, even in the background', async () => {
      const [chesscom, lichess] = openSites()
      failLoad(lichess)
      await reconnect()
      expect(lichess.reload).toHaveBeenCalledOnce()
      expect(chesscom.reload).not.toHaveBeenCalled()

      lichess.dispatchEvent(new Event('did-start-loading'))
      await reconnect()
      expect(lichess.reload).toHaveBeenCalledOnce()
    })

    it('leaves a crashed site for the player to reload', async () => {
      const [chesscom] = openSites()
      chesscom.dispatchEvent(new Event('render-process-gone'))
      await reconnect()
      expect(chesscom.reload).not.toHaveBeenCalled()
    })

    it('does not reload again when the player already did', async () => {
      const [chesscom] = openSites()
      failLoad(chesscom)
      await tick()
      window.dispatchEvent(new Event('online'))
      chesscom.dispatchEvent(new Event('did-start-loading'))
      await vi.advanceTimersByTimeAsync(10_000)
      expect(chesscom.reload).not.toHaveBeenCalled()
    })
  })

  it('reuses the same live pages when switching back and forth', async () => {
    const { container } = render(SiteWebview)
    const chesscom = container.querySelector('webview')
    const set = vi.spyOn(settings, 'set').mockImplementation(async (key, value) => {
      settings.current = { ...settings.current, [key]: value }
      await tick()
    })
    try {
      await activeGame.switchTo('lichess')
      const lichess = container.querySelector('.active')
      await activeGame.switchTo('chesscom')
      expect(container.querySelector('.active')).toBe(chesscom)
      await activeGame.switchTo('lichess')
      expect(container.querySelector('.active')).toBe(lichess)
    } finally {
      set.mockRestore()
    }
  })

  it('reopens a site on its home page when keeping both loaded is off', async () => {
    settings.current.keepSitesLoaded = false
    const { container } = render(SiteWebview)
    const chesscom = container.querySelector('webview') as HTMLElement
    Object.assign(chesscom, {
      getURL: () => 'https://www.chess.com/puzzles',
      canGoBack: () => true,
      canGoForward: () => false,
      stopFindInPage: () => undefined,
    })
    chesscom.dispatchEvent(new Event('did-navigate'))
    expect(browser.url).toBe('https://www.chess.com/puzzles')

    settings.current = { ...settings.current, activeSite: 'lichess' }
    await tick()
    settings.current = { ...settings.current, activeSite: 'chesscom' }
    await tick()

    expect(container.querySelector('.active')).not.toBe(chesscom)
    expect(container.querySelector('.active')).toHaveAttribute('src', 'https://www.chess.com/')
    expect(browser.url).toBe('https://www.chess.com/')
  })

  it('unloads a disabled site and waits for selection before loading it again', async () => {
    activeGame.retainedSites = ['lichess']
    const { container } = render(SiteWebview)
    const chesscom = container.querySelector('webview[partition="persist:chess"]')
    const lichess = container.querySelector('webview[partition="persist:lichess"]')
    expect(lichess).toBeInTheDocument()

    settings.current.singleSite = 'chesscom'
    await tick()
    expect(lichess).not.toBeInTheDocument()
    expect(container.querySelector('.active')).toBe(chesscom)

    settings.current.singleSite = null
    await tick()
    expect(container.querySelectorAll('webview')).toHaveLength(1)
  })

  it('closes a site while its data is cleared, then reopens its home page', async () => {
    activeGame.retainedSites = ['lichess']
    const { container } = render(SiteWebview)
    const chesscom = container.querySelector('webview')
    const sources = () =>
      [...container.querySelectorAll('webview')].map((webview) => webview.getAttribute('src'))

    let openWhileClearing: (string | null)[] = []
    window.api.webview.clearData = vi.fn(async () => {
      openWhileClearing = sources()
    })
    window.api.settings = {
      set: async (key: string, value: unknown) => ({ ...settings.current, [key]: value }),
    } as unknown as typeof window.api.settings
    const { lichess } = settings.current.accounts
    await accounts.clearData('chesscom')
    await tick()

    expect(openWhileClearing).toEqual(['https://lichess.org/'])
    expect(sources()).toEqual(['https://www.chess.com/', 'https://lichess.org/'])
    expect(container.querySelector('webview')).not.toBe(chesscom)
    expect(container.querySelector('webview')).not.toHaveAttribute('partition', 'persist:chess')
    expect(settings.current.accounts.lichess).toEqual(lichess)
  })

  it('reopens the site when clearing fails', async () => {
    const { container } = render(SiteWebview)
    window.api.webview.clearData = vi.fn().mockRejectedValue(new Error('failed'))

    await expect(accounts.clearData('chesscom')).rejects.toThrow('failed')
    await tick()

    expect(container.querySelector('webview')).toHaveAttribute('src', 'https://www.chess.com/')
    expect(container.querySelector('webview')).toHaveAttribute('partition', 'persist:chess')
  })

  it('closes the other site when keeping both sites loaded is turned off', async () => {
    activeGame.retainedSites = ['lichess']
    const { container } = render(SiteWebview)
    expect(container.querySelectorAll('webview')).toHaveLength(2)
    settings.current.keepSitesLoaded = false
    await waitFor(() => expect(container.querySelectorAll('webview')).toHaveLength(1))
    expect(container.querySelector('webview')).toHaveAttribute('src', 'https://www.chess.com/')
  })

  it('keeps a retained game webview mounted while another site is active', async () => {
    const { container } = render(SiteWebview)
    const chesscom = container.querySelector('webview')

    expect(chesscom).toHaveAttribute('src', 'https://www.chess.com/')

    activeGame.retainedSites = ['chesscom']
    settings.current = { ...settings.current, activeSite: 'lichess' }
    await tick()

    const frames = container.querySelectorAll('webview')
    expect(frames).toHaveLength(2)
    expect(frames[0]).toBe(chesscom)
    expect(frames[0]).not.toHaveClass('active')
    expect(frames[1]).toHaveAttribute('src', 'https://lichess.org/')
    expect(frames[1]).toHaveClass('active')
  })

  it('connects the title bar to the visible site after every switch', async () => {
    activeGame.retainedSites = ['chesscom', 'lichess']
    const { container, unmount } = render(SiteWebview)

    for (const activeSite of ['lichess', 'chesscom', 'lichess', 'chesscom'] as const) {
      settings.current = { ...settings.current, activeSite }
      await tick()
      expect(browser.element).not.toBeNull()
      expect(browser.element).toBe(container.querySelector('.active'))
    }

    unmount()
    expect(browser.element).toBeNull()
  })
})

import { render, waitFor } from '@testing-library/svelte'
import { tick } from 'svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { activeGame } from './active-game.svelte'
import { notices } from './notices.svelte'
import SiteWebview from './SiteWebview.svelte'
import { settings } from './settings.svelte'

describe('SiteWebview', () => {
  beforeEach(() => {
    settings.current = { ...defaultSettings, zoom: { ...defaultSettings.zoom } }
    activeGame.retainedSites = []
    window.api = {
      shortcuts: {
        onCommand: () => () => undefined,
      },
      webview: {
        canUnload: async () => true,
        onLoadStart: () => () => undefined,
        onLoadStop: () => () => undefined,
        onLoadError: () => () => undefined,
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

  it('releases idle sites when keeping both sites loaded is disabled', async () => {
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
})

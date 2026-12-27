import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { activeGame } from './active-game.svelte'
import { browser } from './browser.svelte'
import { notices } from './notices.svelte'
import { settings } from './settings.svelte'

describe('active game sessions', () => {
  beforeEach(() => {
    settings.current = { ...defaultSettings, zoom: { ...defaultSettings.zoom } }
    activeGame.playing = false
    activeGame.retainedSites = []
    vi.restoreAllMocks()
  })

  it('keeps visited sites loaded by default', async () => {
    vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    await activeGame.switchTo('lichess')
    expect(activeGame.retainedSites).toEqual(['chesscom'])
  })

  it('stays on the site of a live game when leaving would close it', async () => {
    settings.current.keepSitesLoaded = false
    activeGame.playing = true
    vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    vi.spyOn(browser, 'navigate')

    await activeGame.switchTo('lichess')
    await activeGame.open('lichess', 'https://lichess.org/training')

    expect(settings.set).not.toHaveBeenCalled()
    expect(browser.navigate).not.toHaveBeenCalled()
    expect(notices.current?.title).toBe('Finish your Chess.com game first')
  })

  it('switches during a game when both sites stay loaded', async () => {
    activeGame.playing = true
    vi.spyOn(settings, 'set').mockResolvedValue(undefined)

    await activeGame.switchTo('lichess')

    expect(settings.set).toHaveBeenCalledWith('activeSite', 'lichess')
    expect(activeGame.retainedSites).toEqual(['chesscom'])
  })

  it('closes the site being left when keeping both loaded is off', async () => {
    settings.current.keepSitesLoaded = false
    vi.spyOn(settings, 'set').mockResolvedValue(undefined)

    await activeGame.switchTo('lichess')

    expect(activeGame.retainedSites).toEqual([])
    expect(settings.set).toHaveBeenCalledWith('activeSite', 'lichess')
  })

  it('restores retention when changing the setting fails', async () => {
    activeGame.playing = true
    vi.spyOn(settings, 'set').mockRejectedValue(new Error('failed'))

    await expect(activeGame.switchTo('lichess')).rejects.toThrow('failed')
    expect(activeGame.retainedSites).toEqual([])
  })

  describe('opening a page on a site', () => {
    const page = 'https://lichess.org/training'
    let openingUrl: string | null

    beforeEach(() => {
      openingUrl = null
      browser.signIn = null
      vi.spyOn(browser, 'navigate')
      vi.spyOn(settings, 'set').mockImplementation(async (key, value) => {
        settings.current = { ...settings.current, [key]: value }
        openingUrl = activeGame.openingUrl('lichess')
      })
    })

    it('starts a closed site on the page, but not the next time it opens', async () => {
      await activeGame.open('lichess', page)

      expect(openingUrl).toBe(page)
      expect(browser.navigate).not.toHaveBeenCalled()
      expect(activeGame.openingUrl('lichess')).toBeNull()
    })

    it('navigates a site that is already loaded', async () => {
      activeGame.retainedSites = ['lichess']

      await activeGame.open('lichess', page)

      expect(openingUrl).toBeNull()
      expect(browser.navigate).toHaveBeenCalledExactlyOnceWith(page)
    })

    it('stays put when the other site is turned off', async () => {
      settings.current.singleSite = 'chesscom'

      await activeGame.open('lichess', page)

      expect(settings.current.activeSite).toBe('chesscom')
      expect(browser.navigate).not.toHaveBeenCalled()
    })

    it('explains a sign-in page instead of starting a closed site on it', async () => {
      settings.current.activeSite = 'lichess'

      await activeGame.open('chesscom', 'https://www.chess.com/login/google')

      expect(settings.current.activeSite).toBe('chesscom')
      expect(browser.signIn).toBe('Google')
    })

    it('forgets the page when switching fails', async () => {
      vi.spyOn(settings, 'set').mockRejectedValue(new Error('failed'))

      await expect(activeGame.open('lichess', page)).rejects.toThrow('failed')

      expect(activeGame.openingUrl('lichess')).toBeNull()
      expect(browser.navigate).not.toHaveBeenCalled()
    })
  })
})

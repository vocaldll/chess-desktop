import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { activeGame } from './active-game.svelte'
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

  it('closes the site being left when keeping both loaded is off, even during a game', async () => {
    settings.current.keepSitesLoaded = false
    activeGame.playing = true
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
})

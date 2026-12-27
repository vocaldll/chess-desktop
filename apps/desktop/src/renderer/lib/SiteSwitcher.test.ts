import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { activeGame } from './active-game.svelte'
import SiteSwitcher from './SiteSwitcher.svelte'
import { settings } from './settings.svelte'

describe('SiteSwitcher', () => {
  const showMenu = vi.fn()

  beforeEach(() => {
    showMenu.mockClear()
    window.api = { accounts: { showMenu } } as unknown as typeof window.api
    settings.current = { ...defaultSettings, zoom: { ...defaultSettings.zoom } }
    activeGame.playing = false
    activeGame.retainedSites = []
    vi.restoreAllMocks()
  })

  it('marks the active site and selects another site', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(SiteSwitcher)

    expect(screen.getByRole('button', { name: 'Chess.com' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Lichess' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: 'Lichess' }))

    expect(set).toHaveBeenCalledWith('activeSite', 'lichess')
  })

  it('shows the accounts of the active site instead of selecting it again', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(SiteSwitcher)

    await user.click(screen.getByRole('button', { name: 'Chess.com' }))

    expect(set).not.toHaveBeenCalled()
    expect(showMenu).toHaveBeenCalledExactlyOnceWith('chesscom', 0, 0)
  })

  it('shows the accounts of the other site on right-click without switching to it', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(SiteSwitcher)

    await user.pointer({
      keys: '[MouseRight]',
      target: screen.getByRole('button', { name: 'Lichess' }),
    })

    expect(showMenu).toHaveBeenCalledExactlyOnceWith('lichess', 0, 0)
    expect(set).not.toHaveBeenCalled()
  })

  it('switches sites and keeps the previous one loaded', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(SiteSwitcher)

    await user.click(screen.getByRole('button', { name: 'Lichess' }))

    expect(activeGame.retainedSites).toEqual(['chesscom'])
    expect(set).toHaveBeenCalledWith('activeSite', 'lichess')
  })
})

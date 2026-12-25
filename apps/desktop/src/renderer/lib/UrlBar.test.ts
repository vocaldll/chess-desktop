import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import type { ShortcutCommand } from '$shared/shortcuts'
import type { SiteId } from '$shared/sites'
import { activeGame } from './active-game.svelte'
import { browser } from './browser.svelte'
import { settings } from './settings.svelte'
import UrlBar from './UrlBar.svelte'

const gameBlockingSwitch = vi.fn<(site: SiteId) => Promise<SiteId | null>>()

let shortcutListener: ((command: ShortcutCommand) => void) | undefined

describe('UrlBar', () => {
  beforeEach(() => {
    settings.current = { ...defaultSettings, zoom: { ...defaultSettings.zoom } }
    browser.url = 'https://www.chess.com/home'
    shortcutListener = undefined
    vi.restoreAllMocks()
    gameBlockingSwitch.mockReset().mockResolvedValue(null)

    window.api = {
      shortcuts: {
        onCommand: vi.fn((listener) => {
          shortcutListener = listener
          return vi.fn()
        }),
      },
      webview: { gameBlockingSwitch },
    } as unknown as typeof window.api
  })

  it('normalizes and navigates to an allowed site path', async () => {
    const user = userEvent.setup()
    const navigate = vi.spyOn(browser, 'navigate').mockImplementation(() => undefined)
    render(UrlBar)
    const address = screen.getByRole('textbox', { name: 'Address' })

    await user.clear(address)
    await user.type(address, '/puzzles{Enter}')

    expect(navigate).toHaveBeenCalledWith('https://www.chess.com/puzzles')
  })

  it('rejects addresses on neither site', async () => {
    const user = userEvent.setup()
    const navigate = vi.spyOn(browser, 'navigate').mockImplementation(() => undefined)
    render(UrlBar)
    const address = screen.getByRole('textbox', { name: 'Address' })

    await user.clear(address)
    await user.type(address, 'https://example.com{Enter}')

    expect(address).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Use a Chess.com or Lichess address')
    expect(navigate).not.toHaveBeenCalled()
  })

  it.each(['lichess.org/training', 'https://lichess.org/training'])(
    'opens %s on Lichess while Chess.com is on screen',
    async (input) => {
      const user = userEvent.setup()
      const open = vi.spyOn(activeGame, 'open').mockResolvedValue(undefined)
      const navigate = vi.spyOn(browser, 'navigate').mockImplementation(() => undefined)
      render(UrlBar)
      const address = screen.getByRole('textbox', { name: 'Address' })

      await user.clear(address)
      await user.type(address, `${input}{Enter}`)

      expect(open).toHaveBeenCalledExactlyOnceWith('lichess', 'https://lichess.org/training')
      expect(navigate).not.toHaveBeenCalled()
      expect(address).not.toHaveFocus()
    },
  )

  it('keeps a live game and says which one until the address changes', async () => {
    const user = userEvent.setup()
    const open = vi.spyOn(activeGame, 'open').mockResolvedValue(undefined)
    gameBlockingSwitch.mockResolvedValue('lichess')
    render(UrlBar)
    const address = screen.getByRole('textbox', { name: 'Address' })

    await user.clear(address)
    await user.type(address, 'lichess.org/training{Enter}')

    expect(screen.getByRole('alert')).toHaveTextContent('Finish your Lichess game first')
    expect(address).toHaveValue('lichess.org/training')
    expect(open).not.toHaveBeenCalled()

    await user.type(address, '/')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('rejects the other site while it is turned off', async () => {
    const user = userEvent.setup()
    settings.current.singleSite = 'chesscom'
    const open = vi.spyOn(activeGame, 'open').mockResolvedValue(undefined)
    render(UrlBar)
    const address = screen.getByRole('textbox', { name: 'Address' })

    await user.clear(address)
    await user.type(address, 'lichess.org{Enter}')

    expect(screen.getByRole('alert')).toHaveTextContent('Use a Chess.com address')
    expect(open).not.toHaveBeenCalled()
  })

  it('focuses the address field from the shortcut command', () => {
    render(UrlBar)
    const address = screen.getByRole('textbox', { name: 'Address' })
    expect(address).not.toHaveFocus()
    shortcutListener?.('focus-address')
    expect(address).toHaveFocus()
  })

  it('resets the active site zoom from the percentage button', async () => {
    const user = userEvent.setup()
    settings.current.zoom.chesscom = 110
    const reset = vi.spyOn(settings, 'setZoom').mockResolvedValue(undefined)
    render(UrlBar)

    await user.click(screen.getByRole('button', { name: 'Zoom is 110 percent, click to reset' }))

    expect(reset).toHaveBeenCalledWith('chesscom', 100)
  })
})

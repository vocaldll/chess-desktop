import { fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { settings } from './settings.svelte'
import VolumeControl from './VolumeControl.svelte'

const setVolume = vi.fn()

describe('VolumeControl', () => {
  beforeEach(() => {
    settings.current = { ...defaultSettings, volume: { chesscom: 100, lichess: 60 } }
    vi.restoreAllMocks()
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    setVolume.mockReset()
    window.api = { audio: { setVolume } } as unknown as typeof window.api
  })

  it('previews and persists volume changes', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(VolumeControl)

    await user.click(screen.getByRole('button', { name: 'Volume' }))
    const slider = screen.getByRole('slider', { name: 'Volume level' })
    await fireEvent.input(slider, { target: { value: '25' } })
    await fireEvent.change(slider, { target: { value: '25' } })

    expect(setVolume).toHaveBeenCalledWith(25)
    expect(set).toHaveBeenCalledWith('volume', { chesscom: 25, lichess: 60 })
    expect(screen.getByRole('textbox', { name: 'Volume percentage' })).toHaveValue('25')
  })

  it.each(['chesscom', 'lichess'] as const)(
    'plays the %s move sound at the chosen level',
    async (activeSite) => {
      settings.current.activeSite = activeSite
      render(VolumeControl)
      await fireEvent.click(screen.getByRole('button', { name: 'Volume' }))
      const slider = screen.getByRole('slider')
      await fireEvent.input(slider, { target: { value: '38' } })
      await fireEvent.input(slider, { target: { value: '40' } })
      const play = vi.mocked(HTMLMediaElement.prototype.play)
      expect(play).toHaveBeenCalledOnce()
      expect(play.mock.contexts[0]).toMatchObject({
        src: expect.stringContaining(`${activeSite}-move.mp3`),
        volume: 0.38,
      })
      expect(setVolume).toHaveBeenLastCalledWith(40)
    },
  )

  it('sets an exact percentage with Enter or blur and syncs the slider', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(VolumeControl)
    await user.click(screen.getByRole('button', { name: 'Volume' }))
    const field = screen.getByRole('textbox', { name: 'Volume percentage' })
    await user.click(field)
    await user.keyboard('37{Enter}')
    expect(set).toHaveBeenCalledWith('volume', { chesscom: 37, lichess: 60 })
    expect(screen.getByRole('slider')).toHaveValue('37')
    await user.click(field)
    await user.keyboard('0{Tab}')
    expect(set).toHaveBeenLastCalledWith('volume', { chesscom: 0, lichess: 60 })
  })

  it('follows a site switch while open and saves to the site on screen', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(VolumeControl)
    await user.click(screen.getByRole('button', { name: 'Volume' }))
    expect(screen.getByRole('slider')).toHaveValue('100')

    settings.current = { ...settings.current, activeSite: 'lichess' }
    await tick()
    expect(screen.getByRole('slider')).toHaveValue('60')
    expect(screen.getByRole('textbox', { name: 'Volume percentage' })).toHaveValue('60')

    await fireEvent.change(screen.getByRole('slider'), { target: { value: '45' } })
    expect(set).toHaveBeenCalledWith('volume', { chesscom: 100, lichess: 45 })
  })

  it('restores the percentage on Escape or invalid input', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(VolumeControl)
    await user.click(screen.getByRole('button', { name: 'Volume' }))
    const field = screen.getByRole('textbox', { name: 'Volume percentage' })
    for (const keys of ['50{Escape}', '101{Enter}', '2.5{Tab}', '{Backspace}{Tab}']) {
      await user.click(field)
      await user.keyboard(keys)
      expect(field).toHaveValue('100')
    }
    expect(set).not.toHaveBeenCalled()
  })

  it('unmutes when a positive volume is committed', async () => {
    settings.current = { ...settings.current, soundMuted: true }
    const user = userEvent.setup()
    const set = vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(VolumeControl)

    await user.click(screen.getByRole('button', { name: 'Volume' }))
    const slider = screen.getByRole('slider', { name: 'Volume level' })
    await fireEvent.change(slider, { target: { value: '40' } })

    expect(set).toHaveBeenCalledWith('volume', { chesscom: 40, lichess: 60 })
    expect(set).toHaveBeenCalledWith('soundMuted', false)
  })

  it('closes the popover with Escape', async () => {
    const user = userEvent.setup()
    render(VolumeControl)

    await user.click(screen.getByRole('button', { name: 'Volume' }))
    expect(screen.getByRole('slider', { name: 'Volume level' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('slider', { name: 'Volume level' })).not.toBeInTheDocument()
  })

  it('closes the popover when anything outside it is clicked', async () => {
    const user = userEvent.setup()
    render(VolumeControl)

    await user.click(screen.getByRole('button', { name: 'Volume' }))
    expect(screen.getByRole('slider', { name: 'Volume level' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close volume' }))

    expect(screen.queryByRole('slider', { name: 'Volume level' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close volume' })).not.toBeInTheDocument()
  })

  it('keeps the popover open while its own controls are used', async () => {
    const user = userEvent.setup()
    vi.spyOn(settings, 'set').mockResolvedValue(undefined)
    render(VolumeControl)

    await user.click(screen.getByRole('button', { name: 'Volume' }))
    await user.click(screen.getByRole('button', { name: 'Mute' }))

    expect(screen.getByRole('slider', { name: 'Volume level' })).toBeInTheDocument()
  })
})

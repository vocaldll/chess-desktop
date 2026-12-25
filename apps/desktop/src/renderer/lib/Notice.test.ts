import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Notice from './Notice.svelte'
import { notices } from './notices.svelte'

describe('Notice', () => {
  const showInFolder = vi.fn()

  beforeEach(() => {
    showInFolder.mockClear()
    window.api = { downloads: { showInFolder } } as unknown as typeof window.api
    notices.current = null
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts its leave animation when clicked', async () => {
    const user = userEvent.setup()
    notices.show({
      source: 'mute',
      icon: 'sound-off',
      title: 'Sound off',
      keys: ['Ctrl+M'],
      action: 'unmute',
    })
    render(Notice)

    const notice = screen.getByRole('button')
    expect(notice).toHaveClass('visible')

    await user.click(notice)

    expect(notice).not.toHaveClass('visible')
    expect(notice).toBeDisabled()
    expect(screen.getByRole('status', { hidden: true })).toHaveAttribute('aria-hidden', 'true')
  })

  it.each([
    ['Show in folder', 1],
    ['Dismiss', 0],
  ])('leaves a saved download after choosing %s', async (name, timesShown) => {
    notices.report('saved', 'Saved game.pgn to Downloads')
    render(Notice)

    await userEvent.click(screen.getByRole('button', { name }))

    expect(showInFolder).toHaveBeenCalledTimes(timesShown)
    expect(screen.getByRole('status', { hidden: true })).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
  })

  it('leaves more time for a notice with an action', async () => {
    vi.useFakeTimers()
    const status = () => screen.getByRole('status', { hidden: true })
    notices.report('copied', 'Link copied')
    render(Notice)
    expect(screen.queryByRole('button', { name: 'Show in folder' })).not.toBeInTheDocument()
    vi.advanceTimersByTime(4000)
    await tick()
    expect(status()).toHaveAttribute('aria-hidden', 'true')

    notices.report('saved', 'Saved game.pgn to Downloads')
    await tick()
    vi.advanceTimersByTime(7999)
    await tick()
    expect(status()).toHaveAttribute('aria-hidden', 'false')
    vi.advanceTimersByTime(1)
    await tick()
    expect(status()).toHaveAttribute('aria-hidden', 'true')
  })
})

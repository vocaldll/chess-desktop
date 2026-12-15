import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import CloseGameModal from './CloseGameModal.svelte'
import { overlays } from './overlays.svelte'
import SignInHelp from './SignInHelp.svelte'

describe('close game modal', () => {
  let requestClose: () => void
  const respondToClose = vi.fn()
  const unsubscribe = vi.fn()
  const setRecording = vi.fn()

  beforeAll(() => {
    Object.defineProperties(HTMLDialogElement.prototype, {
      show: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.open = true
        },
      },
      close: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.open = false
        },
      },
    })
  })

  afterAll(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'show')
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('api', {
      window: {
        onCloseRequested: (listener: () => void) => {
          requestClose = listener
          return unsubscribe
        },
        respondToClose,
      },
      shortcuts: { setRecording },
    })
  })

  it('focuses Keep playing and cancels without closing the app', async () => {
    const user = userEvent.setup()
    render(CloseGameModal)
    requestClose()
    expect(screen.getByRole('dialog', { name: 'Leave your game?' })).toBeVisible()
    const keepPlaying = screen.getByRole('button', { name: 'Keep playing' })
    expect(keepPlaying).toHaveFocus()
    await user.click(keepPlaying)
    expect(respondToClose).toHaveBeenCalledWith(false)
    expect(setRecording).toHaveBeenLastCalledWith(false)
  })

  it('only confirms closing through Close app', async () => {
    const user = userEvent.setup()
    render(CloseGameModal)
    requestClose()
    await user.click(screen.getByRole('button', { name: 'Close app' }))
    expect(respondToClose).toHaveBeenCalledWith(true)
  })

  it.each(['Close', 'Close dialog'])('keeps the game open when choosing %s', async (name) => {
    const user = userEvent.setup()
    render(CloseGameModal)
    requestClose()
    await user.click(screen.getByRole('button', { name }))
    expect(respondToClose).toHaveBeenCalledExactlyOnceWith(false)
    expect(overlays.open).toBe(false)
  })

  it('cancels with Escape even when focus has left the dialog', async () => {
    const user = userEvent.setup()
    render(CloseGameModal)
    requestClose()
    screen.getByRole('button', { name: 'Keep playing' }).blur()
    await user.keyboard('{Escape}')
    expect(respondToClose).toHaveBeenCalledExactlyOnceWith(false)
    expect(overlays.open).toBe(false)
  })

  it('closes only the dialog on top with Escape', async () => {
    const user = userEvent.setup()
    const closeSignIn = vi.fn()
    render(CloseGameModal)
    render(SignInHelp, { provider: 'Google', onClose: closeSignIn })
    requestClose()
    await user.keyboard('{Escape}')
    expect(respondToClose).toHaveBeenCalledExactlyOnceWith(false)
    expect(closeSignIn).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(closeSignIn).toHaveBeenCalledOnce()
  })

  it('returns focus to the dialog when tabbing from the title bar', async () => {
    const user = userEvent.setup()
    render(CloseGameModal)
    requestClose()
    screen.getByRole('button', { name: 'Keep playing' }).blur()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Close app' })).toHaveFocus()
  })

  it('treats using the title bar as Keep playing and unsubscribes on unmount', () => {
    const { unmount } = render(CloseGameModal)
    requestClose()
    expect(overlays.open).toBe(true)
    overlays.dismiss()
    expect(respondToClose).toHaveBeenCalledExactlyOnceWith(false)
    expect(overlays.open).toBe(false)
    unmount()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })
})

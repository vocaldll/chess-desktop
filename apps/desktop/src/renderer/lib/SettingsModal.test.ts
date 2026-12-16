import { render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import { notices } from './notices.svelte'
import SettingsModal from './SettingsModal.svelte'
import { settings } from './settings.svelte'

vi.mock('./updates.svelte', () => ({ updates: { info: { canCheck: false } } }))

afterEach(() => {
  vi.unstubAllGlobals()
  settings.current = { ...defaultSettings }
})

function stubDialog(container: HTMLElement, titleId: string): HTMLDialogElement {
  const dialog = container.querySelector<HTMLDialogElement>(`dialog[aria-labelledby="${titleId}"]`)
  if (!dialog) throw new Error(`Missing dialog ${titleId}`)
  dialog.show = () => {
    dialog.open = true
  }
  dialog.close = () => {
    dialog.open = false
  }
  return dialog
}

it.each(['Later', 'Restart now'])('saves acceleration before choosing %s', async (choice) => {
  const user = userEvent.setup()
  const restart = vi.fn()
  const onClose = vi.fn()
  vi.stubGlobal('api', {
    settings: {
      set: async (key: string, value: boolean) => ({ ...defaultSettings, [key]: value }),
    },
    shortcuts: { setRecording: vi.fn() },
    window: { restart },
  })
  const { container } = render(SettingsModal, { open: true, onClose })
  const dialog = stubDialog(container, 'restart-title')

  await user.click(screen.getByRole('checkbox', { name: 'Hardware acceleration' }))
  expect(settings.current.hardwareAcceleration).toBe(false)
  expect(restart).not.toHaveBeenCalled()
  const prompt = screen.getByRole('dialog', { name: 'Restart Chess Desktop?' })
  await user.click(within(prompt).getByRole('button', { name: choice }))

  expect(dialog.open).toBe(false)
  expect(settings.current.hardwareAcceleration).toBe(false)
  expect(onClose).toHaveBeenCalledTimes(choice === 'Restart now' ? 1 : 0)
  expect(restart).toHaveBeenCalledTimes(choice === 'Restart now' ? 1 : 0)
})

it('keeps shortcut messages with the keyboard shortcuts', async () => {
  const user = userEvent.setup()
  const set = vi.fn(async (key: string, value: boolean) => ({ ...defaultSettings, [key]: value }))
  vi.stubGlobal('api', { settings: { set }, shortcuts: { setRecording: vi.fn() } })
  render(SettingsModal, { open: true, onClose: vi.fn() })

  expect(screen.queryByRole('checkbox', { name: 'Shortcut messages' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }))
  await user.click(screen.getByRole('checkbox', { name: 'Shortcut messages' }))

  expect(set).toHaveBeenCalledWith('shortcutMessages', false)
})

it.each([
  { playing: false, warning: 'Your account and games aren’t affected.' },
  { playing: true, warning: 'you could lose on time' },
])('asks before clearing a site (playing there: $playing)', async ({ playing, warning }) => {
  const user = userEvent.setup()
  const clearData = vi.fn().mockResolvedValue(undefined)
  const isPlaying = vi.fn().mockResolvedValue(playing)
  vi.stubGlobal('api', { shortcuts: { setRecording: vi.fn() }, webview: { clearData, isPlaying } })
  const { container } = render(SettingsModal, { open: true, onClose: vi.fn() })
  stubDialog(container, 'clear-site-data-title')

  await user.click(screen.getByRole('button', { name: 'Clear Lichess data' }))
  const prompt = screen.getByRole('dialog', { name: 'Clear Lichess data?' })
  expect(isPlaying).toHaveBeenCalledWith('lichess')
  expect(prompt).toHaveTextContent(warning)
  await user.click(within(prompt).getByRole('button', { name: 'Cancel' }))
  expect(clearData).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Clear Lichess data' }))
  await user.click(within(prompt).getByRole('button', { name: 'Clear data' }))
  await waitFor(() => expect(notices.current?.title).toBe('Lichess data cleared'))
  expect(clearData).toHaveBeenCalledExactlyOnceWith('lichess')
})

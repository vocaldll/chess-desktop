import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultSettings } from '$shared/settings'
import SettingsModal from './SettingsModal.svelte'
import { settings } from './settings.svelte'

vi.mock('./updates.svelte', () => ({ updates: { info: { canCheck: false } } }))

afterEach(() => {
  vi.unstubAllGlobals()
  settings.current = { ...defaultSettings }
})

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
  const dialog = container.querySelector('dialog')
  if (!dialog) throw new Error('Missing restart dialog')
  dialog.showModal = () => {
    dialog.open = true
  }
  dialog.close = () => {
    dialog.open = false
  }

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

it('picks a theme from the palette menu without closing settings', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  vi.stubGlobal('api', {
    settings: {
      set: async (key: string, value: string) => ({ ...defaultSettings, [key]: value }),
    },
    shortcuts: { setRecording: vi.fn() },
  })
  render(SettingsModal, { open: true, onClose })

  await user.click(screen.getByRole('button', { name: 'Theme' }))
  expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await user.click(screen.getByRole('menuitemradio', { name: 'OLED' }))

  expect(settings.current.theme).toBe('oled')
  expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Theme' }))
  await user.keyboard('{Escape}')

  expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument()
  expect(onClose).not.toHaveBeenCalled()
})

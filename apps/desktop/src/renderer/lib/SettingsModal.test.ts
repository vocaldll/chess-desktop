import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { coerceSettings, defaultSettings } from '$shared/settings'
import type { ShortcutCommand } from '$shared/shortcuts'
import { notices } from './notices.svelte'
import SettingsModal from './SettingsModal.svelte'
import { settings } from './settings.svelte'

vi.mock('./updates.svelte', () => ({ updates: { info: { canCheck: false } } }))

let sendShortcut: (command: ShortcutCommand) => void

function stubApi({
  shortcuts,
  ...api
}: {
  shortcuts?: object
  [name: string]: unknown
} = {}): void {
  vi.stubGlobal('api', {
    ...api,
    shortcuts: {
      onCommand: (listener: typeof sendShortcut) => {
        sendShortcut = listener
        return vi.fn()
      },
      setRecording: vi.fn(),
      ...shortcuts,
    },
  })
}

beforeEach(() => stubApi())

afterEach(() => {
  vi.unstubAllGlobals()
  settings.current = { ...defaultSettings }
})

function tab(name: string): HTMLElement {
  return screen.getByRole('tab', { name })
}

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

it('navigates categories with the keyboard and keeps focus inside Settings', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  const { rerender } = render(SettingsModal, { open: true, onClose })

  expect(tab('General')).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(tab('Sites')).toHaveFocus()
  expect(screen.getByRole('tabpanel', { name: 'Sites' })).toBeVisible()
  expect(screen.queryByRole('checkbox', { name: 'Always on top' })).not.toBeInTheDocument()
  await user.tab({ shift: true })
  expect(screen.getByRole('searchbox')).toHaveFocus()
  await user.tab({ shift: true })
  expect(screen.getByRole('checkbox', { name: 'Review on Lichess' })).toHaveFocus()
  await user.tab()
  expect(screen.getByRole('searchbox')).toHaveFocus()
  await user.tab()
  expect(tab('Sites')).toHaveFocus()
  await user.keyboard('{End}')
  expect(tab('About')).toHaveFocus()
  expect(screen.queryByText('Simulate update')).not.toBeInTheDocument()
  await user.keyboard('{ArrowUp}')
  expect(tab('Keyboard shortcuts')).toHaveFocus()
  await user.keyboard('{Home}{ArrowDown}{ArrowDown}{ArrowDown}')
  expect(tab('Gameplay')).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalledOnce()

  await rerender({ open: false, onClose })
  await rerender({ open: true, onClose })
  expect(tab('Gameplay')).toHaveFocus()
  expect(screen.getByRole('checkbox', { name: 'Hide ratings' })).toBeVisible()
})

it('edits matching settings across categories and returns to the previous tab on Escape', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  const set = vi.fn(async (key: string, value: boolean) => ({ ...defaultSettings, [key]: value }))
  stubApi({ settings: { set } })
  render(SettingsModal, { open: true, onClose })
  await user.click(tab('Gameplay'))
  const search = screen.getByRole('searchbox', { name: 'Search settings' })
  await user.type(search, '  TOP  window')
  const toggle = screen.getByRole('checkbox', { name: 'Always on top' })
  expect(screen.queryByRole('checkbox', { name: 'Hide ratings' })).not.toBeInTheDocument()
  await user.click(toggle)
  expect(set).toHaveBeenCalledWith('alwaysOnTop', true)
  expect(toggle).toBeChecked()
  await user.keyboard('{Escape}')
  expect(onClose).not.toHaveBeenCalled()
  expect(search).toHaveFocus()
  expect(search).toHaveValue('')
  expect(screen.getByRole('tabpanel', { name: 'Gameplay' })).toBeVisible()
})

it('searches only available settings and shortcuts and clears the query on navigation', async () => {
  const user = userEvent.setup()
  settings.current = { ...defaultSettings, singleSite: 'chesscom' }
  render(SettingsModal, { open: true, onClose: vi.fn() })
  const search = screen.getByRole('searchbox')
  await user.type(search, 'lichess')
  expect(screen.getByRole('checkbox', { name: 'Lichess' })).not.toBeChecked()
  expect(screen.getByRole('button', { name: 'Clear Lichess data' })).toBeEnabled()
  expect(screen.queryByText('Review on Lichess')).not.toBeInTheDocument()
  expect(screen.queryByText('Switch to Lichess')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Clear search' }))
  expect(search).toHaveFocus()
  await user.type(search, 'reload')
  expect(screen.getByRole('button', { name: 'Edit reload the page shortcut 1' })).toBeVisible()
  expect(screen.queryByText('Shortcut messages')).not.toBeInTheDocument()
  await user.type(search, 'xyz')
  expect(screen.getByRole('status')).toHaveTextContent('No settings found')
  await user.click(tab('Performance'))
  expect(search).toHaveValue('')
  expect(screen.getByRole('checkbox', { name: 'Hardware acceleration' })).toBeVisible()
})

it('focuses search with the find shortcut and shows its current key', async () => {
  const user = userEvent.setup()
  const find = { key: 'k', control: true, alt: false, shift: false }
  settings.current = { ...defaultSettings, shortcutOverrides: { find: { 0: find } } }
  render(SettingsModal, { open: true, onClose: vi.fn() })
  const search = screen.getByRole<HTMLInputElement>('searchbox')
  expect(screen.getByText('Ctrl+K')).toBeVisible()

  sendShortcut('find')
  expect(search).toHaveFocus()
  await user.type(search, 'chat')
  expect(screen.queryByText('Ctrl+K')).not.toBeInTheDocument()

  screen.getByRole('checkbox', { name: 'Hide chat' }).focus()
  sendShortcut('find')
  await tick()
  expect(search).toHaveFocus()
  expect([search.selectionStart, search.selectionEnd]).toEqual([0, 4])
})

it('tests notifications without turning them on', async () => {
  const user = userEvent.setup()
  const test = vi.fn()
  const set = vi.fn()
  settings.current = { ...defaultSettings, notificationsEnabled: false, moveNotifications: false }
  stubApi({ notifications: { test }, settings: { set } })
  render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('General'))

  await user.click(screen.getByRole('button', { name: 'Test game start notifications' }))
  await user.click(screen.getByRole('button', { name: 'Test move notifications' }))

  expect(test.mock.calls).toEqual([['start'], ['move']])
  expect(set).not.toHaveBeenCalled()
})

it('sets each notification sound separately while that notification is on', async () => {
  const user = userEvent.setup()
  settings.current = { ...defaultSettings }
  stubApi({
    settings: {
      set: async (key: string, value: boolean) => ({ ...settings.current, [key]: value }),
    },
  })
  render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.type(screen.getByRole('searchbox'), 'sound')
  const start = screen.getByRole('button', {
    name: 'Play system sound for game start notifications',
  })
  const move = screen.getByRole('button', { name: 'Play system sound for move notifications' })
  expect(start).toHaveAttribute('aria-pressed', 'false')
  expect(move).toBeDisabled()

  await user.click(start)
  expect(start).toHaveAttribute('aria-pressed', 'true')
  expect(settings.current).toMatchObject({ notificationSound: true, moveNotificationSound: false })

  await user.click(screen.getByRole('checkbox', { name: 'Move notifications' }))
  expect(move).toBeEnabled()
})

it('stops recording on Escape or when leaving the shortcuts tab', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  const setRecording = vi.fn()
  stubApi({ shortcuts: { setRecording } })
  render(SettingsModal, { open: true, onClose })
  await user.click(tab('Keyboard shortcuts'))
  const edit = screen.getByRole('button', { name: 'Edit reload the page shortcut 1' })

  await user.click(edit)
  expect(setRecording).toHaveBeenLastCalledWith(true)
  await user.keyboard('{Escape}')
  expect(setRecording).toHaveBeenLastCalledWith(false)
  expect(onClose).not.toHaveBeenCalled()
  await user.click(edit)
  await user.click(tab('General'))
  expect(setRecording).toHaveBeenLastCalledWith(false)
  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalledOnce()
})

it('records shortcuts typed on another keyboard layout by their position', async () => {
  const user = userEvent.setup()
  const set = vi.fn(async (key: string, value: unknown) => ({ ...defaultSettings, [key]: value }))
  stubApi({ settings: { set } })
  render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('Keyboard shortcuts'))

  await user.click(screen.getByRole('button', { name: 'Edit reload the page shortcut 1' }))
  await fireEvent.keyDown(window, { key: 'а', code: 'KeyF', ctrlKey: true })
  expect(screen.getByText('Not available')).toBeVisible()
  expect(set).not.toHaveBeenCalled()

  await fireEvent.keyDown(window, { key: 'л', code: 'KeyK', ctrlKey: true })
  expect(set).toHaveBeenCalledExactlyOnceWith('shortcutOverrides', {
    reload: { 0: { key: 'k', control: true, alt: false, shift: false } },
  })
})

it.each(['Later', 'Restart now'])('saves acceleration before choosing %s', async (choice) => {
  const user = userEvent.setup()
  const restart = vi.fn()
  const onClose = vi.fn()
  stubApi({
    settings: {
      set: async (key: string, value: boolean) => ({ ...defaultSettings, [key]: value }),
    },
    window: { restart },
  })
  const { container } = render(SettingsModal, { open: true, onClose })
  const dialog = stubDialog(container, 'restart-title')

  await user.click(tab('Performance'))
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

it('keeps one site enabled and restores dependent controls when both are enabled', async () => {
  const user = userEvent.setup()
  settings.current = { ...defaultSettings, keepSitesLoaded: false }
  stubApi({
    settings: {
      set: async (key: string, value: unknown) =>
        coerceSettings({ ...settings.current, [key]: value }),
    },
    webview: { isPlaying: async () => false },
  })
  render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('Sites'))
  const chesscom = screen.getByRole('checkbox', { name: 'Chess.com' })
  const lichess = screen.getByRole('checkbox', { name: 'Lichess' })

  await user.click(chesscom)
  expect(chesscom).not.toBeChecked()
  expect(lichess).toBeChecked()
  expect(lichess).toBeDisabled()
  expect(screen.queryByText('Review on Lichess')).not.toBeInTheDocument()
  await user.click(tab('Performance'))
  expect(screen.getByRole('checkbox', { name: 'Hardware acceleration' })).toBeEnabled()
  expect(screen.queryByText('Keep both sites loaded')).not.toBeInTheDocument()
  await user.click(tab('Privacy'))
  expect(screen.getByRole('button', { name: 'Clear Chess.com data' })).toBeEnabled()
  await user.click(tab('Keyboard shortcuts'))
  expect(screen.queryByText('Switch to Chess.com')).not.toBeInTheDocument()
  expect(screen.queryByText('Switch to Lichess')).not.toBeInTheDocument()
  await user.click(tab('Sites'))

  await user.click(screen.getByRole('checkbox', { name: 'Chess.com' }))
  expect(screen.getByRole('checkbox', { name: 'Lichess' })).toBeEnabled()
  expect(screen.getByRole('checkbox', { name: 'Review on Lichess' })).toBeChecked()
  await user.click(tab('Performance'))
  expect(screen.getByRole('checkbox', { name: 'Keep both sites loaded' })).not.toBeChecked()
})

it('keeps a background game open until disabling its site is confirmed', async () => {
  const user = userEvent.setup()
  const set = vi.fn(async () => ({ ...defaultSettings, singleSite: 'chesscom' }))
  const isPlaying = vi.fn().mockResolvedValue(true)
  stubApi({
    settings: { set },
    webview: { isPlaying },
  })
  const { container } = render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('Sites'))
  const dialog = stubDialog(container, 'disable-site-title')
  const lichess = screen.getByRole('checkbox', { name: 'Lichess' })
  await user.click(lichess)
  expect(isPlaying).toHaveBeenCalledWith('lichess')
  expect(dialog).toHaveTextContent('Disable Lichess?')
  expect(dialog).toHaveTextContent('lose on time')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(lichess).toBeChecked()
  expect(set).not.toHaveBeenCalled()

  await user.click(lichess)
  await user.click(within(dialog).getByRole('button', { name: 'Disable site' }))
  expect(set).toHaveBeenCalledExactlyOnceWith('singleSite', 'chesscom')
  expect(lichess).not.toBeChecked()
})

it.each([true, false])(
  'keeps both sites loaded while a background game is live (%s)',
  async (playing) => {
    const user = userEvent.setup()
    const set = vi.fn(async (key: string, value: boolean) => ({ ...defaultSettings, [key]: value }))
    const isPlaying = vi.fn().mockResolvedValue(playing)
    stubApi({ settings: { set }, webview: { isPlaying } })
    render(SettingsModal, { open: true, onClose: vi.fn() })
    await user.click(tab('Performance'))
    const toggle = screen.getByRole('checkbox', { name: 'Keep both sites loaded' })

    await user.click(toggle)

    expect(isPlaying).toHaveBeenCalledExactlyOnceWith('lichess')
    if (playing) {
      await waitFor(() => expect(notices.current?.title).toBe('Finish your Lichess game first'))
      expect(toggle).toBeChecked()
      expect(set).not.toHaveBeenCalled()
    } else {
      await waitFor(() => expect(toggle).not.toBeChecked())
    }
  },
)

it('unlocks the Discord details and saves the chosen timer', async () => {
  const user = userEvent.setup()
  const set = vi.fn(async (key: string, value: unknown) => ({ ...settings.current, [key]: value }))
  stubApi({ settings: { set } })
  render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('Integrations'))
  const name = screen.getByRole('checkbox', { name: 'Opponent’s name' })
  const gameTime = screen.getByRole('radio', { name: 'Game' })
  expect(name).toBeDisabled()
  expect(gameTime).toBeDisabled()

  await user.click(screen.getByRole('checkbox', { name: 'Discord Rich Presence' }))
  await user.click(name)
  expect(name).toBeChecked()
  await user.click(gameTime)
  expect(gameTime).toBeChecked()
  expect(set).toHaveBeenLastCalledWith('discordTimer', 'game')

  await user.click(screen.getByRole('checkbox', { name: 'Activity' }))
  expect(name).toBeDisabled()
  expect(gameTime).toBeEnabled()
})

it('shows that hidden ratings and opponents stay off Discord', async () => {
  const user = userEvent.setup()
  settings.current = {
    ...defaultSettings,
    discordRpcEnabled: true,
    discordOwnRating: true,
    discordOpponentName: true,
    hideRatings: true,
  }
  render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('Integrations'))

  const rating = screen.getByRole('checkbox', { name: 'Your rating' })
  expect(rating).toBeDisabled()
  expect(rating).not.toBeChecked()
  expect(screen.getAllByText('Off while Hide ratings is on.')).toHaveLength(2)
  expect(screen.getByRole('checkbox', { name: 'Opponent’s name' })).toBeChecked()
})

it('keeps shortcut messages with the keyboard shortcuts', async () => {
  const user = userEvent.setup()
  const set = vi.fn(async (key: string, value: boolean) => ({ ...defaultSettings, [key]: value }))
  stubApi({ settings: { set } })
  render(SettingsModal, { open: true, onClose: vi.fn() })

  expect(screen.queryByRole('checkbox', { name: 'Shortcut messages' })).not.toBeInTheDocument()
  await user.click(tab('Keyboard shortcuts'))
  await user.click(screen.getByRole('checkbox', { name: 'Shortcut messages' }))

  expect(set).toHaveBeenCalledWith('shortcutMessages', false)
})

it('says how many accounts clearing a site signs out', async () => {
  const user = userEvent.setup()
  const list = [
    { id: 'main', name: 'Main' },
    { id: 'alt', name: 'Alt' },
  ]
  settings.current = {
    ...defaultSettings,
    accounts: { ...defaultSettings.accounts, chesscom: { active: 'main', list } },
  }
  stubApi({ webview: { isPlaying: vi.fn().mockResolvedValue(false) } })
  const { container } = render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('Privacy'))
  stubDialog(container, 'clear-site-data-title')

  await user.click(screen.getByRole('button', { name: 'Clear Chess.com data' }))
  const prompt = screen.getByRole('dialog', { name: 'Clear Chess.com data?' })
  expect(prompt).toHaveTextContent('signed out of all 2 accounts')
  await user.click(within(prompt).getByRole('button', { name: 'Cancel' }))
})

it.each([
  { playing: false, warning: 'Your account and games aren’t affected.' },
  { playing: true, warning: 'you could lose on time' },
])('asks before clearing a site (playing there: $playing)', async ({ playing, warning }) => {
  const user = userEvent.setup()
  const clearData = vi.fn().mockResolvedValue(undefined)
  const isPlaying = vi.fn().mockResolvedValue(playing)
  const set = vi.fn(async (key: string, value: unknown) => ({ ...defaultSettings, [key]: value }))
  stubApi({ settings: { set }, webview: { clearData, isPlaying } })
  const { container } = render(SettingsModal, { open: true, onClose: vi.fn() })
  await user.click(tab('Privacy'))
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

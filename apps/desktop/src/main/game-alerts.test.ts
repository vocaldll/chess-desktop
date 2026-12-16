import { beforeEach, describe, expect, it, vi } from 'vitest'

const notifications = vi.hoisted(
  () =>
    [] as {
      options: unknown
      click?: () => void
      show: ReturnType<typeof vi.fn>
      close: ReturnType<typeof vi.fn>
    }[],
)

const getSettings = vi.hoisted(() => vi.fn())

vi.mock('./store', () => ({ getSettings }))
vi.mock('electron', () => ({
  Notification: class {
    click?: () => void
    readonly show = vi.fn()
    readonly close = vi.fn()

    constructor(readonly options: unknown) {
      notifications.push(this)
    }

    on(_event: 'click', listener: () => void): void {
      this.click = listener
    }
  },
}))

import { defaultSettings } from '../shared/settings'
import { clearGameAlerts, showGameNotification, showTestNotification } from './game-alerts'

function fakeWindow() {
  return {
    isDestroyed: vi.fn().mockReturnValue(false),
    isMinimized: vi.fn().mockReturnValue(true),
    restore: vi.fn(),
    focus: vi.fn(),
    flashFrame: vi.fn(),
    webContents: { send: vi.fn() },
  }
}

describe('game notifications', () => {
  beforeEach(() => {
    notifications.length = 0
    getSettings.mockReturnValue(defaultSettings)
  })

  it.each([
    ['Blitz 5+5', 'Blitz 5+5 on Chess.com'],
    [null, 'Chess.com'],
  ])('describes the game mode %j', (mode, body) => {
    showGameNotification(fakeWindow() as never, 'chesscom', 'start', mode)
    expect(notifications[0].options).toMatchObject({ title: 'Your game has started', body })
    expect(notifications[0].show).toHaveBeenCalledOnce()
  })

  it.each([
    ['notificationSound', 'start', 'move'],
    ['moveNotificationSound', 'move', 'start'],
  ] as const)('%s only affects %s notifications', (setting, audible, silent) => {
    const window = fakeWindow() as never
    showGameNotification(window, 'chesscom', audible, null)
    getSettings.mockReturnValue({ ...defaultSettings, soundMuted: true, [setting]: true })
    showGameNotification(window, 'chesscom', audible, null)
    showTestNotification(window, 'chesscom', audible)
    showGameNotification(window, 'chesscom', silent, null)

    expect(notifications.map(({ options }) => options)).toMatchObject([
      { silent: true },
      { silent: false },
      { silent: false },
      { silent: true },
    ])
  })

  it('replaces the previous notification', () => {
    const window = fakeWindow()
    showGameNotification(window as never, 'lichess', 'start', 'Rapid 10+5')
    showGameNotification(window as never, 'lichess', 'move', 'Rapid 10+5')
    expect(notifications[0].close).toHaveBeenCalledOnce()
    expect(notifications[1].options).toMatchObject({
      title: "It's your move",
      body: 'Rapid 10+5 on Lichess',
    })
  })

  it('opens the game when clicked', () => {
    const window = fakeWindow()
    showGameNotification(window as never, 'chesscom', 'move', null)
    notifications[0].click?.()
    expect(window.restore).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
    expect(window.webContents.send).toHaveBeenCalledWith('shortcuts:triggered', 'switch-chesscom')
  })

  it('previews a notification without switching sites when clicked', () => {
    const window = fakeWindow()
    showTestNotification(window as never, 'lichess', 'move')
    expect(notifications[0].options).toMatchObject({
      title: "It's your move",
      body: 'Blitz 5+3 on Lichess',
    })
    expect(notifications[0].show).toHaveBeenCalledOnce()
    notifications[0].click?.()
    expect(window.focus).toHaveBeenCalledOnce()
    expect(window.webContents.send).not.toHaveBeenCalled()
  })

  it('is dismissed along with the taskbar flash', () => {
    const window = fakeWindow()
    showGameNotification(window as never, 'chesscom', 'move', null)
    clearGameAlerts(window as never)
    expect(notifications[0].close).toHaveBeenCalledOnce()
    expect(window.flashFrame).toHaveBeenCalledWith(false)
  })
})

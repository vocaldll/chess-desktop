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

import { clearGameAlerts, notifyGameStart } from './game-alerts'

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

describe('game start notification', () => {
  beforeEach(() => {
    notifications.length = 0
  })

  it.each([
    ['Blitz 5+5', 'Blitz 5+5 on Chess.com'],
    [null, 'Chess.com'],
  ])('describes the game mode %j', (mode, body) => {
    notifyGameStart(fakeWindow() as never, 'chesscom', mode)
    expect(notifications[0].options).toMatchObject({ title: 'Your game has started', body })
    expect(notifications[0].show).toHaveBeenCalledOnce()
  })

  it('opens the game when clicked', () => {
    const window = fakeWindow()
    notifyGameStart(window as never, 'chesscom', null)
    notifications[0].click?.()
    expect(window.restore).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
    expect(window.webContents.send).toHaveBeenCalledWith('shortcuts:triggered', 'switch-chesscom')
  })

  it('is dismissed along with the taskbar flash', () => {
    const window = fakeWindow()
    notifyGameStart(window as never, 'chesscom', null)
    clearGameAlerts(window as never)
    expect(notifications[0].close).toHaveBeenCalledOnce()
    expect(window.flashFrame).toHaveBeenCalledWith(false)
  })
})

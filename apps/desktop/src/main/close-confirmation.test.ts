import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc-channels'

type Respond = (event: unknown, confirmed: unknown) => void

const mocks = vi.hoisted(() => ({
  hasOngoingGame: vi.fn(),
  responders: new Set<unknown>(),
}))

vi.mock('electron', () => ({
  ipcMain: {
    on: (_channel: string, listener: unknown) => mocks.responders.add(listener),
    removeListener: (_channel: string, listener: unknown) => mocks.responders.delete(listener),
  },
}))
vi.mock('./webview', () => ({ hasOngoingGame: mocks.hasOngoingGame }))

import { confirmLeavingGame } from './close-confirmation'

function fakeWindow() {
  const closed = new Set<() => void>()
  return {
    webContents: { send: vi.fn() },
    isDestroyed: vi.fn().mockReturnValue(false),
    once: (_event: string, listener: () => void) => closed.add(listener),
    removeListener: (_event: string, listener: () => void) => closed.delete(listener),
    close: () => {
      for (const listener of closed) listener()
    },
  }
}

function respond(sender: unknown, confirmed: unknown): void {
  for (const listener of mocks.responders) (listener as Respond)({ sender }, confirmed)
}

async function asked(window: ReturnType<typeof fakeWindow>): Promise<void> {
  await vi.waitFor(() =>
    expect(window.webContents.send).toHaveBeenCalledWith(IPC.window.closeRequested),
  )
}

describe('leaving a game', () => {
  beforeEach(() => {
    mocks.responders.clear()
    mocks.hasOngoingGame.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not ask when no game is active', async () => {
    mocks.hasOngoingGame.mockResolvedValue(false)
    const window = fakeWindow()

    expect(await confirmLeavingGame(window as never)).toBe(true)
    expect(window.webContents.send).not.toHaveBeenCalled()
  })

  it('asks when a page never says whether a game is active', async () => {
    vi.useFakeTimers()
    mocks.hasOngoingGame.mockReturnValue(new Promise(() => {}))
    const window = fakeWindow()
    const result = confirmLeavingGame(window as never)

    await vi.advanceTimersByTimeAsync(2_000)
    expect(window.webContents.send).toHaveBeenCalledWith(IPC.window.closeRequested)

    respond(window.webContents, true)
    expect(await result).toBe(true)
  })

  it.each([true, false])('returns the answer and stops listening (%s)', async (answer) => {
    const window = fakeWindow()
    const result = confirmLeavingGame(window as never)
    await asked(window)

    respond(window.webContents, answer)

    expect(await result).toBe(answer)
    expect(mocks.responders.size).toBe(0)
  })

  it('ignores invalid and foreign answers', async () => {
    const window = fakeWindow()
    const result = confirmLeavingGame(window as never)
    await asked(window)

    respond({}, true)
    respond(window.webContents, 'true')
    respond(window.webContents, false)

    expect(await result).toBe(false)
  })

  it('asks once for overlapping requests, then again for a new one', async () => {
    const window = fakeWindow()
    const first = confirmLeavingGame(window as never)
    const second = confirmLeavingGame(window as never)
    await asked(window)
    respond(window.webContents, false)

    expect(await Promise.all([first, second])).toEqual([false, false])
    expect(window.webContents.send).toHaveBeenCalledOnce()

    const third = confirmLeavingGame(window as never)
    await vi.waitFor(() => expect(window.webContents.send).toHaveBeenCalledTimes(2))
    respond(window.webContents, true)
    expect(await third).toBe(true)
  })

  it('gives up when the window closes before an answer', async () => {
    const window = fakeWindow()
    const result = confirmLeavingGame(window as never)
    await asked(window)

    window.close()

    expect(await result).toBe(false)
    expect(mocks.responders.size).toBe(0)
  })
})

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LICHESS_IMPORT_URL } from '../shared/lichess-review'

const electron = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void

  class FakeContents {
    readonly handlers = new Map<string, Handler[]>()
    readonly setWindowOpenHandler = vi.fn()
    readonly setAudioMuted = vi.fn()
    readonly executeJavaScriptInIsolatedWorld = vi.fn()
    readonly executeJavaScript = vi.fn().mockResolvedValue(true)
    url = ''

    on(event: string, handler: Handler): void {
      const handlers = this.handlers.get(event) ?? []
      handlers.push(handler)
      this.handlers.set(event, handlers)
    }

    emit(event: string, ...args: unknown[]): void {
      for (const handler of this.handlers.get(event) ?? []) {
        handler(...args)
      }
    }

    getURL(): string {
      return this.url
    }
  }

  class BrowserWindow {
    static readonly instances: BrowserWindow[] = []
    readonly handlers = new Map<string, Handler[]>()
    readonly webContents = new FakeContents()
    readonly loadURL = vi.fn().mockResolvedValue(undefined)
    destroyed = false

    constructor(readonly options: unknown) {
      BrowserWindow.instances.push(this)
    }

    on(event: string, handler: Handler): void {
      const handlers = this.handlers.get(event) ?? []
      handlers.push(handler)
      this.handlers.set(event, handlers)
    }

    emit(event: string, ...args: unknown[]): void {
      for (const handler of this.handlers.get(event) ?? []) {
        handler(...args)
      }
    }

    isDestroyed(): boolean {
      return this.destroyed
    }

    destroy(): void {
      this.destroyed = true
      this.emit('closed')
    }
  }

  return { BrowserWindow }
})

vi.mock('electron', () => ({ BrowserWindow: electron.BrowserWindow }))

import {
  closeReviewWindows,
  exportHistoryGame,
  importGameOnLichess,
  submitLichessImport,
} from './lichess-import'

function latestWindow(): InstanceType<typeof electron.BrowserWindow> {
  const window = electron.BrowserWindow.instances.at(-1)
  if (!window) {
    throw new Error('Expected an import window')
  }
  return window
}

describe('Lichess import form', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('fills the PGN, enables analysis, and submits the form', () => {
    document.body.innerHTML = `
      <form class="import" action="/import">
        <textarea name="pgn"></textarea>
        <input name="analyse" type="checkbox">
      </form>
    `
    const submit = vi
      .spyOn(HTMLFormElement.prototype, 'requestSubmit')
      .mockImplementation(() => undefined)

    expect(submitLichessImport('[Event "Test"]')).toBe(true)
    expect(document.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('[Event "Test"]')
    expect(document.querySelector<HTMLInputElement>('input')?.checked).toBe(true)
    expect(submit).toHaveBeenCalledOnce()

    submit.mockRestore()
  })

  it('returns false when the import form is unavailable', () => {
    expect(submitLichessImport('[Event "Test"]')).toBe(false)
  })

  it('still submits when signed-out analysis is unavailable', () => {
    document.body.innerHTML = `
      <form class="import" action="/import">
        <textarea name="pgn"></textarea>
        <input name="analyse" type="checkbox" disabled>
      </form>
    `
    const submit = vi
      .spyOn(HTMLFormElement.prototype, 'requestSubmit')
      .mockImplementation(() => undefined)

    expect(submitLichessImport('[Event "Test"]')).toBe(true)
    expect(document.querySelector<HTMLInputElement>('input')?.checked).toBe(false)
    expect(submit).toHaveBeenCalledOnce()

    submit.mockRestore()
  })
})

describe('Chess.com history export', () => {
  const url = 'https://www.chess.com/game/live/123'

  it('exports the requested game in a muted window and closes it', async () => {
    const pgn = '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 1-0'
    const result = exportHistoryGame(url)
    const window = latestWindow()
    window.webContents.url = url
    window.webContents.executeJavaScriptInIsolatedWorld.mockResolvedValue(pgn)

    await expect(result).resolves.toBe(pgn)
    expect(window.loadURL).toHaveBeenCalledWith(url)
    expect(window.webContents.setAudioMuted).toHaveBeenCalledWith(true)
    expect(window.destroyed).toBe(true)
  })

  it('follows Chess.com to a newer address for the same game', async () => {
    const pgn = '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 1-0'
    const result = exportHistoryGame(url)
    const window = latestWindow()
    const redirect = {
      url: 'https://www.chess.com/game/123',
      isMainFrame: true,
      preventDefault: vi.fn(),
    }
    window.webContents.emit('will-redirect', redirect)
    window.webContents.url = 'https://www.chess.com/live/game/123'
    window.webContents.executeJavaScriptInIsolatedWorld.mockResolvedValue(pgn)

    await expect(result).resolves.toBe(pgn)
    expect(redirect.preventDefault).not.toHaveBeenCalled()
  })

  it('rejects links outside Chess.com before opening a window', async () => {
    const count = electron.BrowserWindow.instances.length
    await expect(exportHistoryGame('https://example.com/game/live/123')).rejects.toThrow(
      'Invalid Chess.com game',
    )
    expect(electron.BrowserWindow.instances).toHaveLength(count)
  })

  it('closes the window without exporting a different game after a redirect', async () => {
    const result = exportHistoryGame(url)
    const window = latestWindow()
    window.webContents.url = 'https://www.chess.com/game/live/456'

    await expect(result).rejects.toThrow('Chess.com game unavailable')
    expect(window.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
    expect(window.destroyed).toBe(true)
  })
})

describe('hidden Lichess import window', () => {
  beforeEach(() => {
    electron.BrowserWindow.instances.length = 0
    vi.useRealTimers()
  })

  it('closes a pending review before it submits the game', async () => {
    const result = importGameOnLichess('[Event "Test"]')
    const window = latestWindow()
    closeReviewWindows()

    await expect(result).rejects.toThrow('window closed')
    expect(window.destroyed).toBe(true)
    expect(window.webContents.executeJavaScript).not.toHaveBeenCalled()
  })

  it('submits the PGN and resolves after navigation to a game', async () => {
    const result = importGameOnLichess('[Event "Test"]')
    const window = latestWindow()
    window.webContents.url = LICHESS_IMPORT_URL

    window.webContents.emit('dom-ready')
    await vi.waitFor(() => expect(window.webContents.executeJavaScript).toHaveBeenCalledOnce())

    window.webContents.emit('did-navigate', {}, 'https://lichess.org/game/AbCd1234')

    await expect(result).resolves.toBe('https://lichess.org/AbCd1234')
    expect(window.loadURL).toHaveBeenCalledWith(LICHESS_IMPORT_URL)
    expect(window.destroyed).toBe(true)
  })

  it.each(['will-navigate', 'will-redirect'])('rejects %s away from Lichess', async (name) => {
    const result = importGameOnLichess('[Event "Test"]')
    const rejection = expect(result).rejects.toThrow('left the expected site')
    const event = { preventDefault: vi.fn(), url: 'https://example.com/', isMainFrame: true }

    latestWindow().webContents.emit(name, event, event.url)

    await rejection
    expect(event.preventDefault).toHaveBeenCalledOnce()
  })

  it('rejects when the import times out', async () => {
    vi.useFakeTimers()
    const result = importGameOnLichess('[Event "Test"]')
    const rejection = expect(result).rejects.toThrow('timed out')

    await vi.advanceTimersByTimeAsync(20_000)

    await rejection
    expect(latestWindow().destroyed).toBe(true)
    vi.useRealTimers()
  })

  it('rejects when the import form cannot be submitted', async () => {
    const result = importGameOnLichess('[Event "Test"]')
    const window = latestWindow()
    window.webContents.url = LICHESS_IMPORT_URL
    window.webContents.executeJavaScript.mockResolvedValue(false)

    window.webContents.emit('dom-ready')

    await expect(result).rejects.toThrow('form was unavailable')
  })
})

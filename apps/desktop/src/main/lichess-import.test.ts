import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LICHESS_IMPORT_URL } from '../shared/lichess-review'
import { defaultSettings } from '../shared/settings'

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

  return { BrowserWindow, importFetch: vi.fn(), siteFetch: vi.fn(), fromPartition: vi.fn() }
})

const getSettings = vi.hoisted(() => vi.fn())

vi.mock('./store', () => ({ getSettings }))
vi.mock('electron', () => ({
  BrowserWindow: electron.BrowserWindow,
  net: { fetch: electron.importFetch },
  session: { fromPartition: electron.fromPartition },
}))

import {
  cancelReviews,
  exportHistoryGame,
  importGameOnLichess,
  requestLichessAnalysis,
} from './lichess-import'

function latestWindow(): InstanceType<typeof electron.BrowserWindow> {
  const window = electron.BrowserWindow.instances.at(-1)
  if (!window) {
    throw new Error('Expected an import window')
  }
  return window
}

describe('Chess.com history export', () => {
  beforeEach(() => {
    getSettings.mockReturnValue(defaultSettings)
  })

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

  it('closes a pending export when reviews are cancelled', async () => {
    const result = exportHistoryGame(url)
    const window = latestWindow()
    window.webContents.url = 'about:blank'

    cancelReviews()

    expect(window.destroyed).toBe(true)
    await expect(result).rejects.toThrow()
  })
})

function pendingUntilAborted(_url: string, { signal }: RequestInit): Promise<Response> {
  return new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason))
  })
}

describe('Lichess import', () => {
  const pgn = '[Event "Live Chess"]\n[White "A & B"]\n[Result "1-0"]\n\n1. e4+ e5 1-0'

  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('imports the game without any Lichess account and returns its address', async () => {
    electron.importFetch.mockResolvedValue(
      Response.json({ id: 'AbCd1234', url: 'https://lichess.org/game/AbCd1234' }),
    )

    await expect(importGameOnLichess(pgn)).resolves.toBe('https://lichess.org/AbCd1234')

    const [url, request] = electron.importFetch.mock.calls[0]
    expect(url).toBe(LICHESS_IMPORT_URL)
    expect(request).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' })
    expect(new URLSearchParams(String(request.body)).get('pgn')).toBe(pgn)
    expect(electron.fromPartition).not.toHaveBeenCalled()
  })

  it.each([
    ['is refused', () => Response.json({ error: 'Invalid PGN' }, { status: 400 })],
    ['has no address', () => Response.json({})],
    ['points away from Lichess', () => Response.json({ url: 'https://example.com/AbCd1234' })],
    ['is not a game', () => Response.json({ url: 'https://lichess.org/paste' })],
  ])('fails when the response %s', async (_case, response) => {
    electron.importFetch.mockResolvedValue(response())

    await expect(importGameOnLichess(pgn)).rejects.toThrow('Lichess import failed')
  })

  it('reports when Lichess limits imports', async () => {
    electron.importFetch.mockResolvedValue(new Response(null, { status: 429 }))

    await expect(importGameOnLichess(pgn)).rejects.toThrow('Lichess import limit reached')
  })

  it('reports an import that takes too long', async () => {
    const timeout = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    electron.importFetch.mockImplementation(pendingUntilAborted)
    const result = importGameOnLichess(pgn)

    timeout.abort()

    await expect(result).rejects.toThrow('Lichess import timed out')
    vi.restoreAllMocks()
  })

  it('cancels a pending import without affecting later ones', async () => {
    electron.importFetch.mockImplementationOnce(pendingUntilAborted)
    const cancelled = importGameOnLichess(pgn)
    cancelReviews()
    await expect(cancelled).rejects.toThrow('aborted')

    electron.importFetch.mockResolvedValue(Response.json({ url: 'https://lichess.org/AbCd1234' }))
    await expect(importGameOnLichess(pgn)).resolves.toBe('https://lichess.org/AbCd1234')
  })
})

describe('Lichess analysis request', () => {
  const gameUrl = 'https://lichess.org/AbCd1234'

  beforeEach(() => {
    vi.resetAllMocks()
    electron.fromPartition.mockReturnValue({ fetch: electron.siteFetch })
    getSettings.mockReturnValue(defaultSettings)
  })

  it("asks for an analysis with the player's Lichess session", async () => {
    electron.siteFetch.mockResolvedValue(new Response(null, { status: 204 }))

    await requestLichessAnalysis(gameUrl)

    expect(electron.fromPartition).toHaveBeenCalledWith('persist:lichess')
    expect(electron.siteFetch).toHaveBeenCalledExactlyOnceWith(
      `${gameUrl}/request-analysis`,
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      }),
    )
    expect(electron.importFetch).not.toHaveBeenCalled()
  })

  it('uses the current Lichess account', async () => {
    const list = [{ id: 'alt', name: 'Alt' }]
    getSettings.mockReturnValue({
      ...defaultSettings,
      accounts: { ...defaultSettings.accounts, lichess: { active: 'alt', list } },
    })

    await requestLichessAnalysis(gameUrl)

    expect(electron.fromPartition).toHaveBeenCalledExactlyOnceWith('persist:lichess-alt')
  })

  it('still opens the game when the player is signed out', async () => {
    electron.siteFetch.mockRejectedValue(new Error('Redirect was cancelled'))

    await expect(requestLichessAnalysis(gameUrl)).resolves.toBeUndefined()
  })

  it('stops waiting when reviews are cancelled', async () => {
    electron.siteFetch.mockImplementation(pendingUntilAborted)
    const result = requestLichessAnalysis(gameUrl)

    cancelReviews()

    await expect(result).resolves.toBeUndefined()
  })
})

import { BrowserWindow, net, session } from 'electron'
import { activePartition } from '../shared/accounts'
import { readCurrentGamePgn } from '../shared/chesscom-export'
import {
  chesscomGameKey,
  isHistoryGame,
  isReviewPgn,
  LICHESS_IMPORT_URL,
  lichessGameKey,
} from '../shared/lichess-review'
import { isSiteURL, SITES } from '../shared/sites'
import { getSettings } from './store'

const IMPORT_TIMEOUT = 20_000
const ANALYSIS_TIMEOUT = 5_000
const exportWindows = new Set<BrowserWindow>()
let requests = new AbortController()

export function cancelReviews(): void {
  for (const window of exportWindows) window.destroy()
  requests.abort()
  requests = new AbortController()
}

function exportWindow(): BrowserWindow {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      partition: activePartition(getSettings().accounts, 'chesscom'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  exportWindows.add(window)
  window.on('closed', () => exportWindows.delete(window))
  return window
}

export async function exportHistoryGame(url: string): Promise<string> {
  if (!isHistoryGame(url)) throw new Error('Invalid Chess.com game')
  const window = exportWindow()
  const contents = window.webContents
  const key = chesscomGameKey(url)
  const matches = (target: string) =>
    isSiteURL('chesscom', target) && chesscomGameKey(target) === key
  contents.setAudioMuted(true)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event, target) => {
    if (!matches(target)) event.preventDefault()
  })
  contents.on('will-redirect', (event) => {
    if (event.isMainFrame && !matches(event.url)) event.preventDefault()
  })

  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Chess.com export timed out')), IMPORT_TIMEOUT)
  })
  try {
    await Promise.race([window.loadURL(url), timeout])
    if (!matches(contents.getURL())) throw new Error('Chess.com game unavailable')
    const pgn: unknown = await Promise.race([
      contents.executeJavaScriptInIsolatedWorld(1, [
        { code: `(${readCurrentGamePgn.toString()})()` },
      ]),
      timeout,
    ])
    if (!matches(contents.getURL()) || !isReviewPgn(pgn)) throw new Error('Chess.com export failed')
    return pgn
  } finally {
    clearTimeout(timer)
    if (!window.isDestroyed()) window.destroy()
  }
}

export async function importGameOnLichess(pgn: string): Promise<string> {
  const timeout = AbortSignal.timeout(IMPORT_TIMEOUT)

  try {
    const response = await net.fetch(LICHESS_IMPORT_URL, {
      method: 'POST',
      // Lichess publicly names the account that imports a game.
      credentials: 'omit',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({ pgn }),
      signal: AbortSignal.any([requests.signal, timeout]),
    })
    if (response.status === 429) throw new Error('Lichess import limit reached')
    if (!response.ok) throw new Error('Lichess import failed')

    const { url } = (await response.json()) as { url?: unknown }
    const game = typeof url === 'string' ? lichessGameKey(url) : null
    if (!game) throw new Error('Lichess import failed')
    return new URL(game, SITES.lichess.startUrl).toString()
  } catch (error) {
    throw timeout.aborted ? new Error('Lichess import timed out') : error
  }
}

export async function requestLichessAnalysis(gameUrl: string): Promise<void> {
  const partition = activePartition(getSettings().accounts, 'lichess')

  try {
    await session.fromPartition(partition).fetch(`${gameUrl}/request-analysis`, {
      method: 'POST',
      credentials: 'include',
      redirect: 'error',
      // Lichess rejects the request as cross-origin without this header.
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      signal: AbortSignal.any([requests.signal, AbortSignal.timeout(ANALYSIS_TIMEOUT)]),
    })
  } catch {
    // Signed-out players are redirected to the login page, and the game opens without an analysis.
  }
}

import { BrowserWindow } from 'electron'
import { readCurrentGamePgn } from '../shared/chesscom-export'
import {
  chesscomGameKey,
  isHistoryGame,
  isReviewPgn,
  LICHESS_IMPORT_URL,
  lichessGameKey,
} from '../shared/lichess-review'
import { isSiteURL, SITES, type SiteId } from '../shared/sites'

const IMPORT_TIMEOUT = 20_000
const ABORTED_BY_USER = -3
const reviewWindows = new Set<BrowserWindow>()

export function closeReviewWindows(): void {
  for (const window of reviewWindows) window.destroy()
}

export function submitLichessImport(pgn: string): boolean {
  const form = document.querySelector<HTMLFormElement>('form.import[action="/import"]')
  const pgnField = form?.querySelector<HTMLTextAreaElement>('textarea[name="pgn"]')
  const analysisField = form?.querySelector<HTMLInputElement>('input[name="analyse"]')
  if (!form || !pgnField) {
    return false
  }

  pgnField.value = pgn
  pgnField.dispatchEvent(new Event('input', { bubbles: true }))

  if (analysisField && !analysisField.disabled) {
    analysisField.checked = true
    analysisField.dispatchEvent(new Event('change', { bubbles: true }))
  }

  form.requestSubmit()
  return true
}

function reviewWindow(site: SiteId): BrowserWindow {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      partition: SITES[site].partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  reviewWindows.add(window)
  window.on('closed', () => reviewWindows.delete(window))
  return window
}

export async function exportHistoryGame(url: string): Promise<string> {
  if (!isHistoryGame(url)) throw new Error('Invalid Chess.com game')
  const window = reviewWindow('chesscom')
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

export function importGameOnLichess(pgn: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const window = reviewWindow('lichess')
    const contents = window.webContents
    let settled = false
    let submitted = false

    const timeout = setTimeout(() => finish(new Error('Lichess import timed out')), IMPORT_TIMEOUT)

    const finish = (error: Error | null, url?: string): void => {
      if (settled) {
        return
      }

      settled = true
      clearTimeout(timeout)

      if (!window.isDestroyed()) {
        window.destroy()
      }

      if (error || !url) {
        reject(error ?? new Error('Lichess import failed'))
      } else {
        resolve(url)
      }
    }

    const finishIfGame = (url: string): void => {
      const game = submitted ? lichessGameKey(url) : null
      if (game) {
        finish(null, new URL(game, SITES.lichess.startUrl).toString())
      }
    }

    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    const guardNavigation = (event: Electron.Event, url: string): void => {
      if (!isSiteURL('lichess', url)) {
        event.preventDefault()
        finish(new Error('Lichess import left the expected site'))
      }
    }
    contents.on('will-navigate', guardNavigation)
    contents.on('will-redirect', (event) => {
      if (event.isMainFrame) {
        guardNavigation(event, event.url)
      }
    })
    contents.on('did-navigate', (_event, url) => finishIfGame(url))
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) {
        finishIfGame(url)
      }
    })
    contents.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
        if (isMainFrame && errorCode !== ABORTED_BY_USER) {
          finish(new Error(errorDescription))
        }
      },
    )
    contents.on('dom-ready', () => {
      if (submitted || contents.getURL() !== LICHESS_IMPORT_URL) {
        return
      }

      submitted = true
      contents
        .executeJavaScript(`(${submitLichessImport.toString()})(${JSON.stringify(pgn)})`)
        .then((started) => {
          if (!started) {
            finish(new Error('Lichess import form was unavailable'))
          }
        })
        .catch((error: unknown) => {
          finish(error instanceof Error ? error : new Error('Lichess import failed'))
        })
    })
    window.on('closed', () => {
      if (!settled) {
        finish(new Error('Lichess import window closed unexpectedly'))
      }
    })

    window.loadURL(LICHESS_IMPORT_URL).catch((error: unknown) => {
      finish(error instanceof Error ? error : new Error('Lichess import failed'))
    })
  })
}

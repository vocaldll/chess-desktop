import { ipcRenderer } from 'electron'
import { readCurrentGamePgn } from '../shared/chesscom-export'
import {
  chesscomGameKey,
  isHistoryGame,
  isReviewPgn,
  REVIEW_ON_LICHESS_CHANNEL,
  REVIEW_ON_LICHESS_FAILED_CHANNEL,
  REVIEW_ON_LICHESS_FINISHED_CHANNEL,
  REVIEW_ON_LICHESS_MARKER,
} from '../shared/lichess-review'

function restorePendingReviewButton(failed: boolean): void {
  const button = document.querySelector<HTMLButtonElement>(
    `[${REVIEW_ON_LICHESS_MARKER}][aria-busy="true"]`,
  )
  if (!button) {
    return
  }

  button.disabled = false
  button.removeAttribute('aria-busy')
  button.textContent = button.dataset.chessDesktopReviewLabel ?? 'Review on Lichess'
  button.title = failed
    ? 'Lichess could not import this game. Try again.'
    : 'Import this game to Lichess and request a computer analysis'
  delete button.dataset.chessDesktopReviewLabel
}

async function startReview(button: HTMLButtonElement, game: string): Promise<void> {
  if (document.querySelector(`[${REVIEW_ON_LICHESS_MARKER}][aria-busy="true"]`)) return

  button.dataset.chessDesktopReviewLabel = button.textContent ?? ''
  button.disabled = true
  button.setAttribute('aria-busy', 'true')
  button.textContent = 'Opening Lichess…'

  if (chesscomGameKey(location.href) !== chesscomGameKey(game)) {
    ipcRenderer.sendToHost(REVIEW_ON_LICHESS_CHANNEL, game)
    return
  }

  const pgn = await readCurrentGamePgn()
  if (isReviewPgn(pgn)) {
    ipcRenderer.sendToHost(REVIEW_ON_LICHESS_CHANNEL, pgn)
  } else {
    ipcRenderer.sendToHost(REVIEW_ON_LICHESS_FAILED_CHANNEL)
    restorePendingReviewButton(true)
  }
}

function onReviewClick(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null
  const button = target?.closest<HTMLButtonElement>(`[${REVIEW_ON_LICHESS_MARKER}]`)
  if (!button) {
    return
  }

  event.preventDefault()
  event.stopImmediatePropagation()

  const gameUrl = button.getAttribute('data-chess-desktop-game-url')
  if (isHistoryGame(gameUrl)) void startReview(button, gameUrl)
}

export function installLichessReviewBridge(): void {
  document.addEventListener('click', onReviewClick, true)
  ipcRenderer.on(REVIEW_ON_LICHESS_FINISHED_CHANNEL, () => restorePendingReviewButton(false))
  ipcRenderer.on(REVIEW_ON_LICHESS_FAILED_CHANNEL, () => restorePendingReviewButton(true))
}

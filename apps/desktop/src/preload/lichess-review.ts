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
  REVIEW_ON_LICHESS_STARTED_CHANNEL,
} from '../shared/lichess-review'

function restorePendingReviewButton(): void {
  const button = document.querySelector<HTMLButtonElement>(
    `[${REVIEW_ON_LICHESS_MARKER}][aria-busy="true"]`,
  )
  if (!button) {
    return
  }

  button.disabled = false
  button.removeAttribute('aria-busy')
}

async function startReview(button: HTMLButtonElement, game: string): Promise<void> {
  if (document.querySelector(`[${REVIEW_ON_LICHESS_MARKER}][aria-busy="true"]`)) return

  button.disabled = true
  button.setAttribute('aria-busy', 'true')
  ipcRenderer.sendToHost(REVIEW_ON_LICHESS_STARTED_CHANNEL)

  if (chesscomGameKey(location.href) !== chesscomGameKey(game)) {
    ipcRenderer.sendToHost(REVIEW_ON_LICHESS_CHANNEL, game)
    return
  }

  const pgn = await readCurrentGamePgn()
  if (isReviewPgn(pgn)) {
    ipcRenderer.sendToHost(REVIEW_ON_LICHESS_CHANNEL, pgn)
  } else {
    ipcRenderer.sendToHost(REVIEW_ON_LICHESS_FAILED_CHANNEL)
    restorePendingReviewButton()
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
  ipcRenderer.on(REVIEW_ON_LICHESS_FINISHED_CHANNEL, restorePendingReviewButton)
  ipcRenderer.on(REVIEW_ON_LICHESS_FAILED_CHANNEL, restorePendingReviewButton)
}

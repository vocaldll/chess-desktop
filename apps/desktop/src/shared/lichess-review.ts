export const REVIEW_ON_LICHESS_CHANNEL = 'review-on-lichess'
export const REVIEW_ON_LICHESS_STARTED_CHANNEL = 'review-on-lichess-started'
export const REVIEW_ON_LICHESS_FINISHED_CHANNEL = 'review-on-lichess-finished'
export const REVIEW_ON_LICHESS_FAILED_CHANNEL = 'review-on-lichess-failed'
export const REVIEW_ON_LICHESS_MARKER = 'data-review-on-lichess'
export const LICHESS_IMPORT_URL = 'https://lichess.org/api/import'

const MAX_PGN_LENGTH = 1_000_000

export function isReviewPgn(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_PGN_LENGTH &&
    /^\s*\[Event\s+"[^"]*"\]/.test(value) &&
    /\[Result\s+"(?:1-0|0-1|1\/2-1\/2|\*)"\]/.test(value)
  )
}

export function isHistoryGame(value: unknown): value is string {
  return (
    typeof value === 'string' && /^https:\/\/(?:www\.)?chess\.com\/game\/[a-z-]+\/\d+$/.test(value)
  )
}

export function chesscomGameKey(value: string): string | null {
  try {
    const url = new URL(value, 'https://www.chess.com')
    const match = url.pathname.match(
      /^(?:\/(?:[a-z]{2}(?:-[A-Z]{2})?|fil))?\/(?:analysis\/game\/(?:[a-z-]+\/)?|game\/(?:[a-z-]+\/)?|[a-z-]+\/game\/)(\d+)(?:\/|$)/,
    )
    return match?.[1] ?? null
  } catch {
    return null
  }
}

export function lichessGameKey(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.hostname !== 'lichess.org') {
      return null
    }

    const [, first = '', second = ''] = url.pathname.split('/')
    const segment = first === 'game' ? second : first
    return /^[A-Za-z0-9]{8}(?:[A-Za-z0-9]{4})?$/.test(segment) ? segment.slice(0, 8) : null
  } catch {
    return null
  }
}

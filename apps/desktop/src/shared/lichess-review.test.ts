import { describe, expect, it } from 'vitest'
import { chesscomGameKey, isReviewPgn, lichessGameKey } from './lichess-review'

const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Result "1-0"]

1. e4 e5 2. Nf3 1-0`

describe('Lichess review handoff', () => {
  it('accepts bounded PGNs with an event and result', () => {
    expect(isReviewPgn(pgn)).toBe(true)
    expect(isReviewPgn('[Event "Live Chess"]\n\n1. e4')).toBe(false)
    expect(isReviewPgn('not a PGN')).toBe(false)
    expect(isReviewPgn(null)).toBe(false)
  })

  it('extracts the stable game key from Lichess board URLs', () => {
    expect(lichessGameKey('https://lichess.org/Ab12Cd34')).toBe('Ab12Cd34')
    expect(lichessGameKey('https://lichess.org/Ab12Cd34Ef56/black')).toBe('Ab12Cd34')
    expect(lichessGameKey('https://lichess.org/game/Ab12Cd34')).toBe('Ab12Cd34')
    expect(lichessGameKey('https://lichess.org/paste')).toBeNull()
    expect(lichessGameKey('https://lichess.org/game/export')).toBeNull()
  })

  it('matches a Chess.com game across its analysis and game URL forms', () => {
    for (const url of [
      'https://www.chess.com/analysis/game/live/123/review?tab=review',
      'https://www.chess.com/game/live/123',
      'https://www.chess.com/game/123',
      'https://www.chess.com/live/game/123',
      'https://www.chess.com/game/daily/123',
      'https://www.chess.com/de/game/live/123',
      'https://www.chess.com/pt-BR/analysis/game/live/123/review',
      'https://www.chess.com/fil/game/123',
    ]) {
      expect(chesscomGameKey(url)).toBe('123')
    }
    expect(chesscomGameKey('https://www.chess.com/game/live/1234')).toBe('1234')
    expect(chesscomGameKey('https://www.chess.com/home')).toBeNull()
    expect(chesscomGameKey('https://www.chess.com/variants/atomic/game/123')).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import {
  isOpenableExternally,
  isSiteId,
  isSiteURL,
  normalizeSiteInput,
  siteIdFromURL,
} from './sites'

describe('site identifiers', () => {
  it.each(['chesscom', 'lichess'])('accepts %s', (value) => {
    expect(isSiteId(value)).toBe(true)
  })

  it.each(['chess.com', 'Lichess', '', null, 1, {}])('rejects %j', (value) => {
    expect(isSiteId(value)).toBe(false)
  })
})

describe('site URL validation', () => {
  it.each([
    ['chesscom', 'https://chess.com/'],
    ['chesscom', 'https://www.chess.com/play/online'],
    ['lichess', 'https://lichess.org/'],
    ['lichess', 'https://api.lichess.org/api'],
  ] as const)('accepts %s URL %s', (siteId, url) => {
    expect(isSiteURL(siteId, url)).toBe(true)
  })

  it.each([
    ['chesscom', 'https://chess.com.example.org/'],
    ['chesscom', 'https://evilchess.com/'],
    ['chesscom', 'https://chess.com@evil.example/'],
    ['chesscom', 'http://support.chess.com/article'],
    ['chesscom', 'ftp://chess.com/game'],
    ['chesscom', 'javascript:alert(1)'],
    ['lichess', 'https://notlichess.org/'],
    ['lichess', 'not a URL'],
  ] as const)('rejects %s URL %s', (siteId, url) => {
    expect(isSiteURL(siteId, url)).toBe(false)
  })
})

describe('finding the site a URL belongs to', () => {
  it.each([
    ['https://www.chess.com/puzzles', 'chesscom'],
    ['https://lichess.org/training', 'lichess'],
    ['https://example.com/?next=https://lichess.org/', null],
    ['https://lichess.org.example.com/', null],
    ['lichess.org', null],
  ])('maps %s to %s', (url, siteId) => {
    expect(siteIdFromURL(url)).toBe(siteId)
  })
})

describe('site input normalization', () => {
  it.each([
    ['/play/online', 'https://www.chess.com/play/online'],
    ['puzzles', 'https://www.chess.com/puzzles'],
    ['play/online?x=1.5', 'https://www.chess.com/play/online?x=1.5'],
    [' chess.com/puzzles ', 'https://chess.com/puzzles'],
    ['https://support.chess.com/article', 'https://support.chess.com/article'],
    ['HTTP://CHESS.COM/game', 'https://CHESS.COM/game'],
  ])('normalizes %j', (input, expected) => {
    expect(normalizeSiteInput('chesscom', input)).toBe(expected)
  })

  it.each([
    '',
    '   ',
    '//',
    '///',
    'two words',
    'lichess.org',
    'lichess.org/training',
    'https://example.com',
    '//example.com',
    'javascript:1',
  ])('rejects %j for Chess.com', (input) => {
    expect(normalizeSiteInput('chesscom', input)).toBeNull()
  })
})

describe('external URL validation', () => {
  it.each(['https://example.com', 'http://example.com', 'mailto:test@example.com'])(
    'allows %s',
    (url) => {
      expect(isOpenableExternally(url)).toBe(true)
    },
  )

  it.each(['file:///tmp/test', 'javascript:alert(1)', 'data:text/plain,test', 'invalid'])(
    'rejects %s',
    (url) => {
      expect(isOpenableExternally(url)).toBe(false)
    },
  )
})

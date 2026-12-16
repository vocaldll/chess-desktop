import { describe, expect, it } from 'vitest'
import {
  type CurrentGame,
  describePresence,
  type GameRole,
  isPlayingGame,
  needsGameRole,
  type PresenceSettings,
} from './presence'
import { defaultSettings } from './settings'
import type { SiteId } from './sites'

const APP_STARTED_AT = 1_000

describe('game-role requirements', () => {
  it.each([
    ['chesscom', 'https://www.chess.com/game/live/123'],
    ['chesscom', 'https://www.chess.com/game/daily/456'],
    ['chesscom', 'https://www.chess.com/play/computer'],
    ['lichess', 'https://lichess.org/Ab12Cd34'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56'],
    ['lichess', 'https://lichess.org/game/Ab12Cd34'],
    ['lichess', 'https://lichess.org/game/Ab12Cd34/black'],
    ['lichess', 'https://lichess.org/game/Ab12Cd34Ef56'],
  ] as const)('requires a role probe for %s URL %s', (siteId, url) => {
    expect(needsGameRole(siteId, url)).toBe(true)
  })

  it.each([
    ['chesscom', 'https://www.chess.com/play/online'],
    ['chesscom', 'https://www.chess.com/puzzles'],
    ['lichess', 'https://lichess.org/training'],
  ] as const)('does not require a role probe for %s URL %s', (siteId, url) => {
    expect(needsGameRole(siteId, url)).toBe(false)
  })
})

describe('playing state', () => {
  it('assumes a Lichess player URL is playing until the probe resolves', () => {
    expect(isPlayingGame('lichess', 'https://lichess.org/Ab12Cd34Ef56')).toBe(true)
    expect(isPlayingGame('lichess', 'https://lichess.org/Ab12Cd34Ef56', 'playing')).toBe(true)
  })

  it('stops treating a Lichess player URL as playing once the game ends', () => {
    const url = 'https://lichess.org/Ab12Cd34Ef56'
    expect(isPlayingGame('lichess', url, 'finished')).toBe(false)
    expect(isPlayingGame('lichess', url, 'spectating')).toBe(false)
    expect(isPlayingGame('lichess', url, 'aborted')).toBe(false)
  })

  it('requires a playing role for spectator-shaped URLs', () => {
    const url = 'https://lichess.org/Ab12Cd34'
    expect(isPlayingGame('lichess', url, 'playing')).toBe(true)
    expect(isPlayingGame('lichess', 'https://lichess.org/game/Ab12Cd34', 'playing')).toBe(true)
    expect(isPlayingGame('lichess', url, 'spectating')).toBe(false)
  })

  it('requires a playing role for Chess.com games', () => {
    const url = 'https://www.chess.com/game/live/123'
    expect(isPlayingGame('chesscom', url, 'playing')).toBe(true)
    expect(isPlayingGame('chesscom', url, 'unknown')).toBe(false)
  })

  it('does not treat non-game pages as playing', () => {
    expect(isPlayingGame('lichess', 'https://lichess.org/training', 'playing')).toBe(false)
    expect(isPlayingGame('chesscom', 'https://www.chess.com/home', 'playing')).toBe(false)
  })
})

describe('presence descriptions', () => {
  it.each([
    ['chesscom', 'https://www.chess.com/', 'unknown', 'Browsing'],
    ['chesscom', 'https://www.chess.com/puzzles', 'unknown', 'Solving puzzles'],
    [
      'chesscom',
      'https://www.chess.com/lessons/learn-the-openings',
      'unknown',
      'Studying openings',
    ],
    ['chesscom', 'https://www.chess.com/analysis', 'unknown', 'Analyzing a position'],
    ['chesscom', 'https://www.chess.com/game/live/123', 'playing', 'Playing a game'],
    ['chesscom', 'https://www.chess.com/game/live/123', 'spectating', 'Reviewing a game'],
    ['chesscom', 'https://www.chess.com/game/live/123', 'finished', 'Reviewing a game'],
    ['lichess', 'https://lichess.org/training', 'unknown', 'Solving puzzles'],
    ['lichess', 'https://lichess.org/study/example', 'unknown', 'Analyzing a position'],
    ['lichess', 'https://lichess.org/broadcast/event', 'unknown', 'Watching a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'unknown', 'Playing a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'playing', 'Playing a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'finished', 'Reviewing a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'spectating', 'Reviewing a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'aborted', 'Browsing'],
    ['lichess', 'https://lichess.org/Ab12Cd34', 'aborted', 'Browsing'],
    ['lichess', 'https://lichess.org/game/Ab12Cd34', 'playing', 'Playing a game'],
    ['lichess', 'https://lichess.org/game/Ab12Cd34', 'spectating', 'Watching a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34', 'spectating', 'Watching a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34', 'finished', 'Reviewing a game'],
    ['lichess', 'https://lichess.org/paste', 'reviewing', 'Reviewing a game'],
  ] as const)(
    'describes %s URL %s as %s',
    (siteId: SiteId, url: string, role: GameRole, expected: string) => {
      const presence = describePresence(
        { siteId, url, role, game: null },
        defaultSettings,
        APP_STARTED_AT,
      )
      expect(presence.details).toBe(expected)
      expect(presence.state).toBe(siteId === 'chesscom' ? 'Chess.com' : 'Lichess')
      expect(presence.assetKey).toBe(siteId)
    },
  )

  it('falls back to browsing for malformed and unknown routes', () => {
    const activity = (siteId: SiteId, url: string) =>
      describePresence(
        { siteId, url, role: 'unknown', game: null },
        defaultSettings,
        APP_STARTED_AT,
      ).details

    expect(activity('chesscom', 'invalid')).toBe('Browsing')
    expect(activity('lichess', 'https://lichess.org/forum')).toBe('Browsing')
    expect(activity('lichess', 'https://lichess.org/abcdefgh')).toBe('Browsing')
  })
})

describe('game details', () => {
  const GAME: CurrentGame = {
    mode: 'Rapid 10+5',
    correspondence: false,
    ownRating: '1520',
    opponent: 'SomePlayer',
    opponentRating: '1480',
    startedAt: 2_000,
  }
  const everything: Partial<PresenceSettings> = {
    discordOwnRating: true,
    discordOpponentName: true,
    discordOpponentRating: true,
  }

  function describeGame(settings: Partial<PresenceSettings>, game: Partial<CurrentGame> = {}) {
    return describePresence(
      {
        siteId: 'chesscom',
        url: 'https://www.chess.com/game/123',
        role: 'playing',
        game: { ...GAME, ...game },
      },
      { ...defaultSettings, ...settings },
      APP_STARTED_AT,
    )
  }

  it.each([
    [{}, 'Playing Rapid 10+5', 'Chess.com'],
    [{ discordGameMode: false }, 'Playing a game', 'Chess.com'],
    [everything, 'Playing Rapid 10+5 · 1520 Elo', 'vs SomePlayer (1480)'],
    [
      { ...everything, discordGameMode: false },
      'Playing a game · 1520 Elo',
      'vs SomePlayer (1480)',
    ],
    [{ discordOpponentName: true }, 'Playing Rapid 10+5', 'vs SomePlayer'],
    [{ discordOpponentRating: true }, 'Playing Rapid 10+5', 'vs 1480 Elo'],
    [{ ...everything, hideRatings: true }, 'Playing Rapid 10+5', 'vs SomePlayer'],
    [{ ...everything, hideOpponent: true }, 'Playing Rapid 10+5 · 1520 Elo', 'Chess.com'],
  ])('with %j shows %j and %j', (settings, details, state) => {
    expect(describeGame(settings)).toMatchObject({ details, state })
  })

  it('leaves out details that could not be read', () => {
    const unread = { mode: null, ownRating: null, opponent: null, opponentRating: null }
    expect(describeGame(everything, unread)).toMatchObject({
      details: 'Playing a game',
      state: 'Chess.com',
    })
    expect(describeGame(everything, { opponentRating: null }).state).toBe('vs SomePlayer')
  })

  it('counts from the game only while a live game is played', () => {
    const start = (discordTimer: PresenceSettings['discordTimer'], correspondence = false) =>
      describeGame({ discordTimer }, { correspondence }).startedAt

    expect(start('app')).toBe(APP_STARTED_AT)
    expect(start('game')).toBe(GAME.startedAt)
    expect(start('game', true)).toBe(APP_STARTED_AT)
    expect(start('off')).toBeNull()
  })
})

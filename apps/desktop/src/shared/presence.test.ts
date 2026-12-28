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
    ['chesscom', 'https://www.chess.com/variants/atomic/game/123'],
    ['chesscom', 'https://www.chess.com/de/play/computer'],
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
    ['chesscom', 'https://www.chess.com/variants/atomic'],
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

  it.each([
    'https://www.chess.com/game/live/123',
    'https://www.chess.com/variants/atomic/game/123',
  ])('requires a playing role for the Chess.com game %s', (url) => {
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
    ['chesscom', 'https://www.chess.com/puzzles', 'unknown', 'Puzzles'],
    ['chesscom', 'https://www.chess.com/puzzles/rated', 'unknown', 'Puzzles'],
    ['chesscom', 'https://www.chess.com/puzzles/rush', 'unknown', 'Puzzle Rush'],
    ['chesscom', 'https://www.chess.com/puzzles/battle/Ab12', 'unknown', 'Puzzle Battle'],
    ['chesscom', 'https://www.chess.com/daily', 'unknown', 'Daily Puzzle'],
    ['chesscom', 'https://www.chess.com/solo-chess', 'unknown', 'Solo Chess'],
    ['chesscom', 'https://www.chess.com/lessons/learn-the-openings', 'unknown', 'Openings'],
    ['chesscom', 'https://www.chess.com/analysis', 'unknown', 'Analysis'],
    ['chesscom', 'https://www.chess.com/game/live/123', 'playing', 'In a game'],
    ['chesscom', 'https://www.chess.com/game/live/123', 'spectating', 'Game review'],
    ['chesscom', 'https://www.chess.com/game/live/123', 'finished', 'Game review'],
    ['chesscom', 'https://www.chess.com/openings/Sicilian-Defense', 'unknown', 'Openings'],
    ['chesscom', 'https://www.chess.com/tournaments', 'unknown', 'Tournament'],
    ['chesscom', 'https://www.chess.com/tournament/live/arena/123', 'unknown', 'Tournament'],
    ['chesscom', 'https://www.chess.com/play/arena/123', 'unknown', 'Tournament'],
    ['chesscom', 'https://www.chess.com/play/tournament/123', 'unknown', 'Tournament'],
    ['chesscom', 'https://www.chess.com/play/online/tournaments', 'unknown', 'Tournament'],
    ['chesscom', 'https://www.chess.com/play/simul/123', 'unknown', 'Simul'],
    ['chesscom', 'https://www.chess.com/play/online/watch', 'unknown', 'Spectating'],
    ['chesscom', 'https://www.chess.com/play/online', 'unknown', 'Looking for a game'],
    ['chesscom', 'https://www.chess.com/variants', 'unknown', 'Looking for a game'],
    ['chesscom', 'https://www.chess.com/variants/atomic/game/123', 'playing', 'In a game'],
    ['chesscom', 'https://www.chess.com/variants/atomic/game/123', 'spectating', 'Spectating'],
    [
      'chesscom',
      'https://www.chess.com/variants/atomic/game/123/45/1',
      'spectating',
      'Game review',
    ],
    ['chesscom', 'https://www.chess.com/play/computer', 'unknown', 'Looking for a game'],
    ['chesscom', 'https://www.chess.com/play/computer', 'playing', 'Bot Game'],
    ['chesscom', 'https://www.chess.com/play/coach', 'playing', 'Coach Game'],
    ['chesscom', 'https://www.chess.com/play/computer', 'finished', 'Looking for a game'],
    ['chesscom', 'https://www.chess.com/practice', 'unknown', 'Practice'],
    ['chesscom', 'https://www.chess.com/endgames/rook', 'unknown', 'Endgames'],
    ['chesscom', 'https://www.chess.com/vision', 'unknown', 'Vision'],
    ['chesscom', 'https://www.chess.com/classroom', 'unknown', 'Classroom'],
    ['chesscom', 'https://www.chess.com/lessons', 'unknown', 'Lessons'],
    ['chesscom', 'https://www.chess.com/games', 'unknown', 'Browsing'],
    ['chesscom', 'https://www.chess.com/games/view/123', 'unknown', 'Analysis'],
    ['lichess', 'https://lichess.org/training', 'unknown', 'Puzzles'],
    ['lichess', 'https://lichess.org/training/daily', 'unknown', 'Daily Puzzle'],
    ['lichess', 'https://lichess.org/storm', 'unknown', 'Puzzle Storm'],
    ['lichess', 'https://lichess.org/racer/Ab12C', 'unknown', 'Puzzle Racer'],
    ['lichess', 'https://lichess.org/streak', 'unknown', 'Puzzle Streak'],
    ['lichess', 'https://lichess.org/study/example', 'unknown', 'Study'],
    ['lichess', 'https://lichess.org/practice', 'unknown', 'Practice'],
    ['lichess', 'https://lichess.org/training/coordinate', 'unknown', 'Coordinates'],
    ['lichess', 'https://lichess.org/tournament/Ab12Cd34', 'unknown', 'Tournament'],
    ['lichess', 'https://lichess.org/swiss/Ab12Cd34', 'unknown', 'Tournament'],
    ['lichess', 'https://lichess.org/simul/Ab12Cd34', 'unknown', 'Simul'],
    ['lichess', 'https://lichess.org/games/rapid', 'unknown', 'Spectating'],
    ['lichess', 'https://lichess.org/games/search', 'unknown', 'Browsing'],
    ['lichess', 'https://lichess.org/@/someuser/tv', 'unknown', 'Spectating'],
    ['lichess', 'https://lichess.org/@/someuser', 'unknown', 'Browsing'],
    ['lichess', 'https://lichess.org/broadcast/event/Ab12Cd34', 'unknown', 'Spectating'],
    ['lichess', 'https://lichess.org/broadcast/event/round-1/Ab12Cd34', 'unknown', 'Spectating'],
    ['lichess', 'https://lichess.org/broadcast/calendar/2026/12', 'unknown', 'Browsing'],
    ['lichess', 'https://lichess.org/broadcast/by/someuser', 'unknown', 'Browsing'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'unknown', 'In a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'playing', 'In a game'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'finished', 'Game review'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'spectating', 'Game review'],
    ['lichess', 'https://lichess.org/Ab12Cd34Ef56', 'aborted', 'Browsing'],
    ['lichess', 'https://lichess.org/Ab12Cd34', 'aborted', 'Browsing'],
    ['lichess', 'https://lichess.org/Ab12Cd34', 'unknown', 'Looking for a game'],
    ['lichess', 'https://lichess.org/game/Ab12Cd34', 'playing', 'In a game'],
    ['lichess', 'https://lichess.org/game/Ab12Cd34', 'spectating', 'Spectating'],
    ['lichess', 'https://lichess.org/Ab12Cd34', 'spectating', 'Spectating'],
    ['lichess', 'https://lichess.org/Ab12Cd34', 'finished', 'Game review'],
    ['lichess', 'https://lichess.org/paste', 'reviewing', 'Game review'],
  ] as const)(
    'describes %s URL %s as %s',
    (siteId: SiteId, url: string, role: GameRole, expected: string) => {
      const presence = describePresence(
        { siteId, url, role, game: null },
        defaultSettings,
        APP_STARTED_AT,
      )
      expect(presence.details).toBe(expected)
      expect(presence.state).toBeNull()
      expect(presence.assetText).toBe(siteId === 'chesscom' ? 'Chess.com' : 'Lichess')
      expect(presence.assetKey).toBe(siteId)
    },
  )

  it.each([
    ['chesscom', 'https://www.chess.com/de/puzzles/rush', 'unknown', 'Puzzle Rush'],
    ['chesscom', 'https://www.chess.com/pt-BR/play/computer', 'playing', 'Bot Game'],
    ['chesscom', 'https://www.chess.com/fil/game/live/123', 'playing', 'In a game'],
    ['chesscom', 'https://www.chess.com/de', 'unknown', 'Browsing'],
    ['chesscom', 'https://www.chess.com/tv', 'unknown', 'Spectating'],
    ['lichess', 'https://lichess.org/fr/training', 'unknown', 'Puzzles'],
    ['lichess', 'https://lichess.org/fr/tv', 'unknown', 'Spectating'],
    ['lichess', 'https://lichess.org/tv', 'unknown', 'Spectating'],
  ] as const)('ignores the language in %s URL %s', (siteId, url, role, expected) => {
    const location = { siteId, url, role, game: null }
    expect(describePresence(location, defaultSettings, APP_STARTED_AT).details).toBe(expected)
  })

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
    untimed: false,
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
    [{}, 'Rapid 10+5', null],
    [{ discordGameMode: false }, 'In a game', null],
    [everything, 'Rapid 10+5 · 1520 Elo', 'vs SomePlayer (1480)'],
    [{ ...everything, discordGameMode: false }, 'In a game · 1520 Elo', 'vs SomePlayer (1480)'],
    [{ discordOpponentName: true }, 'Rapid 10+5', 'vs SomePlayer'],
    [{ discordOpponentRating: true }, 'Rapid 10+5', 'vs 1480 Elo'],
    [{ ...everything, hideRatings: true }, 'Rapid 10+5', 'vs SomePlayer'],
    [{ ...everything, hideOpponent: true }, 'Rapid 10+5 · 1520 Elo', null],
  ])('with %j shows %j and %j', (settings, details, state) => {
    expect(describeGame(settings)).toMatchObject({ details, state })
  })

  it.each([
    ['Blitz 5+5', {}, 'Bot Blitz 5+5'],
    ['Blitz 5+5', { discordGameMode: false }, 'Bot Game'],
    [null, {}, 'Bot Game'],
  ])('describes a bot game with mode %j and %j as %j', (mode, settings, details) => {
    const presence = describePresence(
      {
        siteId: 'chesscom',
        url: 'https://www.chess.com/play/computer',
        role: 'playing',
        game: { ...GAME, mode, ownRating: null, opponent: 'Grook', opponentRating: '300' },
      },
      { ...defaultSettings, ...everything, ...settings },
      APP_STARTED_AT,
    )
    expect(presence).toMatchObject({ details, state: 'vs Grook (300)' })
  })

  it('keeps only the site and the timer when the activity is hidden', () => {
    const hidden = { ...everything, discordActivity: false, discordTimer: 'game' } as const
    expect(describeGame(hidden)).toEqual({
      details: null,
      state: null,
      assetKey: 'chesscom',
      assetText: 'Chess.com',
      startedAt: GAME.startedAt,
    })
  })

  it('leaves out details that could not be read', () => {
    const unread = { mode: null, ownRating: null, opponent: null, opponentRating: null }
    expect(describeGame(everything, unread)).toMatchObject({
      details: 'In a game',
      state: null,
    })
    expect(describeGame(everything, { opponentRating: null }).state).toBe('vs SomePlayer')
  })

  it('adds the puzzle rating only while ratings are shared', () => {
    const puzzles = (settings: Partial<PresenceSettings>, puzzleRating: string | null = '2100') =>
      describePresence(
        {
          siteId: 'lichess',
          url: 'https://lichess.org/training',
          role: 'unknown',
          game: null,
          puzzleRating,
        },
        { ...defaultSettings, ...settings },
        APP_STARTED_AT,
      ).details

    expect(puzzles({})).toBe('Puzzles')
    expect(puzzles({ discordOwnRating: true })).toBe('Puzzles · 2100 Elo')
    expect(puzzles({ discordOwnRating: true }, null)).toBe('Puzzles')
    expect(puzzles({ discordOwnRating: true, hideRatings: true })).toBe('Puzzles')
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

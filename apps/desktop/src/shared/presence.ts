import type { Settings } from './settings'
import { SITES, type SiteId } from './sites'

export type GameRole = 'unknown' | 'playing' | 'spectating' | 'finished' | 'aborted' | 'reviewing'

export interface GameInfo {
  mode: string | null
  correspondence: boolean
  untimed: boolean
  ownRating: string | null
  opponent: string | null
  opponentRating: string | null
}

export interface CurrentGame extends GameInfo {
  startedAt: number
}

export interface PresenceLocation {
  siteId: SiteId
  url: string
  role: GameRole
  game: CurrentGame | null
  puzzleRating?: string | null
}

export type PresenceSettings = Pick<
  Settings,
  | 'discordActivity'
  | 'discordGameMode'
  | 'discordOwnRating'
  | 'discordOpponentName'
  | 'discordOpponentRating'
  | 'discordTimer'
  | 'hideOpponent'
  | 'hideRatings'
>

export interface Presence {
  details: string | null
  state: string | null
  assetKey: string
  assetText: string
  startedAt: number | null
}

export const PRESENCE_BUTTON = { label: 'Chess Desktop', url: 'https://chessdesktop.app' }

const BROWSING = 'Browsing'
const PLAYING = 'In a game'
const WATCHING_GAME = 'Spectating'
const LOOKING = 'Looking for a game'
const REVIEWING = 'Game review'
const PUZZLES = 'Puzzles'
const DAILY_PUZZLE = 'Daily Puzzle'
const LESSON = 'Lessons'
const PRACTICE = 'Practice'
const COORDINATES = 'Coordinates'
const ANALYSIS = 'Analysis'
const OPENINGS = 'Openings'
const TOURNAMENT = 'Tournament'
const SIMUL = 'Simul'

const CHESSCOM_PUZZLE_MODES: Record<string, string> = {
  rush: 'Puzzle Rush',
  battle: 'Puzzle Battle',
}

const CHESSCOM_PLAY_PAGES: Record<string, string> = {
  arena: TOURNAMENT,
  tournament: TOURNAMENT,
  tournaments: TOURNAMENT,
  simul: SIMUL,
  watch: WATCHING_GAME,
}

const CHESSCOM_ACTIVITIES: Record<string, string> = {
  'solo-chess': 'Solo Chess',
  daily: DAILY_PUZZLE,
  learn: LESSON,
  courses: LESSON,
  classroom: 'Classroom',
  train: LESSON,
  practice: PRACTICE,
  vision: 'Vision',
  endgames: 'Endgames',
  'learn-how-to-play-chess': LESSON,
  tv: WATCHING_GAME,
  'computer-chess-championship': WATCHING_GAME,
  variants: LOOKING,
  votechess: PLAYING,
  openings: OPENINGS,
  tournament: TOURNAMENT,
  tournaments: TOURNAMENT,
}

const LICHESS_ACTIVITIES: Record<string, string> = {
  training: PUZZLES,
  puzzle: PUZZLES,
  storm: 'Puzzle Storm',
  racer: 'Puzzle Racer',
  streak: 'Puzzle Streak',
  analysis: ANALYSIS,
  study: 'Study',
  editor: ANALYSIS,
  opening: OPENINGS,
  paste: ANALYSIS,
  importer: ANALYSIS,
  tv: WATCHING_GAME,
  learn: LESSON,
  practice: PRACTICE,
  coordinate: COORDINATES,
  tournament: TOURNAMENT,
  swiss: TOURNAMENT,
  simul: SIMUL,
}

const CHESSCOM_GAME_ID = /^\d+$/
const LICHESS_SPECTATOR_ID = /^[A-Za-z0-9]{8}$/
const LICHESS_PLAYER_ID = /^[A-Za-z0-9]{12}$/
const LICHESS_ID_ENTROPY = /[A-Z0-9]/

// Translated pages start with a language, as in /de/puzzles or /pt-BR/puzzles. /tv is a page on both sites.
const LANGUAGE_SEGMENT = /^(?!tv$)(?:[a-z]{2}(?:-[A-Z]{2})?|fil)$/

function pathSegments(siteId: SiteId, url: string): string[] {
  try {
    const path = new URL(url).pathname.split('/').slice(1)
    const segments = LANGUAGE_SEGMENT.test(path[0] ?? '') ? path.slice(1) : path
    return siteId === 'lichess' && segments[0] === 'game' ? segments.slice(1) : segments
  } catch {
    return []
  }
}

function isChesscomGameURL(segments: string[]): boolean {
  const [first, second, third] = segments

  if (first !== 'game') {
    return false
  }

  return CHESSCOM_GAME_ID.test(second ?? '') || CHESSCOM_GAME_ID.test(third ?? '')
}

function isChesscomVariantGameURL(segments: string[]): boolean {
  return segments[0] === 'variants' && CHESSCOM_GAME_ID.test(segments[segments.indexOf('game') + 1])
}

// A finished variant game adds the viewed move and side to its address.
function isArchivedVariantGame(segments: string[]): boolean {
  return segments.length > segments.indexOf('game') + 2
}

const LIVE_GAME_LABELS: Record<GameRole, string> = {
  playing: PLAYING,
  spectating: WATCHING_GAME,
  finished: REVIEWING,
  aborted: BROWSING,
  reviewing: REVIEWING,
  unknown: PLAYING,
}

const ARCHIVED_GAME_LABELS: Record<GameRole, string> = {
  playing: PLAYING,
  spectating: REVIEWING,
  finished: REVIEWING,
  aborted: REVIEWING,
  reviewing: REVIEWING,
  unknown: REVIEWING,
}

// A challenge has the address of the game it will become, but no board until it is accepted.
const LICHESS_GAME_LABELS: Record<GameRole, string> = {
  playing: PLAYING,
  spectating: WATCHING_GAME,
  finished: REVIEWING,
  aborted: BROWSING,
  reviewing: REVIEWING,
  unknown: LOOKING,
}

const LICHESS_PLAYER_LABELS: Record<GameRole, string> = {
  playing: PLAYING,
  spectating: REVIEWING,
  finished: REVIEWING,
  aborted: BROWSING,
  reviewing: REVIEWING,
  unknown: PLAYING,
}

const CHESSCOM_SOLO_OPPONENTS = new Map([
  ['computer', 'Bot'],
  ['coach', 'Coach'],
])

function chesscomGameLabels(second: string | undefined): Record<GameRole, string> {
  const ongoing = CHESSCOM_GAME_ID.test(second ?? '') || second === 'daily'
  return ongoing ? LIVE_GAME_LABELS : ARCHIVED_GAME_LABELS
}

function chesscomSoloOpponent([first, second]: string[]): string | undefined {
  return first === 'play' ? CHESSCOM_SOLO_OPPONENTS.get(second ?? '') : undefined
}

function isChesscomSoloPlayURL(segments: string[]): boolean {
  return chesscomSoloOpponent(segments) !== undefined
}

function chesscomPlayActivity(segments: string[], role: GameRole): string {
  const [, second, third] = segments
  const opponent = chesscomSoloOpponent(segments)

  if (opponent) {
    return role === 'playing' ? `${opponent} Game` : LOOKING
  }

  return CHESSCOM_PLAY_PAGES[(second === 'online' ? third : second) ?? ''] ?? LOOKING
}

function chesscomActivity(segments: string[], role: GameRole): string {
  const [first, second] = segments

  if (first === 'play') {
    return chesscomPlayActivity(segments, role)
  }

  if (isChesscomVariantGameURL(segments)) {
    return (isArchivedVariantGame(segments) ? ARCHIVED_GAME_LABELS : LIVE_GAME_LABELS)[role]
  }

  if (first === 'puzzles') {
    return CHESSCOM_PUZZLE_MODES[second ?? ''] ?? PUZZLES
  }

  if (first === 'analysis') {
    return second === 'game' ? REVIEWING : ANALYSIS
  }

  if (first === 'lessons') {
    return second === 'learn-the-openings' ? OPENINGS : LESSON
  }

  if (first === 'games') {
    return second === 'view' ? ANALYSIS : BROWSING
  }

  if (first === 'events') {
    return second ? WATCHING_GAME : BROWSING
  }

  if (first === 'game') {
    if (!isChesscomGameURL(segments)) {
      return BROWSING
    }

    return chesscomGameLabels(second)[role]
  }

  return CHESSCOM_ACTIVITIES[first ?? ''] ?? BROWSING
}

function isLichessGameId(segment: string, pattern: RegExp): boolean {
  return pattern.test(segment) && LICHESS_ID_ENTROPY.test(segment)
}

function isLichessSpectatorURL([first = '']: string[]): boolean {
  return isLichessGameId(first, LICHESS_SPECTATOR_ID)
}

function isLichessPlayerURL([first = '']: string[]): boolean {
  return isLichessGameId(first, LICHESS_PLAYER_ID)
}

function isLichessBroadcastURL([, slug, ...ids]: string[]): boolean {
  return slug !== 'by' && ids.slice(0, 2).some((id) => LICHESS_SPECTATOR_ID.test(id))
}

function lichessActivity(segments: string[], role: GameRole): string {
  const [first, second, third] = segments

  if (role === 'reviewing') {
    return REVIEWING
  }

  if (first === undefined) {
    return BROWSING
  }

  if (first === 'training' && second === 'coordinate') {
    return COORDINATES
  }

  if (first === 'training' && second === 'daily') {
    return DAILY_PUZZLE
  }

  if (first === 'games') {
    return second === 'search' ? BROWSING : WATCHING_GAME
  }

  if (first === '@') {
    return third === 'tv' ? WATCHING_GAME : BROWSING
  }

  if (first === 'broadcast' || first === 'relay') {
    return isLichessBroadcastURL(segments) ? WATCHING_GAME : BROWSING
  }

  if (Object.hasOwn(LICHESS_ACTIVITIES, first)) {
    return LICHESS_ACTIVITIES[first]
  }

  if (isLichessPlayerURL(segments)) {
    return LICHESS_PLAYER_LABELS[role]
  }

  return isLichessSpectatorURL(segments) ? LICHESS_GAME_LABELS[role] : BROWSING
}

function isChesscomPlayableURL(segments: string[]): boolean {
  return (
    isChesscomGameURL(segments) ||
    isChesscomSoloPlayURL(segments) ||
    isChesscomVariantGameURL(segments)
  )
}

export function needsGameRole(siteId: SiteId, url: string): boolean {
  const segments = pathSegments(siteId, url)

  if (siteId === 'lichess') {
    return isLichessSpectatorURL(segments) || isLichessPlayerURL(segments)
  }

  return isChesscomPlayableURL(segments)
}

export function isPlayingGame(siteId: SiteId, url: string, role: GameRole = 'unknown'): boolean {
  const segments = pathSegments(siteId, url)

  if (siteId === 'lichess') {
    if (isLichessPlayerURL(segments)) {
      return role === 'playing' || role === 'unknown'
    }

    return isLichessSpectatorURL(segments) && role === 'playing'
  }

  return isChesscomPlayableURL(segments) && role === 'playing'
}

function describeActivity(siteId: SiteId, url: string, role: GameRole): string {
  const segments = pathSegments(siteId, url)
  return siteId === 'lichess' ? lichessActivity(segments, role) : chesscomActivity(segments, role)
}

export function isPuzzlePage(siteId: SiteId, url: string): boolean {
  return describeActivity(siteId, url, 'unknown') === PUZZLES
}

export function sharesOwnRating({
  discordActivity,
  discordOwnRating,
  hideRatings,
}: PresenceSettings): boolean {
  return discordActivity && discordOwnRating && !hideRatings
}

function describeMode(siteId: SiteId, url: string, mode: string): string {
  const opponent =
    siteId === 'chesscom' ? chesscomSoloOpponent(pathSegments(siteId, url)) : undefined
  return opponent ? `${opponent} ${mode}` : mode
}

function describeOpponent(game: CurrentGame, settings: PresenceSettings): string | null {
  if (settings.hideOpponent) {
    return null
  }

  const name = settings.discordOpponentName ? game.opponent : null
  const rating =
    settings.discordOpponentRating && !settings.hideRatings ? game.opponentRating : null

  if (name) {
    return rating ? `vs ${name} (${rating})` : `vs ${name}`
  }

  return rating && `vs ${rating} Elo`
}

function presenceStart(
  game: CurrentGame | null,
  timer: PresenceSettings['discordTimer'],
  appStartedAt: number,
): number | null {
  if (timer === 'off') {
    return null
  }

  return timer === 'game' && game && !game.correspondence ? game.startedAt : appStartedAt
}

export function describePresence(
  { siteId, url, role, game, puzzleRating }: PresenceLocation,
  settings: PresenceSettings,
  appStartedAt: number,
): Presence {
  const { name } = SITES[siteId]
  const activity = describeActivity(siteId, url, role)
  const mode = settings.discordGameMode && game?.mode && describeMode(siteId, url, game.mode)
  const ownRating = sharesOwnRating(settings) && (game ? game.ownRating : puzzleRating)

  return {
    details: settings.discordActivity
      ? [mode || activity, ownRating && `${ownRating} Elo`].filter(Boolean).join(' · ')
      : null,
    state: settings.discordActivity && game ? describeOpponent(game, settings) : null,
    assetKey: siteId,
    assetText: name,
    startedAt: presenceStart(game, settings.discordTimer, appStartedAt),
  }
}

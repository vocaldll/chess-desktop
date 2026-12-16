import type { WebContents } from 'electron'
import type { GameInfo, GameRole } from '../shared/presence'
import type { SiteId } from '../shared/sites'
import { getSiteAdapter } from './site-adapters'

interface ProbeResult {
  ready: boolean
  player: boolean
  finished: boolean
  aborted: boolean
}

function buildProbe(siteId: SiteId): string {
  const {
    ready,
    player,
    playing = 'return null',
    finished,
    result,
  } = getSiteAdapter(siteId).gameRole

  return `(() => {
  const has = (selector) => {
    try {
      return Boolean(document.querySelector(selector))
    } catch {
      return false
    }
  }

  const undecided = (selector) => {
    try {
      const node = document.querySelector(selector)
      return Boolean(node) && !(node.textContent || '').trim()
    } catch {
      return false
    }
  }

  const playing = (() => {${playing}})()

  return {
    ready: playing !== null || has(${JSON.stringify(ready)}),
    player: playing ?? has(${JSON.stringify(player)}),
    finished: ${finished ? `has(${JSON.stringify(finished)})` : 'false'},
    aborted: ${result ? `undecided(${JSON.stringify(result)})` : 'false'}
  }
})()`
}

const PROBES: Record<SiteId, string> = {
  chesscom: buildProbe('chesscom'),
  lichess: buildProbe('lichess'),
}

function ownTurnScript(siteId: SiteId): string {
  return `(() => {${getSiteAdapter(siteId).ownTurn}})()`
}

function buildGameInfo(siteId: SiteId): string {
  const {
    gameMode,
    correspondence,
    computerOpponent = 'return null',
    anonymity,
  } = getSiteAdapter(siteId)
  const { seatPrefix, ratingSelectors, readSelf, readSeat } = anonymity

  return `(() => {
  const attempt = (read, fallback) => {
    try {
      return read()
    } catch {
      return fallback
    }
  }
  const normalize = (name) => name.trim().toLowerCase()
  const player = (side) => ({
    name: attempt(() => {${readSeat}}, '').trim(),
    rating: attempt(() => {
      const selectors = ${JSON.stringify(ratingSelectors)}
      const scoped = selectors.map((selector) => ${JSON.stringify(seatPrefix)} + side + ' ' + selector)
      const text = document.querySelector(scoped.join(', '))?.textContent ?? ''
      return text.match(/\\d{3,4}\\??/)?.[0] ?? null
    }, null)
  })

  const self = normalize(attempt(() => {${readSelf}}, ''))
  const top = player('top')
  const bottom = player('bottom')
  const onTop = Boolean(self) && self === normalize(top.name)
  const onBottom = Boolean(self) && self === normalize(bottom.name)
  const computer = attempt(() => {${computerOpponent}}, null)
  const seated = !computer && onTop !== onBottom
  const own = seated ? (onTop ? top : bottom) : null
  const opponent = seated ? (onTop ? bottom : top) : computer

  return {
    mode: attempt(() => {${gameMode}}, null),
    correspondence: attempt(() => {${correspondence}}, false),
    ownRating: own?.rating ?? null,
    opponent: opponent?.name || null,
    opponentRating: opponent?.rating ?? null
  }
})()`
}

const GAME_INFO: Record<SiteId, string> = {
  chesscom: buildGameInfo('chesscom'),
  lichess: buildGameInfo('lichess'),
}

function toRole(result: ProbeResult): GameRole {
  if (result.player) {
    return 'playing'
  }

  if (!result.ready) {
    return 'unknown'
  }

  if (result.aborted) {
    return 'aborted'
  }

  return result.finished ? 'finished' : 'spectating'
}

export async function probeGameRole(contents: WebContents, siteId: SiteId): Promise<GameRole> {
  try {
    return toRole((await contents.executeJavaScript(PROBES[siteId])) as ProbeResult)
  } catch {
    return 'unknown'
  }
}

export async function probeOwnTurn(contents: WebContents, siteId: SiteId): Promise<boolean> {
  try {
    return await contents.executeJavaScript(ownTurnScript(siteId))
  } catch {
    return false
  }
}

export async function probeGame(
  contents: WebContents,
  siteId: SiteId,
): Promise<{ role: GameRole; ownTurn: boolean; info: GameInfo | null }> {
  const script = `(() => {
  let ownTurn = false
  try {
    ownTurn = ${ownTurnScript(siteId)}
  } catch {}
  return { ...${PROBES[siteId]}, ownTurn, info: ${GAME_INFO[siteId]} }
})()`

  try {
    const result: ProbeResult & { ownTurn: boolean; info: GameInfo } =
      await contents.executeJavaScript(script)
    return { role: toRole(result), ownTurn: result.ownTurn, info: result.info }
  } catch {
    return { role: 'unknown', ownTurn: false, info: null }
  }
}

export async function probeGameMode(contents: WebContents, siteId: SiteId): Promise<string | null> {
  try {
    const script = `(() => {${getSiteAdapter(siteId).gameMode}})()`
    const mode: unknown = await contents.executeJavaScript(script)
    return typeof mode === 'string' ? mode : null
  } catch {
    return null
  }
}

export async function probePuzzleRating(
  contents: WebContents,
  siteId: SiteId,
): Promise<string | null> {
  const selector = JSON.stringify(getSiteAdapter(siteId).puzzleRating)

  try {
    const text: unknown = await contents.executeJavaScript(
      `document.querySelector(${selector})?.textContent`,
    )
    return typeof text === 'string' ? (text.match(/\d{3,}/)?.[0] ?? null) : null
  } catch {
    return null
  }
}

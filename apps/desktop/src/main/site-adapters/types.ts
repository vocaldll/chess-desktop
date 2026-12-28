export const SELF_MARKER = 'data-own-side'
export const SELF_LINK_MARKER = 'data-own-link'
export const OPPONENT_LINK_MARKER = 'data-opponent-link'

export interface OpponentRule {
  selectors: readonly string[]
  body: string
}

export interface AnonymityAdapter {
  seatPrefix: string
  ratingSelectors: readonly string[]
  additionalRatingSelectors: readonly string[]
  rules: readonly OpponentRule[]
  linkRules?: readonly OpponentRule[]
  readSelf: string
  readSeat: string
  markLinks?: string
  watchSelector: string
  watchClasses: readonly string[]
}

export interface GameRoleAdapter {
  ready: string
  player: string
  playing?: string
  finished: string | null
  result: string | null
}

export interface SiteAdapter {
  chatHiddenCss: string
  gameRole: GameRoleAdapter
  ownTurn: string
  gameMode: string
  correspondence: string
  untimed: string
  computerOpponent?: string
  puzzleRating: string
  anonymity: AnonymityAdapter
}

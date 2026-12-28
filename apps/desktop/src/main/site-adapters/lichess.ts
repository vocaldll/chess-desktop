import {
  OPPONENT_LINK_MARKER,
  type OpponentRule,
  SELF_LINK_MARKER,
  type SiteAdapter,
} from './types'

const READ_SELF = `
      return document.body ? document.body.dataset.user || '' : ''
`

const READ_SEAT = `
      const node = document.querySelector('.ruser-' + side + ' a.user-link')
      const path = (node ? node.getAttribute('href') || '' : '').split('/@/')[1]
      if (path) return decodeURIComponent(path.split(/[/?#]/)[0])

      const unlinked = document.querySelector('.ruser-' + side + ' name')
      return unlinked ? unlinked.textContent : ''
`

const MARK_LINKS = `
        for (const node of document.querySelectorAll('a.user-link')) {
          const path = (node.getAttribute('href') || '').split('/@/')[1]
          const name = path ? normalize(decodeURIComponent(path.split(/[/?#]/)[0])) : ''

          if (self && name === self) {
            node.setAttribute(${JSON.stringify(SELF_LINK_MARKER)}, '')
          } else {
            node.removeAttribute(${JSON.stringify(SELF_LINK_MARKER)})
          }

          if (them && name === them) {
            node.setAttribute(${JSON.stringify(OPPONENT_LINK_MARKER)}, '')
          } else {
            node.removeAttribute(${JSON.stringify(OPPONENT_LINK_MARKER)})
          }
        }
`

const NOT_SELF_LINK = `a.user-link:not([${SELF_LINK_MARKER}])`
const OPPONENT_LINK = `a.user-link[${OPPONENT_LINK_MARKER}]`
const LINK_SCOPES = [
  { scope: '.game__meta', link: NOT_SELF_LINK, fontSize: '0.9rem' },
  { scope: '.crosstable', link: NOT_SELF_LINK, fontSize: '1rem' },
  { scope: '.mchat', link: OPPONENT_LINK, fontSize: '0.9rem' },
]

const LINK_RULES: readonly OpponentRule[] = [
  {
    selectors: LINK_SCOPES.flatMap(({ scope, link }) =>
      ['.utitle', '.uflair', '.rating'].map((part) => `${scope} ${link} ${part}`),
    ),
    body: 'display: none !important;',
  },
  {
    selectors: LINK_SCOPES.map(({ scope, link }) => `${scope} ${link}`),
    body: 'font-size: 0 !important;',
  },
  ...LINK_SCOPES.map(({ scope, link, fontSize }) => ({
    selectors: [`${scope} ${link}::after`],
    body: `content: 'Opponent'; font-size: ${fontSize};`,
  })),
]

// The board and clocks stop updating while the page is hidden, but the title does not.
const OWN_TURN = `
      const label = window.i18n?.site?.yourTurn
      return Boolean(label) && document.title.startsWith(label)
`

// A bookmarked game shows its bookmark count right before the clock.
const READ_SETUP = `
      const setup = [...(document.querySelector('.game__meta .setup')?.childNodes ?? [])]
        .filter((node) => !(node instanceof Element && node.matches('.bookmark')))
        .map((node) => node.textContent)
        .join('')
`

// Lichess prints variant names in capitals and files unlimited games under correspondence.
const GAME_MODE = `
      ${READ_SETUP}
      const [clock, , mode] = setup.split('•').map((part) => part.trim())
      if (!mode) return null

      const name = mode === 'KOTH'
        ? 'KotH'
        : mode === mode.toUpperCase()
          ? mode.toLowerCase().replace(/(^|[\\s-])\\p{L}/gu, (start) => start.toUpperCase())
          : mode
      if (clock !== '∞') return name + ' ' + clock

      const standard = document.querySelector('.game__meta .setup a[href$="#correspondence"]')
      return standard ? 'Unlimited' : name + ' Unlimited'
`

// The labels are translated, but only clocks such as 10+5 contain a plus. Unlimited games show an infinity sign.
const CORRESPONDENCE = `
      ${READ_SETUP}
      const clock = setup.split('•')[0].trim()
      return clock !== '' && clock !== '∞' && !clock.includes('+')
`

const UNTIMED = `
      ${READ_SETUP}
      return setup.split('•')[0].trim() === '∞'
`

const COMPUTER_OPPONENT = `
      const names = [...document.querySelectorAll('.ruser name')].map((node) => node.textContent)
      const name = names.find((text) => text.includes('Stockfish'))
      return name ? { name, rating: null } : null
`

export const lichessAdapter: SiteAdapter = {
  chatHiddenCss: '.mchat { display: none !important; }',
  gameRole: {
    ready: 'cg-board, .cg-wrap, .round__app, .rcontrols',
    player:
      '[class*="resign"], [class*="takeback"], [class*="draw-yes"], [title*="resign" i], [title*="abort" i], [title*="takeback" i], [title*="offer draw" i], [aria-label*="resign" i], [aria-label*="abort" i], [aria-label*="takeback" i]',
    finished: '[class*="copy-me"], [class*="rematch"]',
    result: '.result-wrap .result, .status .result',
  },
  ownTurn: OWN_TURN,
  gameMode: GAME_MODE,
  correspondence: CORRESPONDENCE,
  untimed: UNTIMED,
  computerOpponent: COMPUTER_OPPONENT,
  puzzleRating: '.puzzle__side__user__rating strong',
  anonymity: {
    seatPrefix: '.ruser-',
    ratingSelectors: ['rating'],
    additionalRatingSelectors: [
      '.game__meta a.user-link .rating',
      '.crosstable a.user-link .rating',
    ],
    rules: [
      {
        selectors: ['.utitle', '.uflair', 'icon.line'],
        body: 'display: none !important;',
      },
      { selectors: ['a.user-link'], body: 'font-size: 0 !important;' },
      { selectors: ['a.user-link::after'], body: "content: 'Opponent'; font-size: 1.2rem;" },
    ],
    linkRules: LINK_RULES,
    readSelf: READ_SELF,
    readSeat: READ_SEAT,
    markLinks: MARK_LINKS,
    watchSelector: 'a.user-link',
    watchClasses: ['ruser-top', 'ruser-bottom'],
  },
}

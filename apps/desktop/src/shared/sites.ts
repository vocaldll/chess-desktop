export type SiteId = 'chesscom' | 'lichess'

export type SignInProvider = 'Google' | 'Facebook' | 'Apple'

export function signInProvider(value: string): SignInProvider | null {
  if (!URL.canParse(value)) return null
  const url = new URL(value)
  if (url.origin !== 'https://www.chess.com' && url.origin !== 'https://chess.com') return null

  switch (url.pathname.replace(/\/+$/, '')) {
    case '/login/google':
      return 'Google'
    case '/login-facebook':
      return 'Facebook'
    case '/login/apple':
      return 'Apple'
    default:
      return null
  }
}

export interface Site {
  id: SiteId
  name: string
  host: string
  startUrl: string
  partition: string
}

export interface SiteLink {
  siteId: SiteId
  url: string
}

export const SITES: Record<SiteId, Site> = {
  chesscom: {
    id: 'chesscom',
    name: 'Chess.com',
    host: 'chess.com',
    startUrl: 'https://www.chess.com/',
    partition: 'persist:chess',
  },
  lichess: {
    id: 'lichess',
    name: 'Lichess',
    host: 'lichess.org',
    startUrl: 'https://lichess.org/',
    partition: 'persist:lichess',
  },
}

export const SITE_ORDER: readonly SiteId[] = ['chesscom', 'lichess']

export const DEFAULT_SITE: SiteId = 'chesscom'

// A first segment without a dot can't be a site address, so "puzzles" means "/puzzles".
const BARE_PATH = /^[^./:\s?#]+(?:[/?#]|$)/

const EXTERNAL_PROTOCOLS = new Set(['https:', 'http:', 'mailto:'])

export function isSiteId(value: unknown): value is SiteId {
  return typeof value === 'string' && Object.hasOwn(SITES, value)
}

export function isSiteURL(siteId: SiteId, value: string): boolean {
  let url: URL

  try {
    url = new URL(value)
  } catch {
    return false
  }

  if (url.protocol !== 'https:') {
    return false
  }

  const { host } = SITES[siteId]
  return url.hostname === host || url.hostname.endsWith(`.${host}`)
}

export function siteIdFromURL(value: string): SiteId | null {
  return SITE_ORDER.find((siteId) => isSiteURL(siteId, value)) ?? null
}

export function normalizeSiteInput(siteId: SiteId, raw: string): string | null {
  const input = raw.trim()

  if (!input) {
    return null
  }

  const value = BARE_PATH.test(input) ? `/${input}` : input
  let candidate: string

  if (value.startsWith('/')) {
    const { startUrl } = SITES[siteId]
    if (!URL.canParse(value, startUrl)) return null
    candidate = new URL(value, startUrl).toString()
  } else if (/^https?:\/\//i.test(value)) {
    candidate = value.replace(/^http:/i, 'https:')
  } else {
    candidate = `https://${value}`
  }

  return isSiteURL(siteId, candidate) ? candidate : null
}

export function isOpenableExternally(value: string): boolean {
  try {
    return EXTERNAL_PROTOCOLS.has(new URL(value).protocol)
  } catch {
    return false
  }
}

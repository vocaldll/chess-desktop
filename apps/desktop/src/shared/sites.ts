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

export type LastSiteUrls = Record<SiteId, string>

export interface Site {
  id: SiteId
  name: string
  host: string
  startUrl: string
  partition: string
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

export const DEFAULT_LAST_SITE_URLS: LastSiteUrls = {
  chesscom: SITES.chesscom.startUrl,
  lichess: SITES.lichess.startUrl,
}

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

export function coerceLastSiteUrls(raw: unknown): LastSiteUrls {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const result = { ...DEFAULT_LAST_SITE_URLS }

  for (const id of SITE_ORDER) {
    const value = source[id]
    if (typeof value === 'string') {
      const secure = value.replace(/^http:/i, 'https:')
      if (isSiteURL(id, secure) && !signInProvider(secure)) {
        result[id] = secure
      }
    }
  }

  return result
}

export function normalizeSiteInput(siteId: SiteId, raw: string): string | null {
  const value = raw.trim()

  if (!value) {
    return null
  }

  let candidate: string

  if (value.startsWith('/')) {
    candidate = new URL(value, SITES[siteId].startUrl).toString()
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

import { session } from 'electron'
import { SITE_ORDER, SITES } from '../shared/sites'

const GOOGLE_SIGN_IN_HOST = 'accounts.google.com'
const FIREFOX_VERSION = 161

export function isGoogleSignInURL(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === GOOGLE_SIGN_IN_HOST
  } catch {
    return false
  }
}

// Google refuses sign-in from embedded Chromium browsers, but accepts Firefox.
export function firefoxUserAgent(): string {
  const platform =
    process.platform === 'linux'
      ? 'X11; Linux x86_64'
      : process.platform === 'darwin'
        ? 'Macintosh; Intel Mac OS X 10.15'
        : 'Windows NT 10.0; Win64; x64'

  return `Mozilla/5.0 (${platform}; rv:${FIREFOX_VERSION}.0) Gecko/20100101 Firefox/${FIREFOX_VERSION}.0`
}

export function withoutChromiumClientHints(
  headers: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !name.toLowerCase().startsWith('sec-ch-ua')),
  )
}

export function registerGoogleSignInHeaders(): void {
  for (const id of SITE_ORDER) {
    session
      .fromPartition(SITES[id].partition)
      .webRequest.onBeforeSendHeaders(
        { urls: [`https://${GOOGLE_SIGN_IN_HOST}/*`] },
        (details, callback) => {
          callback({ requestHeaders: withoutChromiumClientHints(details.requestHeaders) })
        },
      )
  }
}

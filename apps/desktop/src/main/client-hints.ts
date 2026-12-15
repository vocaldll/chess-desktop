import { type BrowserWindow, session } from 'electron'
import { SITE_ORDER, SITES } from '../shared/sites'

type ClientHints = Record<string, string>

const READ_CLIENT_HINTS = `(() => {
  const { brands, mobile, platform } = navigator.userAgentData
  return {
    'sec-ch-ua': brands.map(({ brand, version }) => '"' + brand + '";v="' + version + '"').join(', '),
    'sec-ch-ua-mobile': mobile ? '?1' : '?0',
    'sec-ch-ua-platform': '"' + platform + '"'
  }
})()`

// Electron leaves these headers off page loads, although Chromium sends them with every other request.
export function registerClientHints(getWindow: () => BrowserWindow | null): void {
  let hints: ClientHints | undefined

  const readHints = async (): Promise<ClientHints> => {
    const frame = getWindow()?.webContents.mainFrame
    hints ??= (await frame?.executeJavaScript(READ_CLIENT_HINTS)) as ClientHints | undefined
    return hints ?? {}
  }

  for (const id of SITE_ORDER) {
    session
      .fromPartition(SITES[id].partition)
      .webRequest.onBeforeSendHeaders(
        { urls: ['https://*/*'], types: ['mainFrame', 'subFrame'] },
        ({ requestHeaders }, callback) => {
          readHints()
            .catch(() => ({}))
            .then((headers) => callback({ requestHeaders: { ...headers, ...requestHeaders } }))
        },
      )
  }
}

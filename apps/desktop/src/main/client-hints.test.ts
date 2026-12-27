import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sendClientHints } from './client-hints'

type Headers = Record<string, string>
type Listener = (
  details: { requestHeaders: Headers },
  callback: (response: { requestHeaders: Headers }) => void,
) => void

const onBeforeSendHeaders = vi.fn()
const siteSession = { webRequest: { onBeforeSendHeaders } } as never

function send(requestHeaders: Headers): Promise<Headers> {
  const listener = onBeforeSendHeaders.mock.calls[0][1] as Listener
  return new Promise((resolve) => {
    listener({ requestHeaders }, (response) => resolve(response.requestHeaders))
  })
}

function windowWith(executeJavaScript: (code: string) => Promise<unknown>) {
  return () => ({ webContents: { mainFrame: { executeJavaScript } } }) as never
}

describe('client hints', () => {
  beforeEach(() => {
    onBeforeSendHeaders.mockReset()
  })

  it("adds the browser's own brands and platform to page loads", async () => {
    vi.stubGlobal('navigator', {
      userAgentData: {
        brands: [
          { brand: 'Not:A-Brand', version: '8' },
          { brand: 'Chromium', version: '156' },
        ],
        mobile: false,
        platform: 'Windows',
      },
    })
    // biome-ignore lint/security/noGlobalEval: runs the injected script as the window would.
    const getWindow = windowWith(async (code) => globalThis.eval(code))
    sendClientHints(siteSession, getWindow)

    expect(await send({ Accept: 'text/html' })).toEqual({
      Accept: 'text/html',
      'sec-ch-ua': '"Not:A-Brand";v="8", "Chromium";v="156"',
      'sec-ch-ua-mobile': '?0',
      'sec-ch-ua-platform': '"Windows"',
    })
    vi.unstubAllGlobals()
  })

  it('still loads the page when the hints cannot be read', async () => {
    sendClientHints(
      siteSession,
      windowWith(() => Promise.reject(new Error('frame destroyed'))),
    )

    expect(await send({ Accept: 'text/html' })).toEqual({ Accept: 'text/html' })
  })
})

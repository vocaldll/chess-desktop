import { describe, expect, it, vi } from 'vitest'

async function freshBrowser() {
  vi.resetModules()
  return (await import('./browser.svelte')).browser
}

function webview(url = 'https://www.chess.com/game/123') {
  return {
    getURL: vi.fn().mockReturnValue(url),
    canGoBack: vi.fn().mockReturnValue(true),
    canGoForward: vi.fn().mockReturnValue(false),
    goBack: vi.fn(),
    goForward: vi.fn(),
    reload: vi.fn(),
    loadURL: vi.fn().mockResolvedValue(undefined),
  }
}

describe('browser store', () => {
  it('resets the title bar when entering a site', async () => {
    const browser = await freshBrowser()

    browser.attach(webview() as never)
    browser.syncHistory()

    browser.enterSite('https://lichess.org/')

    expect(browser.url).toBe('https://lichess.org/')
    expect(browser.canGoBack).toBe(false)
    expect(browser.canGoForward).toBe(false)
    expect(browser.isLoading).toBe(false)
  })

  it('synchronizes history and keeps the latest non-empty URL', async () => {
    const browser = await freshBrowser()
    const element = webview()
    browser.attach(element as never)

    browser.syncHistory()

    expect(browser.url).toBe('https://www.chess.com/game/123')
    expect(browser.canGoBack).toBe(true)
    expect(browser.canGoForward).toBe(false)

    element.getURL.mockReturnValue('')
    browser.syncHistory()
    expect(browser.url).toBe('https://www.chess.com/game/123')
  })

  it('routes navigation commands to the current page', async () => {
    const browser = await freshBrowser()
    const element = webview()
    browser.attach(element as never)

    browser.back()
    browser.forward()
    browser.reload()
    browser.navigate('https://www.chess.com/puzzles')

    expect(element.goBack).toHaveBeenCalledOnce()
    expect(element.goForward).toHaveBeenCalledOnce()
    expect(element.reload).toHaveBeenCalledOnce()
    expect(element.loadURL).toHaveBeenCalledWith('https://www.chess.com/puzzles')

    browser.detach()
    expect(browser.element).toBeNull()
  })

  it('contains navigation promise failures', async () => {
    const browser = await freshBrowser()
    const element = webview()
    element.loadURL.mockRejectedValue(new Error('navigation failed'))
    browser.attach(element as never)

    browser.navigate('https://www.chess.com/puzzles')
    await Promise.resolve()

    expect(element.loadURL).toHaveBeenCalledOnce()
  })
})

import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import type { SiteId } from '../shared/sites'
import { probeGame, probeGameMode, probeGameRole, probeOwnTurn } from './game-role'

const contents = (result: unknown) => ({
  executeJavaScript: vi.fn().mockResolvedValue(result),
})

async function probeScript(siteId: SiteId): Promise<string> {
  const webContents = contents({ ready: false, player: false, finished: false, aborted: false })
  await probeGameRole(webContents as never, siteId)
  return webContents.executeJavaScript.mock.calls[0][0] as string
}

function runProbe(script: string, html: string): { aborted: boolean } {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    runScripts: 'outside-only',
  })

  return dom.window.eval(script) as { aborted: boolean }
}

describe('game role probing', () => {
  it.each([
    [{ ready: true, player: true, finished: false, aborted: false }, 'playing'],
    [{ ready: true, player: false, finished: true, aborted: false }, 'finished'],
    [{ ready: true, player: false, finished: false, aborted: false }, 'spectating'],
    [{ ready: false, player: false, finished: false, aborted: false }, 'unknown'],
    [{ ready: true, player: false, finished: true, aborted: true }, 'aborted'],
    [{ ready: true, player: false, finished: false, aborted: true }, 'aborted'],
    [{ ready: true, player: true, finished: true, aborted: true }, 'playing'],
  ] as const)('maps probe result %j to %s', async (result, expected) => {
    expect(await probeGameRole(contents(result) as never, 'lichess')).toBe(expected)
  })

  it('treats an empty result element as an abort and a filled one as a finish', async () => {
    const probe = await probeScript('lichess')

    expect(runProbe(probe, '<div class="result-wrap"><p class="result"></p></div>').aborted).toBe(
      true,
    )
    expect(
      runProbe(probe, '<div class="result-wrap"><p class="result">1-0</p></div>').aborted,
    ).toBe(false)
    expect(runProbe(probe, '<div class="result-wrap"></div>').aborted).toBe(false)
  })

  it('never reports an abort for Chess.com', async () => {
    const probe = await probeScript('chesscom')
    const html = '<div class="result-wrap"><p class="result"></p></div>'

    expect(runProbe(probe, html).aborted).toBe(false)
  })

  it('uses the site-specific probe', async () => {
    const chesscom = contents({ ready: true, player: false, finished: false, aborted: false })
    const lichess = contents({ ready: true, player: false, finished: false, aborted: false })

    await probeGameRole(chesscom as never, 'chesscom')
    await probeGameRole(lichess as never, 'lichess')

    expect(chesscom.executeJavaScript.mock.calls[0][0]).toContain('wc-chess-board')
    expect(lichess.executeJavaScript.mock.calls[0][0]).toContain('cg-board')
  })

  it('returns unknown when JavaScript execution fails', async () => {
    const failing = { executeJavaScript: vi.fn().mockRejectedValue(new Error('destroyed')) }

    expect(await probeGameRole(failing as never, 'chesscom')).toBe('unknown')
  })
})

describe('own turn probing', () => {
  async function ownTurn(siteId: SiteId, html: string, setup: string): Promise<unknown> {
    const webContents = contents(false)
    await probeOwnTurn(webContents as never, siteId)
    const { window } = new JSDOM(html, { runScripts: 'outside-only' })
    window.eval(setup)
    return window.eval(webContents.executeJavaScript.mock.calls[0][0])
  }

  it.each([
    [1, 1, true],
    [1, 2, false],
  ])('compares the side to move %d with the player %d on Chess.com', async (turn, side, mine) => {
    const setup = `document.querySelector('wc-chess-board').game = { getTurn: () => ${turn}, getPlayingAs: () => ${side} }`
    expect(await ownTurn('chesscom', '<wc-chess-board></wc-chess-board>', setup)).toBe(mine)
    expect(await ownTurn('chesscom', '', '')).toBe(false)
  })

  it.each([
    ['À vous de jouer - Play opponent', true],
    ["En attente de l'adversaire - Play opponent", false],
  ])('reads the translated Lichess title %s', async (title, mine) => {
    const setup = "window.i18n = { site: { yourTurn: 'À vous de jouer' } }"
    expect(await ownTurn('lichess', `<title>${title}</title>`, setup)).toBe(mine)
    expect(await ownTurn('lichess', `<title>${title}</title>`, '')).toBe(false)
  })

  it('treats a page that cannot be read as not your turn', async () => {
    const webContents = { executeJavaScript: vi.fn().mockRejectedValue(new Error('gone')) }
    expect(await probeOwnTurn(webContents as never, 'chesscom')).toBe(false)
  })
})

describe('combined game probing', () => {
  const board = '<div class="board-layout-main"><wc-chess-board></wc-chess-board></div>'

  function probePage(siteId: SiteId, html: string, setup = '') {
    const { window } = new JSDOM(html, { runScripts: 'outside-only' })
    window.eval(setup)
    const executeJavaScript = vi.fn(async (script: string) => window.eval(script))
    return { executeJavaScript, result: probeGame({ executeJavaScript } as never, siteId) }
  }

  it('reads the role and the turn with one page script', async () => {
    const { executeJavaScript, result } = probePage(
      'lichess',
      '<title>Your turn</title><cg-board></cg-board><div class="rcontrols"><button class="resign"></button></div>',
      "window.i18n = { site: { yourTurn: 'Your turn' } }",
    )
    expect(await result).toEqual({ role: 'playing', ownTurn: true })
    expect(executeJavaScript).toHaveBeenCalledOnce()
  })

  it('still reads the role when the turn cannot be read', async () => {
    const setup = "document.querySelector('wc-chess-board').game = {}"
    expect(await probePage('chesscom', board, setup).result).toEqual({
      role: 'spectating',
      ownTurn: false,
    })
  })

  it('reports an unknown role when the page cannot be read', async () => {
    const webContents = { executeJavaScript: vi.fn().mockRejectedValue(new Error('gone')) }
    expect(await probeGame(webContents as never, 'chesscom')).toEqual({
      role: 'unknown',
      ownTurn: false,
    })
  })
})

describe('game mode probing', () => {
  async function gameMode(game: string): Promise<unknown> {
    const { window } = new JSDOM('<wc-chess-board></wc-chess-board>', {
      runScripts: 'outside-only',
    })
    window.eval(`document.querySelector('wc-chess-board').game = ${game}`)
    const webContents = { executeJavaScript: async (script: string) => window.eval(script) }
    return probeGameMode(webContents as never, 'chesscom')
  }

  it.each([
    ['blitz', 300_000, 5_000, undefined, 'Blitz 5+5'],
    ['rapid', 600_000, 0, undefined, 'Rapid 10 min'],
    ['bullet', 30_000, 0, undefined, 'Bullet 30 sec'],
    ['blitz', 180_000, 2_000, 'Chess960', 'Chess960 Blitz 3+2'],
  ])(
    'describes a %s game of %d ms plus %d ms',
    async (type, baseTime, increment, variant, text) => {
      expect(
        await gameMode(`{
        timeControl: {
          get: () => (${JSON.stringify({ baseTime, increment })}),
          getType: () => ${JSON.stringify(type)}
        },
        getHeaders: () => (${JSON.stringify({ Variant: variant })})
      }`),
      ).toBe(text)
    },
  )

  it('has no mode without a clock or a readable board', async () => {
    expect(
      await gameMode("{ timeControl: { get: () => null, getType: () => 'blitz' } }"),
    ).toBeNull()
    expect(await gameMode('{ timeControl: { get: () => ({}) } }')).toBeNull()
    expect(await gameMode('undefined')).toBeNull()
  })

  it.each([
    ['10+5 • Casual • Rapid', 'Rapid 10+5'],
    ['3+2 • Rated • Chess960', 'Chess960 3+2'],
    ['', null],
  ])('reads the Lichess game setup %j', async (setup, text) => {
    const html = `<div class="game__meta"><div class="setup">${setup}</div></div>`
    const { window } = new JSDOM(html, { runScripts: 'outside-only' })
    const webContents = { executeJavaScript: async (script: string) => window.eval(script) }
    expect(await probeGameMode(webContents as never, 'lichess')).toBe(text)
  })
})

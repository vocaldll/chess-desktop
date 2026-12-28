import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import type { SiteId } from '../shared/sites'
import { probeGame, probeGameMode, probeOwnTurn, probePuzzleRating } from './game-role'

const contents = (result: unknown) => ({
  executeJavaScript: vi.fn().mockResolvedValue(result),
})

async function probeScript(siteId: SiteId): Promise<string> {
  const webContents = contents({ ready: false, player: false, finished: false, aborted: false })
  await probeGame(webContents as never, siteId)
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
    expect((await probeGame(contents(result) as never, 'lichess')).role).toBe(expected)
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

    await probeGame(chesscom as never, 'chesscom')
    await probeGame(lichess as never, 'lichess')

    expect(chesscom.executeJavaScript.mock.calls[0][0]).toContain('wc-chess-board')
    expect(lichess.executeJavaScript.mock.calls[0][0]).toContain('cg-board')
  })

  it('returns unknown when JavaScript execution fails', async () => {
    const failing = { executeJavaScript: vi.fn().mockRejectedValue(new Error('destroyed')) }

    expect((await probeGame(failing as never, 'chesscom')).role).toBe('unknown')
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
    expect(await result).toMatchObject({ role: 'playing', ownTurn: true })
    expect(executeJavaScript).toHaveBeenCalledOnce()
  })

  it('still reads the role when the turn cannot be read', async () => {
    const setup = "document.querySelector('wc-chess-board').game = {}"
    expect(await probePage('chesscom', board, setup).result).toMatchObject({
      role: 'spectating',
      ownTurn: false,
    })
  })

  it('reports an unknown role when the page cannot be read', async () => {
    const webContents = { executeJavaScript: vi.fn().mockRejectedValue(new Error('gone')) }
    expect(await probeGame(webContents as never, 'chesscom')).toEqual({
      role: 'unknown',
      ownTurn: false,
      info: null,
    })
  })
})

describe('game details probing', () => {
  async function gameInfo(siteId: SiteId, html: string, setup = '', url?: string) {
    const { window } = new JSDOM(`<!doctype html><html>${html}</html>`, {
      runScripts: 'outside-only',
      url,
    })
    window.eval(setup)
    const executeJavaScript = async (script: string) => window.eval(script)
    return (await probeGame({ executeJavaScript } as never, siteId)).info
  }

  function chesscomPage(self: string, top: string, bottom: string): string {
    const player = (side: string, name: string, rating: string) =>
      `<div class="player-${side}">
        <div data-test-element="user-tagline-username">${name}</div>
        <div class="cc-user-rating-white">${rating}</div>
      </div>`
    const nav = `<nav><a href="https://www.chess.com/member/${self}">${self}</a></nav>`
    return `<body>${nav}${player('top', top, '(1480)')}${player('bottom', bottom, '(1520)')}<wc-chess-board></wc-chess-board></body>`
  }

  function chesscomGame(type: string, baseTime: number): string {
    return `document.querySelector('wc-chess-board').game = {
      timeControl: { get: () => ({ baseTime: ${baseTime}, increment: 5000 }), getType: () => '${type}' },
      getHeaders: () => ({})
    }`
  }

  function lichessPage(self: string, setup: string): string {
    const player = (side: string, name: string, rating: string) =>
      `<div class="ruser-${side}"><a class="user-link" href="/@/${name}"><span class="utitle">IM</span>${name}</a><rating>${rating}</rating></div>`
    return `<body data-user="${self}"><div class="game__meta"><div class="setup">${setup}</div></div>${player('top', 'SomePlayer', '1480?')}${player('bottom', 'TestSelf', '1520')}</body>`
  }

  it('reads both players from a Chess.com game', async () => {
    const page = chesscomPage('TestSelf', 'SomePlayer', 'TestSelf')
    expect(await gameInfo('chesscom', page, chesscomGame('rapid', 600_000))).toEqual({
      mode: 'Rapid 10+5',
      correspondence: false,
      untimed: false,
      ownRating: '1520',
      opponent: 'SomePlayer',
      opponentRating: '1480',
    })
  })

  it.each([
    ['4-player-chess', true, 'playing', '4 Player Chess'],
    ['king-of-the-hill', false, 'spectating', 'King of the Hill'],
    ['custom', undefined, 'spectating', 'Custom Variant'],
  ])('reads the Chess.com variant %s while playing is %s', async (variant, playing, role, mode) => {
    const { window } = new JSDOM('', {
      runScripts: 'outside-only',
      url: `https://www.chess.com/variants/${variant}/game/123`,
    })
    window.eval(`window.isPlaying = ${playing}`)
    const executeJavaScript = async (script: string) => window.eval(script)
    expect(await probeGame({ executeJavaScript } as never, 'chesscom')).toMatchObject({
      role,
      info: { mode },
    })
  })

  it('finds the player on a flipped board', async () => {
    const page = chesscomPage('TestSelf', 'TestSelf', 'SomePlayer')
    expect(await gameInfo('chesscom', page)).toMatchObject({
      ownRating: '1480',
      opponent: 'SomePlayer',
      opponentRating: '1520',
    })
  })

  function computerGame(url: string, side: number | null, headers: Record<string, string>) {
    const setup = `document.querySelector('wc-chess-board').game = {
      timeControl: { get: () => null, getType: () => 'blitz' },
      getPlayingAs: () => ${side},
      getHeaders: () => (${JSON.stringify(headers)})
    }`
    return gameInfo('chesscom', '<body><wc-chess-board></wc-chess-board></body>', setup, url)
  }

  it.each([
    [
      'https://www.chess.com/play/computer',
      1,
      { White: 'TestSelf', WhiteElo: '1520', Black: 'Grook', BlackElo: '300' },
      { opponent: 'Grook', opponentRating: '300' },
    ],
    [
      'https://www.chess.com/play/coach',
      2,
      { White: 'Coach David', WhiteElo: '100', Black: 'TestSelf', BlackElo: '1520' },
      { opponent: 'Coach David', opponentRating: '100' },
    ],
  ])('reads only the computer opponent at %s', async (url, side, headers, opponent) => {
    expect(await computerGame(url, side, headers)).toEqual({
      mode: null,
      correspondence: false,
      untimed: true,
      ownRating: null,
      ...opponent,
    })
  })

  it('detects a Chess.com bot game in another language', async () => {
    const html =
      '<wc-chess-board></wc-chess-board><button aria-label="Aufgeben"><svg data-glyph="game-flag-straight"></svg></button>'
    const { window } = new JSDOM(html, {
      runScripts: 'outside-only',
      url: 'https://www.chess.com/de/play/computer',
    })
    window.eval(`document.querySelector('wc-chess-board').game = {
      getPlayingAs: () => 1,
      getHeaders: () => ({ Black: 'Grook', BlackElo: '300' })
    }`)
    const executeJavaScript = async (script: string) => window.eval(script)
    expect(await probeGame({ executeJavaScript } as never, 'chesscom')).toMatchObject({
      role: 'playing',
      info: { opponent: 'Grook', opponentRating: '300' },
    })
  })

  it('names no computer opponent before a side is chosen or outside computer games', async () => {
    const headers = { White: 'null', WhiteElo: 'null', Black: 'Coach David', BlackElo: '100' }
    const nobody = { ownRating: null, opponent: null, opponentRating: null }
    expect(await computerGame('https://www.chess.com/play/coach', null, headers)).toMatchObject(
      nobody,
    )
    expect(await computerGame('https://www.chess.com/game/123', 1, headers)).toMatchObject(nobody)
  })

  it('reads both players from a Lichess game', async () => {
    expect(await gameInfo('lichess', lichessPage('testself', '10+5 • Rated • Rapid'))).toEqual({
      mode: 'Rapid 10+5',
      correspondence: false,
      untimed: false,
      ownRating: '1520',
      opponent: 'SomePlayer',
      opponentRating: '1480?',
    })
  })

  function unlinkedOpponent(name: string): string {
    return `<body data-user="testself">
      <div class="ruser-top ruser user-link"><name>${name}</name></div>
      <div class="ruser-bottom ruser user-link"><a class="user-link" href="/@/TestSelf">TestSelf</a><rating>1520</rating></div>
    </body>`
  }

  it('names Stockfish on Lichess and leaves out the player rating', async () => {
    expect(await gameInfo('lichess', unlinkedOpponent('Stockfish level 3'))).toMatchObject({
      ownRating: null,
      opponent: 'Stockfish level 3',
      opponentRating: null,
    })
  })

  it('names Stockfish on Lichess while signed out', async () => {
    const page =
      '<body><div class="ruser"><name>Anonymous</name></div><div class="ruser"><name>Stockfish level 3</name></div></body>'
    expect((await gameInfo('lichess', page))?.opponent).toBe('Stockfish level 3')
  })

  it('names an anonymous Lichess opponent', async () => {
    expect(await gameInfo('lichess', unlinkedOpponent('Anonymous'))).toMatchObject({
      ownRating: '1520',
      opponent: 'Anonymous',
      opponentRating: null,
    })
  })

  it('ignores the Lichess bookmark count', async () => {
    const setup = '<a class="bookmark"><span>2</span></a>10+5 • Rated • Rapid'
    expect(await gameInfo('lichess', lichessPage('testself', setup))).toMatchObject({
      mode: 'Rapid 10+5',
      correspondence: false,
    })
  })

  it.each(['', 'SomeoneElse'])('names nobody when the player %j is not seated', async (self) => {
    const nobody = { ownRating: null, opponent: null, opponentRating: null }
    const game = chesscomPage(self, 'SomePlayer', 'TestSelf')
    expect(await gameInfo('chesscom', game)).toMatchObject(nobody)
    expect(await gameInfo('lichess', lichessPage(self, ''))).toMatchObject(nobody)
  })

  it.each([
    ['10+5 • Rated • Rapid', false, false],
    ['3 jours • Classée • Correspondance', true, false],
    ['∞ • Casual • Correspondence', false, true],
    ['', false, false],
  ])(
    'recognizes the kind of clock in a Lichess game from %j',
    async (setup, correspondence, untimed) => {
      expect(await gameInfo('lichess', lichessPage('testself', setup))).toMatchObject({
        correspondence,
        untimed,
      })
    },
  )

  it('treats a Chess.com game as timed when its clock cannot be read', async () => {
    const page = chesscomPage('TestSelf', 'SomePlayer', 'TestSelf')
    const setGame = (game: string) => `document.querySelector('wc-chess-board').game = ${game}`
    const timed = { untimed: false }
    expect(await gameInfo('chesscom', page)).toMatchObject(timed)
    expect(await gameInfo('chesscom', page, setGame('{}'))).toMatchObject(timed)
    expect(await gameInfo('chesscom', page, setGame('{ timeControl: {} }'))).toMatchObject(timed)
  })

  it('recognizes a Chess.com daily game and leaves out its clock', async () => {
    const page = chesscomPage('TestSelf', 'SomePlayer', 'TestSelf')
    expect(await gameInfo('chesscom', page, chesscomGame('daily', 259_200_000))).toMatchObject({
      mode: 'Daily',
      correspondence: true,
    })
  })
})

describe('puzzle rating probing', () => {
  function puzzleRating(siteId: SiteId, html: string) {
    const { window } = new JSDOM(html, { runScripts: 'outside-only' })
    const executeJavaScript = async (script: string) => window.eval(script)
    return probePuzzleRating({ executeJavaScript } as never, siteId)
  }

  it.each([
    ['chesscom', '<span class="user-rating-animated-rating">2150</span>', '2150'],
    ['chesscom', '<span class="user-rating-animated-rating">12400</span>', '12400'],
    [
      'lichess',
      '<div class="puzzle__side__user__rating"><strong>1987 <good class="rp">+8</good></strong></div>',
      '1987',
    ],
    ['lichess', '<div class="puzzle__side__user__rating"><p>Casual</p></div>', null],
    ['chesscom', '<div class="rated-sidebar-clock-and-rating"></div>', null],
  ] as const)('reads %s markup %s as %s', async (siteId, html, rating) => {
    expect(await puzzleRating(siteId, html)).toBe(rating)
  })

  it('has no rating when the page cannot be read', async () => {
    const webContents = { executeJavaScript: vi.fn().mockRejectedValue(new Error('gone')) }
    expect(await probePuzzleRating(webContents as never, 'lichess')).toBeNull()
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
    ['3+2 • Rated • CHESS960', 'Chess960 3+2'],
    ['5+3 • Casual • FROM POSITION', 'From Position 5+3'],
    ['5+3 • Casual • THREE-CHECK', 'Three-Check 5+3'],
    ['5+3 • Casual • KOTH', 'KotH 5+3'],
    ['∞ • Casual • ATOMIC', 'Atomic Unlimited'],
    ['∞ • Casual • <a href="/faq#correspondence">Korrespondenz</a>', 'Unlimited'],
    ['3 days • Casual • <a href="/faq#correspondence">Correspondence</a>', 'Correspondence 3 days'],
    ['', null],
  ])('reads the Lichess game setup %j', async (setup, text) => {
    const html = `<div class="game__meta"><div class="setup">${setup}</div></div>`
    const { window } = new JSDOM(html, { runScripts: 'outside-only' })
    const webContents = { executeJavaScript: async (script: string) => window.eval(script) }
    expect(await probeGameMode(webContents as never, 'lichess')).toBe(text)
  })
})

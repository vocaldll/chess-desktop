import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const probe = readFileSync(new URL('../src/game-role.js', import.meta.url), 'utf8')

function board(t, url) {
  const { window } = new JSDOM('', { url, runScripts: 'outside-only' })
  t.after(() => window.close())
  return (html) => {
    window.document.body.innerHTML = html
    return window.eval(probe)
  }
}

test('Chess.com protects players while distinguishing spectators and loading boards', (t) => {
  const role = board(t, 'https://www.chess.com/game/live/42')
  const game = '<wc-chess-board></wc-chess-board>'
  assert.equal(role(''), 'unknown')
  assert.equal(role(game), 'spectating')
  assert.equal(role(`${game}<button aria-label="Resign"></button>`), 'playing')
  assert.equal(role(`${game}<button class="abort-button"></button>`), 'playing')
  assert.equal(role(`${game}<button>Game Review</button>`), 'spectating')
})

test('Lichess distinguishes active controls from spectator and post-game controls', (t) => {
  const role = board(t, 'https://lichess.org/Ab12Cd34')
  const game = '<cg-board></cg-board>'
  assert.equal(role(''), 'unknown')
  assert.equal(role(game), 'spectating')
  assert.equal(
    role(`${game}<div class="rcontrols"><button class="resign"></button></div>`),
    'playing',
  )
  assert.equal(role(`${game}<button class="rematch">Rematch</button>`), 'finished')
  assert.equal(
    role(`${game}<div class="result-wrap"><span class="result"></span></div>`),
    'aborted',
  )
})

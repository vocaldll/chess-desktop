import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const source = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8')
const logo = source('lichess.svg')
const pgn = '[Event "Test"]\n[Result "1-0"]\n\n1. e4 e5 1-0'

function page(t, url, html) {
  const { window } = new JSDOM(html, { url, runScripts: 'outside-only' })
  t.after(() => window.close())
  return window
}

test('review follows dynamic game and history links and ignores external links', async (t) => {
  const window = page(
    t,
    'https://www.chess.com/game/live/42',
    `
    <a class="cc-button-component_x" aria-label="Game Review" href="/analysis/game/live/42?tab=review">Game Review</a>
    <a class="game-accuracy-review-button" href="https://example.org/analysis/game/live/44">Other</a>`,
  )
  const install = window.eval(`(${source('review.js')})`)
  const { document } = window
  install(true, logo)
  install(true, logo)
  const buttons = () => document.querySelectorAll('[data-cd-review]')
  assert.equal(buttons().length, 1)
  assert.equal(buttons()[0].textContent.trim(), 'Review on Lichess')
  assert.ok(buttons()[0].querySelector('svg'))
  assert.equal(buttons()[0].dataset.game, '/game/live/42')
  const history = document.querySelector('.game-accuracy-review-button')
  history.href = '/analysis/game/daily/45?tab=review'
  await Promise.resolve()
  assert.equal(buttons().length, 2)
  assert.equal(buttons()[1].textContent.trim(), 'Lichess')
  assert.equal(buttons()[1].dataset.game, '/game/daily/45')
  history.remove()
  await Promise.resolve()
  assert.equal(buttons().length, 1)
  install(false, logo)
  assert.equal(buttons().length, 0)
  assert.equal(document.querySelector('style'), null)
})

test('history resumes only the requested game and closes only its own Share dialog', async (t) => {
  const window = page(
    t,
    'https://www.chess.com/game/live/42',
    '<button aria-label="Share"></button><div id="share-modal"></div>',
  )
  const install = window.eval(`(${source('review.js')})`)
  const messages = []
  window.ipc = { postMessage: (value) => messages.push(value) }
  const { document, sessionStorage } = window
  const modal = document.querySelector('#share-modal')
  document.querySelector('button').onclick = () => {
    modal.innerHTML = '<dialog open><div></div><button aria-label="Close"></button></dialog>'
    modal.querySelector('div').setAttribute('pgn', pgn)
    modal.querySelector('button').onclick = () => modal.replaceChildren()
  }
  async function resume(game) {
    sessionStorage.setItem('chess-desktop-review', JSON.stringify({ game, time: Date.now() }))
    install(true, logo)
    await new Promise((resolve) => setImmediate(resolve))
  }
  await resume('/game/live/43')
  assert.deepEqual(messages, [])
  await resume('/game/live/42')
  assert.deepEqual(messages, [pgn])
  assert.equal(modal.childElementCount, 0)
  document.querySelector('button').click()
  await resume('/game/live/42')
  assert.equal(modal.childElementCount, 1)
  assert.deepEqual(messages, [pgn, pgn])
  assert.equal(sessionStorage.getItem('chess-desktop-review'), null)
})

test('Lichess import submits PGN once and respects analysis availability', (t) => {
  for (const disabled of [false, true]) {
    const window = page(
      t,
      'https://lichess.org/paste',
      '<form method="post" class="import" action="/import"><textarea name="pgn"></textarea><input type="checkbox" name="analyse"></form>',
    )
    const submit = window.eval(`(${source('import.js')})`)
    const form = window.document.querySelector('form')
    const analysis = form.querySelector('input')
    analysis.disabled = disabled
    let count = 0
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      count++
    })
    assert.equal(submit(pgn), true)
    assert.equal(form.querySelector('textarea').value, pgn)
    assert.equal(analysis.checked, !disabled)
    assert.equal(count, 1)
    form.method = 'get'
    assert.equal(submit(pgn), false)
    form.method = 'post'
    form.action = 'https://example.org/import'
    assert.equal(submit(pgn), false)
    assert.equal(count, 1)
  }
})

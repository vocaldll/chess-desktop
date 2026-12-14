import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const source = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8')
const logo = source('lichess.svg')
const pgn = '[Event "Test"]\n[Result "1-0"]\n\n1. e4 e5 1-0'

function page(t, url, html) {
  const { window } = new JSDOM(html, { url, runScripts: 'outside-only' })
  window.ResizeObserver = class {
    constructor(resize) {
      this.resize = resize
    }
    observe(target) {
      window.resizeReview = (inlineSize, blockSize) =>
        this.resize([{ target, borderBoxSize: [{ inlineSize, blockSize }] }])
    }
    unobserve() {}
    disconnect() {}
  }
  t.after(() => window.close())
  return window
}

test('review follows dynamic game and history links and ignores external links', async (t) => {
  const window = page(
    t,
    'https://www.chess.com/game/live/42',
    `
    <a class="cc-button-component_x" style="border-radius: 5px" aria-label="Game Review" href="/analysis/game/live/42?tab=review">Game Review</a>
    <div style="pointer-events: none">
      <a class="game-accuracy-review-button" href="https://example.org/analysis/game/live/44">Other</a>
    </div>`,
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
  window.resizeReview(300, 44)
  assert.equal(buttons()[0].style.width, '300px')
  assert.equal(buttons()[0].style.height, '44px')
  assert.equal(buttons()[0].style.borderRadius, '5px')
  window.resizeReview(220, 36)
  assert.equal(buttons()[0].style.width, '220px')
  assert.equal(buttons()[0].style.height, '36px')
  const history = document.querySelector('.game-accuracy-review-button')
  history.href = '/analysis/game/daily/45?tab=review'
  await Promise.resolve()
  assert.equal(buttons().length, 2)
  assert.equal(buttons()[1].textContent.trim(), 'Lichess')
  assert.equal(window.getComputedStyle(buttons()[1]).pointerEvents, 'auto')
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
  const resume = window.eval(`(${source('export.js')})`)
  const messages = []
  window.ipc = { postMessage: (value) => messages.push(value) }
  const { document } = window
  const modal = document.querySelector('#share-modal')
  document.querySelector('button').onclick = () => {
    modal.innerHTML = '<dialog open><div></div><button aria-label="Close"></button></dialog>'
    modal.querySelector('div').setAttribute('pgn', pgn)
    modal.querySelector('button').onclick = () => modal.replaceChildren()
  }
  await resume('43')
  assert.deepEqual(messages, [])
  await resume('42')
  assert.deepEqual(messages, [pgn])
  assert.equal(modal.childElementCount, 0)
  document.querySelector('button').click()
  await resume('42')
  assert.equal(modal.childElementCount, 1)
  assert.deepEqual(messages, [pgn, pgn])
})

test('Lichess import submits PGN once and respects analysis availability', async (t) => {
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
    if (disabled) form.enctype = 'multipart/form-data'
    const messages = []
    const requests = []
    window.ipc = { postMessage: (value) => messages.push(value) }
    window.fetch = async (url, options) => {
      requests.push({ url, ...options })
      return { ok: true, url: 'https://lichess.org/AbCd1234' }
    }
    await submit(pgn)
    assert.deepEqual(messages, ['https://lichess.org/AbCd1234'])
    assert.equal(requests[0].url, 'https://lichess.org/import')
    assert.equal(requests[0].method, 'POST')
    assert.equal(requests[0].body.get('pgn'), pgn)
    assert.equal(requests[0].body.has('analyse'), !disabled)
    form.method = 'get'
    await submit(pgn)
    form.method = 'post'
    form.action = 'https://example.org/import'
    await submit(pgn)
    assert.equal(requests.length, 1)
    assert.deepEqual(messages.slice(1), ['', ''])
  }
})

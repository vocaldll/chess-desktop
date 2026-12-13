import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const script = readFileSync(new URL('../src/visibility.js', import.meta.url), 'utf8')

function page(t, url, html) {
  const { window } = new JSDOM(html, { url, runScripts: 'outside-only' })
  t.after(() => window.close())
  const find = (selector) => window.document.querySelector(selector)
  return {
    apply: window.eval(`(${script})`),
    find,
    style: (selector) => window.getComputedStyle(find(selector)),
  }
}

test('Chess.com masks the other seat, chat author and ratings, and restores game messages', async (t) => {
  const { apply, find, style } = page(
    t,
    'https://www.chess.com/game/live/42',
    `
    <nav><a href="/member/me">Me</a></nav>
    <div class="player-top"><img class="cc-avatar-img"><b data-test-element="user-tagline-username">Rival</b><span class="cc-user-rating-white">(1800)</span></div>
    <div class="player-bottom"><b data-test-element="user-tagline-username">ME</b><span class="rating-score-component">1700</span></div>
    <div class="resizable-chat-area-component"><div class="chat-message-component"><a class="user-username-component">Rival:</a></div></div>
    <div class="game-start-message-component"><a class="user-username">Rival</a> (1800) vs. <a class="user-username">Me</a> (1700) (10 min) win +8 / draw +0 / lose -8</div>`,
  )
  const start = find('.game-start-message-component')
  const original = start.textContent
  apply(false, false, true)
  assert.equal(style('.player-top b').fontSize, '0px')
  assert.notEqual(style('.player-bottom b').fontSize, '0px')
  assert.equal(style('.cc-avatar-img').visibility, 'hidden')
  assert.equal(style('.user-username-component').fontSize, '0px')
  assert.equal(start.textContent, 'Rival vs. Me (1700) (10 min)')
  find('.player-top b').textContent = 'me'
  find('.player-bottom b').textContent = 'Other'
  await Promise.resolve()
  assert.equal(style('.player-bottom b').fontSize, '0px')
  assert.notEqual(style('.user-username-component').fontSize, '0px')
  apply(true, true, false)
  assert.equal(style('.resizable-chat-area-component').display, 'none')
  assert.equal(style('.rating-score-component').visibility, 'hidden')
  assert.notEqual(style('.player-bottom b').fontSize, '0px')
  assert.equal(start.textContent, 'Rival vs. Me (10 min)')
  start.insertAdjacentHTML(
    'afterend',
    '<div class="game-over-message-component">Won! Your new Rapid rating is <strong>1710</strong> (+10).</div>',
  )
  await Promise.resolve()
  const end = find('.game-over-message-component')
  assert.equal(end.textContent.trim(), 'Won!')
  apply(false, false, false)
  assert.equal(start.textContent, original)
  assert.equal(end.textContent, 'Won! Your new Rapid rating is 1710 (+10).')
  assert.notEqual(style('.resizable-chat-area-component').display, 'none')
})

test('Lichess follows profile changes and leaves unrelated chatters visible', async (t) => {
  const { apply, find, style } = page(
    t,
    'https://lichess.org/abcdefgh',
    `
    <body data-user="me">
    <div class="ruser-top"><a class="user-link" href="/@/Me">Me</a><rating>1200</rating></div>
    <div class="ruser-bottom"><a class="user-link" href="/@/Other">Other</a><rating>1500</rating></div>
    <div class="game__meta"><a class="user-link" href="/@/Other">Other<span class="rating">1500</span></a></div>
    <div class="mchat"><a class="user-link" href="/@/Other">Other</a><a class="user-link" href="/@/Fan">Fan</a></div>`,
  )
  apply(false, false, true)
  assert.notEqual(style('.ruser-top a').fontSize, '0px')
  assert.equal(style('.ruser-bottom rating').display, 'none')
  assert.equal(style('.game__meta a').fontSize, '0px')
  assert.equal(style('.mchat a').fontSize, '0px')
  assert.notEqual(style('.mchat a:last-child').fontSize, '0px')
  find('.ruser-top a').href = '/@/Other'
  find('.ruser-bottom a').href = '/@/Me'
  await Promise.resolve()
  assert.equal(style('.ruser-top a').fontSize, '0px')
  assert.notEqual(style('.ruser-bottom a').fontSize, '0px')
  delete find('body').dataset.user
  await Promise.resolve()
  assert.equal(style('.ruser-bottom a').fontSize, '0px')
  assert.notEqual(style('.mchat a').fontSize, '0px')
  apply(true, true, false)
  assert.equal(style('.mchat').display, 'none')
  assert.equal(style('.game__meta .rating').visibility, 'hidden')
  assert.equal(style('.ruser-top rating').visibility, 'hidden')
  assert.equal(find('[data-cd-name]'), null)
})

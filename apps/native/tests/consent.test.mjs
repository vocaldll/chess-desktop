import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const script = readFileSync(new URL('../src/consent.js', import.meta.url), 'utf8')

function banner(t) {
  const { window } = new JSDOM('<script src="https://cdn.cookielaw.org/consent.js"></script>', {
    url: 'https://www.chess.com/',
    runScripts: 'outside-only',
  })
  t.after(() => window.close())
  return window
}

test('rejects optional cookies once when OneTrust finishes loading', (t) => {
  const window = banner(t)
  let retry
  window.setTimeout = (fn) => {
    retry = fn
  }
  window.eval(script)
  let rejected = 0
  window.OneTrust = { RejectAll: () => rejected++ }
  retry()
  window.eval(script)
  assert.equal(rejected, 1)
})

test('respects a previous cookie choice', (t) => {
  const window = banner(t)
  window.document.cookie = 'OptanonAlertBoxClosed=1'
  window.OneTrust = { RejectAll: () => assert.fail('overwrote a saved choice') }
  window.eval(script)
})

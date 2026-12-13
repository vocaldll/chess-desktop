import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const script = readFileSync(new URL('../src/notice.js', import.meta.url), 'utf8')

function page(t) {
  const { window } = new JSDOM('<body></body>', {
    url: 'https://lichess.org/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  })
  t.after(() => window.close())
  const timers = []
  window.setTimeout = (run, delay) => timers.push({ run, delay }) - 1
  window.clearTimeout = (id) => {
    if (timers[id]) timers[id].run = () => {}
  }
  const host = () => window.document.getElementById('chess-desktop-notice')
  return {
    show: window.eval(`(${script})`),
    host,
    text: () => host()?.shadowRoot.querySelector('div').textContent,
    keys: () => [...host().shadowRoot.querySelectorAll('kbd')].map((key) => key.textContent),
    timers,
  }
}

const mute = {
  icon: 'sound-off',
  title: 'Sound off',
  keys: ['Ctrl+M'],
  action: 'unmute',
  duration: 4000,
  zoom: 1.25,
}

test('shows the title with every key that undoes the change', (t) => {
  const { show, host, text, keys } = page(t)
  show({
    ...mute,
    icon: 'fullscreen',
    title: "You're in full screen",
    keys: ['Esc', 'F11'],
    action: 'exit',
  })
  assert.equal(text(), "You're in full screenPressEscorF11to exit")
  assert.deepEqual(keys(), ['Esc', 'F11'])
  assert.equal(host().getAttribute('role'), 'status')
})

test('replaces the current toast, hides after its duration and ignores page zoom', (t) => {
  const { show, host, text, timers } = page(t)
  show(mute)
  show({ ...mute, icon: 'sound-on', title: 'Sound on', action: 'mute', duration: 1500 })
  assert.equal(host().ownerDocument.querySelectorAll('#chess-desktop-notice').length, 1)
  assert.equal(text(), 'Sound onPressCtrl+Mto mute')
  assert.equal(host().style.zoom, '0.8')

  const hide = timers.at(-1)
  assert.equal(hide.delay, 1500)
  hide.run()
  timers.at(-1).run()
  assert.equal(host(), null)
})

test('omits the hint when the shortcut is unbound and clears on request', (t) => {
  const { show, host, text } = page(t)
  show({ ...mute, keys: [] })
  assert.equal(text(), 'Sound off')
  show(null)
  assert.equal(host(), null)
})

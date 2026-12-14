import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const script = readFileSync(new URL('../src/arrows.js', import.meta.url), 'utf8')
const SVG = 'http://www.w3.org/2000/svg'

const chesscomBoard = '<wc-chess-board class="board"><svg class="arrows"></svg></wc-chess-board>'
const lichessBoard =
  '<cg-container><cg-board></cg-board><svg class="cg-shapes"><g></g></svg></cg-container>'

function page(t, url, html) {
  const { window } = new JSDOM(`<body>${html}</body>`, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  })
  t.after(() => window.close())
  const { document } = window
  const find = (selector) => document.querySelector(selector)
  for (const selector of ['wc-chess-board', 'svg.arrows', 'cg-board', 'svg.cg-shapes']) {
    const element = find(selector)
    if (element) setBounds(element)
  }
  return {
    window,
    document,
    find,
    apply: window.eval(`(${script})`),
    labels: () => [...document.querySelectorAll('[data-arrow-number]')],
    mouse: (type, init) =>
      find('wc-chess-board, cg-board').dispatchEvent(
        new window.MouseEvent(type, { bubbles: true, ...init }),
      ),
  }
}

function setBounds(element, left = 0, top = 0, size = 800) {
  element.getBoundingClientRect = () => ({ left, top, width: size, height: size })
}

function setMatrix(element, matrix = {}) {
  element.getScreenCTM = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, ...matrix })
}

function chesscomArrow({ document }, key, matrix) {
  const polygon = document.createElementNS(SVG, 'polygon')
  polygon.setAttribute('class', 'arrow')
  polygon.setAttribute('data-arrow', key)
  polygon.setAttribute(
    'points',
    '0 0, 0 21.875, 9.375 21.875, 9.375 23.75, 13.875 20.5, 9.375 17.25, 9.375 19.125, 2.75 19.125, 2.75 0',
  )
  setMatrix(polygon, matrix)
  return polygon
}

function lichessArrow({ document }, hash, x2, brush = 'g') {
  const group = document.createElementNS(SVG, 'g')
  const line = document.createElementNS(SVG, 'line')
  group.setAttribute('cgHash', hash)
  for (const [name, value] of Object.entries({ x1: 0, y1: 0, x2, y2: 0, 'stroke-width': 0.2 })) {
    line.setAttribute(name, String(value))
  }
  line.setAttribute('marker-end', `url(#arrowhead-${brush})`)
  setMatrix(line, { a: 100, d: 100 })
  group.append(line)
  return group
}

async function waitFor(check) {
  for (let attempt = 0; ; attempt++) {
    try {
      return check()
    } catch (error) {
      if (attempt > 50) throw error
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }
}

const text = (labels) => labels.map((label) => label.textContent)
const xs = (labels) => labels.map((label) => label.getAttribute('x'))

test('Chess.com labels sit in the rendered arrowhead once the right button is released', async (t) => {
  const site = page(t, 'https://www.chess.com/analysis', chesscomBoard)
  setBounds(site.find('wc-chess-board'), 100, 50)
  setBounds(site.find('svg.arrows'), 100, 50)
  site.apply(true)

  site.mouse('mousedown', { button: 2, buttons: 2, clientX: 790, clientY: 790 })
  site.find('svg.arrows').append(chesscomArrow(site, 'b1c3', { a: 2, d: 2, e: 100, f: 50 }))
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(site.labels().length, 0)

  site.mouse('mouseup', { button: 2, clientX: 5, clientY: 5 })
  const [label] = await waitFor(() => {
    const labels = site.labels()
    assert.equal(labels.length, 1)
    return labels
  })
  assert.ok(Math.abs(Number(label.getAttribute('x')) - 21.75) < 1e-8)
  assert.ok(Math.abs(Number(label.getAttribute('y')) - 41) < 1e-8)
  assert.equal(label.getAttribute('font-size'), '24')
})

test('numbering resumes when the right button is released outside the window', async (t) => {
  const site = page(t, 'https://www.chess.com/play', chesscomBoard)
  site.apply(true)
  site.mouse('mousedown', { button: 2, buttons: 2 })
  site.find('svg.arrows').append(chesscomArrow(site, 'a1a4'))
  site.mouse('mousemove', { buttons: 0 })
  await waitFor(() => assert.deepEqual(text(site.labels()), ['1']))
})

test('Chess.com arrows renumber when one is removed', async (t) => {
  const site = page(t, 'https://www.chess.com/play', chesscomBoard)
  const first = chesscomArrow(site, 'a1a4')
  site.find('svg.arrows').append(first, chesscomArrow(site, 'b1c3', { e: 100 }))
  site.apply(true)
  assert.deepEqual(text(site.labels()), ['1', '2'])

  first.remove()
  await waitFor(() => assert.deepEqual(text(site.labels()), ['1']))
  assert.deepEqual(xs(site.labels()), ['110.875'])
})

test('Lichess numbers user arrows only and keeps the order they were drawn in', async (t) => {
  const site = page(t, 'https://lichess.org/analysis', lichessBoard)
  const shapes = site.find('svg.cg-shapes > g')
  const first = lichessArrow(site, '800,800,1,a1,a2,green', 2)
  const second = lichessArrow(site, '800,800,1,b1,b2,green', 4)
  shapes.append(first, second, lichessArrow(site, '800,800,1,c1,c2,paleGreen', 6, 'pg'))
  site.apply(true)
  assert.deepEqual(text(site.labels()), ['1', '2'])
  assert.deepEqual(xs(site.labels()), ['179', '379'])

  first.setAttribute('cgHash', '760,760,2,a1,a2,green')
  second.setAttribute('cgHash', '760,760,2,b1,b2,green')
  shapes.prepend(second)
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.deepEqual(xs(site.labels()), ['179', '379'])

  first.remove()
  await waitFor(() => assert.deepEqual(text(site.labels()), ['1']))
  assert.deepEqual(xs(site.labels()), ['379'])
})

test('reapplying settings keeps the numbering and turning it off removes the labels', async (t) => {
  const site = page(t, 'https://lichess.org/analysis', lichessBoard)
  const shapes = site.find('svg.cg-shapes > g')
  shapes.append(lichessArrow(site, '800,800,1,e2,e4,green', 2))
  site.apply(true)
  shapes.prepend(lichessArrow(site, '800,800,1,g1,f3,green', 4))
  await waitFor(() => assert.deepEqual(xs(site.labels()), ['179', '379']))

  site.apply(true)
  assert.deepEqual(xs(site.labels()), ['179', '379'])

  site.apply(false)
  assert.equal(site.labels().length, 0)
  site.mouse('mousedown', { button: 2, buttons: 2 })
  site.mouse('mouseup', { button: 2 })
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(site.labels().length, 0)
})

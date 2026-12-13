function _numberArrows(enabled) {
  window.__chessDesktopArrows ??= numberedArrows()
  window.__chessDesktopArrows(enabled)

  function numberedArrows() {
    const svg = 'http://www.w3.org/2000/svg'
    const overlayAttribute = 'data-chess-desktop-numbered-arrows'
    const lichess = /(^|\.)lichess\.org$/.test(location.hostname)
    const layerSelector = lichess ? 'svg.cg-shapes' : 'svg.arrows'
    const readArrows = lichess ? lichessArrows : chesscomArrows
    let active = false
    let drawing = false
    let layer = null
    let layerObserver = null
    let resizeObserver = null
    let frame = 0
    let order = []

    function parsePoints(value) {
      const values = value
        .trim()
        .split(/[\s,]+/)
        .map(Number)
      if (values.some((value) => !Number.isFinite(value)) || values.length % 2 !== 0) return []
      const points = []
      for (let index = 0; index < values.length; index += 2) {
        points.push({ x: values[index], y: values[index + 1] })
      }
      return points
    }

    function chesscomArrows(layer) {
      return [...layer.querySelectorAll(':scope > polygon.arrow[data-arrow]')].flatMap(
        (polygon) => {
          const points = parsePoints(polygon.getAttribute('points') ?? '')
          const key = polygon.getAttribute('data-arrow')
          if (!key || points.length < 5) return []
          const tip = Math.floor(points.length / 2)
          const head = points.slice(tip - 1, tip + 2)
          const anchor = {
            x: (head[0].x + head[1].x + head[2].x) / 3,
            y: (head[0].y + head[1].y + head[2].y) / 3,
          }
          return [{ element: polygon, anchor, key }]
        },
      )
    }

    function lichessKey(hash) {
      const parts = hash?.split(',') ?? []
      const square = /^[a-h][1-8]$/
      const from = parts.findIndex(
        (part, index) => square.test(part) && square.test(parts[index + 1] ?? ''),
      )
      return from === -1 ? null : parts.slice(from, from + 3).join(',')
    }

    function lichessArrows(layer) {
      return [...layer.querySelectorAll(':scope > g > g[cgHash] line[marker-end]')]
        .filter((line) => /#arrowhead-(?:g|r|b|y)\)$/.test(line.getAttribute('marker-end') ?? ''))
        .flatMap((line) => {
          const group = line.parentElement
          const key = lichessKey(group?.getAttribute('cgHash') ?? group?.getAttribute('cghash'))
          const [x1, y1, x2, y2, width] = ['x1', 'y1', 'x2', 'y2', 'stroke-width'].map((name) =>
            Number(line.getAttribute(name)),
          )
          const length = Math.hypot(x2 - x1, y2 - y1)
          if (!key || ![x1, y1, x2, y2, width, length].every(Number.isFinite) || length === 0) {
            return []
          }
          // Distance from the line end back to the centroid of Lichess's arrowhead marker.
          const offset = width * 1.05
          const anchor = {
            x: x2 - ((x2 - x1) / length) * offset,
            y: y2 - ((y2 - y1) / length) * offset,
          }
          return [{ element: line, anchor, key }]
        })
    }

    function findBoard(layer) {
      return lichess
        ? (layer.parentElement?.querySelector('cg-board') ?? null)
        : layer.closest('wc-chess-board')
    }

    function onMouseDown(event) {
      if (event.button !== 2) return
      drawing = true
      document.addEventListener('mouseup', onMouseUp, true)
      document.addEventListener('mousemove', onMouseMove, true)
    }

    function onMouseUp(event) {
      if (event.button === 2) finishDrawing()
    }

    function onMouseMove(event) {
      if ((event.buttons & 2) === 0) finishDrawing()
    }

    function stopDrawing() {
      drawing = false
      document.removeEventListener('mouseup', onMouseUp, true)
      document.removeEventListener('mousemove', onMouseMove, true)
    }

    function finishDrawing() {
      stopDrawing()
      schedule(true)
    }

    function schedule(afterSiteRender = false) {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (afterSiteRender) frame = requestAnimationFrame(() => sync())
        else sync()
      })
    }

    function sync() {
      if (!active || drawing) return
      const current = [...document.querySelectorAll(layerSelector)].sort(
        (left, right) => right.getBoundingClientRect().width - left.getBoundingClientRect().width,
      )[0]
      const board = current && findBoard(current)
      if (!board) {
        removeOverlay()
        return
      }
      observe(current, board)
      render(board, ordered(readArrows(current)))
    }

    function ordered(arrows) {
      const byKey = new Map(arrows.map((arrow) => [arrow.key, arrow]))
      order = order.filter((key) => byKey.has(key))
      for (const arrow of arrows) {
        if (!order.includes(arrow.key)) order.push(arrow.key)
      }
      return order.map((key) => byKey.get(key))
    }

    function observe(current, board) {
      if (layer === current) return
      disconnect()
      layer = current
      layerObserver = new MutationObserver(() => {
        if (!drawing) schedule()
      })
      layerObserver.observe(layer, { childList: true, subtree: true, attributes: true })
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => schedule())
        resizeObserver.observe(board)
      }
    }

    function render(board, arrows) {
      removeOverlay()
      const bounds = board.getBoundingClientRect()
      if (arrows.length === 0 || bounds.width <= 0 || bounds.height <= 0) return
      const positions = arrows.flatMap(({ element, anchor }) => {
        const m = element.getScreenCTM()
        if (!m) return []
        return [
          {
            x: m.a * anchor.x + m.c * anchor.y + m.e - bounds.left,
            y: m.b * anchor.x + m.d * anchor.y + m.f - bounds.top,
          },
        ]
      })
      if (positions.length === 0) return
      const square = Math.min(bounds.width, bounds.height) / 8
      const overlay = document.createElementNS(svg, 'svg')
      overlay.setAttribute(overlayAttribute, '')
      overlay.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`)
      overlay.setAttribute('aria-hidden', 'true')
      overlay.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:5'
      for (const [index, position] of positions.entries()) {
        overlay.append(label(position, index + 1, square))
      }
      board.append(overlay)
    }

    function label(position, number, square) {
      const text = document.createElementNS(svg, 'text')
      const size = square * (number > 99 ? 0.14 : number > 9 ? 0.18 : 0.24)
      const attributes = {
        'data-arrow-number': number,
        x: position.x,
        y: position.y,
        fill: '#fff',
        'font-family': 'system-ui, sans-serif',
        'font-size': size,
        'font-weight': 800,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'paint-order': 'stroke',
        stroke: '#000',
        'stroke-width': size * 0.12,
        'stroke-linejoin': 'round',
      }
      for (const [name, value] of Object.entries(attributes)) text.setAttribute(name, String(value))
      text.textContent = String(number)
      return text
    }

    function disconnect() {
      layerObserver?.disconnect()
      resizeObserver?.disconnect()
      layerObserver = null
      resizeObserver = null
      layer = null
    }

    function removeOverlay() {
      document.querySelector(`[${overlayAttribute}]`)?.remove()
    }

    return (enabled) => {
      if (!enabled) {
        active = false
        document.removeEventListener('mousedown', onMouseDown, true)
        stopDrawing()
        cancelAnimationFrame(frame)
        order = []
        disconnect()
        removeOverlay()
        return
      }
      if (!active) {
        active = true
        document.addEventListener('mousedown', onMouseDown, true)
      }
      sync()
    }
  }
}

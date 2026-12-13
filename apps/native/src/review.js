function _installReview(enabled, logo) {
  window.__chessDesktopReview?.()
  if (!enabled || !document.head) return

  const selector =
    'a[class*="cc-button-component"][href*="/analysis/game/"][aria-label="Game Review"], a.game-accuracy-review-button[href*="/analysis/game/"]'
  const marker = 'data-cd-review'
  const pending = 'chess-desktop-review'
  const style = document.createElement('style')
  style.textContent = `
    button[data-cd-review] {
      appearance: none; display: flex; align-items: center; justify-content: center;
      gap: 8px; width: 100%; min-height: 42px; margin: 8px 0 0; padding: 8px 14px;
      border: 1px solid #ffffff30; border-radius: 9px; background: #232426;
      color: #f5f5f5; font: 600 15px/1.3 system-ui, sans-serif;
      cursor: pointer; transition: background-color 120ms, border-color 120ms;
    }
    button[data-cd-review] svg { width: 20px; height: 20px; flex: none; }
    button[data-cd-review="compact"] {
      display: inline-flex; width: auto; min-height: 28px; padding: 4px 9px;
      margin: 3px 0; gap: 5px; font-size: 12px; border-radius: 7px;
    }
    button[data-cd-review="compact"] svg { width: 15px; height: 15px; }
    button[data-cd-review]:hover { background: #343639; border-color: #ffffff60; }
    button[data-cd-review]:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    button[data-cd-review]:disabled { opacity: .7; cursor: progress; }
  `
  document.head.append(style)
  const icon = new DOMParser().parseFromString(logo, 'image/svg+xml').documentElement
  icon.setAttribute('aria-hidden', 'true')
  const actions = new Map()
  let busy = false
  let disposed = false

  function gamePath(url) {
    if (url.origin !== location.origin) return null
    const match = url.pathname.match(/^\/(?:analysis\/)?game\/([a-z-]+)\/(\d+)(?:\/|$)/)
    if (match) return `/game/${match[1]}/${match[2]}`
    const live = url.pathname.match(/^\/game\/(\d+)\/?$/)
    return live ? `/game/live/${live[1]}` : null
  }

  async function waitFor(query) {
    const until = Date.now() + 8000
    while (!disposed && Date.now() < until) {
      const node = document.querySelector(query)
      if (node) return node
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    return null
  }

  async function request(game, button) {
    if (busy || disposed) return
    busy = true
    if (button) {
      button.disabled = true
      button.setAttribute('aria-busy', 'true')
    }
    const modal = document.querySelector('#share-modal dialog[open]')
    let opened = false
    try {
      if (gamePath(location) !== game) {
        sessionStorage.setItem(pending, JSON.stringify({ game, time: Date.now() }))
        location.assign(game)
        return
      }
      if (!modal) {
        const share = await waitFor('button[aria-label="Share"]')
        if (!share || gamePath(location) !== game) throw new Error()
        share.click()
        opened = true
      }
      const exportNode = await waitFor('#share-modal [pgn]')
      const pgn = exportNode?.getAttribute('pgn')
      if (disposed || gamePath(location) !== game) return
      window.ipc.postMessage(pgn || '')
    } catch {
      if (!disposed) window.ipc.postMessage('')
    } finally {
      if (opened) document.querySelector('#share-modal button[aria-label="Close"]')?.click()
      if (button) {
        button.disabled = false
        button.removeAttribute('aria-busy')
      }
      busy = false
    }
  }

  function sync() {
    for (const [link, button] of actions) {
      if (!link.isConnected || !link.matches(selector) || !button.isConnected) {
        button.remove()
        actions.delete(link)
      }
    }
    for (const link of document.querySelectorAll(selector)) {
      let game
      try {
        game = gamePath(new URL(link.href))
      } catch {
        continue
      }
      const existing = actions.get(link)
      if (existing?.dataset.game === game) continue
      existing?.remove()
      actions.delete(link)
      if (!game) continue
      const compact = link.classList.contains('game-accuracy-review-button')
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute(marker, compact ? 'compact' : 'full')
      button.dataset.game = game
      button.setAttribute('aria-label', 'Review on Lichess')
      button.title = 'Import this game publicly on Lichess and request computer analysis'
      button.append(icon.cloneNode(true), compact ? 'Lichess' : 'Review on Lichess')
      button.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        if (event.isTrusted) request(game, button)
      })
      link.after(button)
      actions.set(link, button)
    }
  }

  const observer = new MutationObserver((changes) => {
    for (const { target, type, addedNodes, removedNodes } of changes) {
      if (target.closest('wc-chess-board')) continue
      if (
        type === 'attributes'
          ? actions.has(target) || target.matches(selector)
          : [...addedNodes, ...removedNodes].some(
              (node) =>
                node instanceof Element &&
                (node.matches(selector) ||
                  node.querySelector(selector) ||
                  node.hasAttribute(marker) ||
                  node.querySelector('[data-cd-review]')),
            )
      ) {
        sync()
        return
      }
    }
  })
  sync()
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributeFilter: ['href', 'aria-label'],
  })
  window.__chessDesktopReview = () => {
    disposed = true
    observer.disconnect()
    style.remove()
    for (const button of actions.values()) button.remove()
    delete window.__chessDesktopReview
  }

  const saved = sessionStorage.getItem(pending)
  if (saved) {
    sessionStorage.removeItem(pending)
    try {
      const { game, time } = JSON.parse(saved)
      if (game && game === gamePath(location) && Date.now() - time < 30000) request(game)
    } catch {}
  }
}

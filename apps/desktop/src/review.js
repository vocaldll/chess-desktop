function _installReview(enabled, logo, colors) {
  window.__chessDesktopReview?.()
  if (!enabled || !document.head) return

  const selector =
    'a[class*="cc-button-component"][href*="/analysis/game/"][aria-label="Game Review"], a.game-accuracy-review-button[href*="/analysis/game/"]'
  const marker = 'data-cd-review'
  const style = document.createElement('style')
  style.textContent = `
    button[data-cd-review] {
      ${colors}
      appearance: none; box-sizing: border-box; display: flex; align-items: center;
      justify-content: center; gap: .45em; margin: 8px 0 0; padding: 0;
      max-width: 100%; white-space: nowrap; border: 1px solid var(--border-strong);
      background: var(--control);
      color: var(--foreground); cursor: pointer; transition: background-color 120ms;
    }
    button[data-cd-review] svg { width: 1.15em; height: 1.15em; flex: none; }
    button[data-cd-review="compact"] {
      /* The history cell disables pointer events so clicks reach the row link. */
      pointer-events: auto;
      display: inline-flex; min-height: 28px; padding: 4px 9px;
      margin: 3px 0; font: 600 12px/1.3 system-ui, sans-serif; border-radius: 4px;
    }
    button[data-cd-review]:hover { background: var(--control-hover); }
    button[data-cd-review]:active { background: var(--control-active); }
    button[data-cd-review]:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
    button[data-cd-review]:disabled { opacity: .7; cursor: progress; }
  `
  document.head.append(style)
  const icon = new DOMParser().parseFromString(logo, 'image/svg+xml').documentElement
  icon.setAttribute('aria-hidden', 'true')
  const actions = new Map()
  const sizes = new ResizeObserver((entries) => {
    for (const { target, borderBoxSize } of entries) {
      const button = actions.get(target)
      if (!button) continue
      const style = getComputedStyle(target)
      const { inlineSize, blockSize } = borderBoxSize[0]
      Object.assign(button.style, {
        width: `${inlineSize}px`,
        height: `${blockSize}px`,
        marginInline: style.marginInline,
        borderRadius: style.borderRadius,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
      })
      button.lastChild.data = 'Review on Lichess'
      if (button.scrollWidth > button.clientWidth) button.lastChild.data = 'Lichess'
    }
  })

  function gamePath(url) {
    if (url.origin !== location.origin) return null
    const match = url.pathname.match(/^\/(?:analysis\/)?game\/([a-z-]+)\/(\d+)(?:\/|$)/)
    if (match) return `/game/${match[1]}/${match[2]}`
    const live = url.pathname.match(/^\/game\/(\d+)\/?$/)
    return live ? `/game/live/${live[1]}` : null
  }

  function sync() {
    for (const [link, button] of actions) {
      if (!link.isConnected || !link.matches(selector) || !button.isConnected) {
        sizes.unobserve(link)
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
      if (existing) sizes.unobserve(link)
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
      link.after(button)
      actions.set(link, button)
      if (!compact) sizes.observe(link, { box: 'border-box' })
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
    observer.disconnect()
    sizes.disconnect()
    style.remove()
    for (const button of actions.values()) button.remove()
    delete window.__chessDesktopReview
  }
}

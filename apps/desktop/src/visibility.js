function _applyVisibility(hideChat, hideRatings, hideOpponent) {
  window.__chessDesktopVisibility?.()
  if (!document.head || !(hideChat || hideRatings || hideOpponent)) return

  const lichess = /(^|\.)lichess\.org$/.test(location.hostname)
  const username = '[data-test-element="user-tagline-username"]'
  const messages =
    '.game-start-message-component, .game-over-message-component, .game-rate-sport-message-component'
  const nav =
    '#nav-user-dropdown a[href*="/member/"], .nav-user-username, nav a[href*="/member/"], header a[href*="/member/"]'
  const author = '.chat-message-component .user-username-component'
  const style = document.createElement('style')
  if (hideChat) {
    style.textContent +=
      '.resizable-chat-area-component, [data-tab="GameViewTab.Chat"], .mchat { display: none !important; }'
  }
  if (hideRatings) {
    style.textContent +=
      '[class*="cc-user-rating"], .rating-score-component, .game-over-stat-card-rating, .ruser-top rating, .ruser-bottom rating, .game__meta a.user-link .rating, .crosstable a.user-link .rating { visibility: hidden !important; }'
  }
  if (hideOpponent) {
    style.textContent += `
      [data-cd-opponent] :is(.connection-component, .cc-user-title-component, .cc-country-flag-component,
        .flair-rpc-component, .cc-user-badge-component, .utitle, .uflair, icon.line,
        [class*="cc-user-rating"], .rating-score-component, rating, .rating),
      .user-tagline-chat-component:has([data-cd-name]) .user-tagline-chat-flair,
      [data-cd-name] > * { display: none !important; }
      [data-cd-opponent] .cc-avatar-img { visibility: hidden !important; }
      [data-cd-opponent] .cc-avatar-component { background: #7774 !important; }
      [data-cd-name] { font-size: 0 !important; pointer-events: none !important; }
      [data-cd-name]::after { content: 'Opponent'; font-size: 14px; }
      .chat-message-component [data-cd-name]::after { content: 'Opponent:'; }
    `
  }
  document.head.append(style)

  const normalize = (value) => (value || '').trim().toLowerCase()
  function profile(link) {
    const path = link?.getAttribute('href')?.split(lichess ? '/@/' : '/member/')[1]
    if (!path) return normalize(link?.textContent)
    try {
      return normalize(decodeURIComponent(path.split(/[/?#]/)[0]))
    } catch {
      return ''
    }
  }

  function markPlayers() {
    const self = lichess
      ? normalize(document.body?.dataset.user)
      : normalize(window.chesscom?.user?.username) || profile(document.querySelector(nav))
    const seats = ['top', 'bottom'].map((side) => {
      const seat = document.querySelector((lichess ? '.ruser-' : '.player-') + side)
      const label = seat?.querySelector(lichess ? 'a.user-link' : username)
      return { seat, label, name: lichess ? profile(label) : normalize(label?.textContent) }
    })
    // When spectating or signed out, neither seat can safely be assumed to be ours.
    const seated = self && seats.filter(({ name }) => name === self).length === 1
    let opponent = ''
    for (const { seat, label, name } of seats) {
      const hidden = !seated || name !== self
      seat?.toggleAttribute('data-cd-opponent', hidden)
      label?.toggleAttribute('data-cd-name', hidden)
      if (hidden && seated) opponent = name
    }
    if (lichess) {
      for (const link of document.querySelectorAll(
        '.game__meta a.user-link, .crosstable a.user-link',
      )) {
        link.toggleAttribute('data-cd-name', !self || profile(link) !== self)
      }
      for (const link of document.querySelectorAll('.mchat a.user-link')) {
        link.toggleAttribute('data-cd-name', Boolean(opponent) && profile(link) === opponent)
      }
    } else {
      for (const link of document.querySelectorAll(author)) {
        const name = normalize(link.textContent).replace(/:$/, '')
        link.toggleAttribute('data-cd-name', Boolean(opponent) && name === opponent)
      }
      for (const message of document.querySelectorAll(messages)) {
        for (const link of message.querySelectorAll('a.user-username')) {
          link.toggleAttribute('data-cd-name', !seated || profile(link) !== self)
        }
      }
    }
  }

  // Game messages mix ratings and ordinary text in the same text nodes.
  const edits = new WeakMap()
  function original(node) {
    const edit = edits.get(node)
    return edit && node.nodeValue === edit.rendered ? edit.source : node.nodeValue
  }

  function redactMessages(restore) {
    for (const message of document.querySelectorAll(messages)) {
      const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const source = original(node)
        let rendered = source
        if (!restore) {
          rendered = rendered.replace(
            /\s*win\s+[+-]?\d+\s*\/\s*draw\s+[+-]?\d+\s*\/\s*lose\s+[+-]?\d+/gi,
            '',
          )
          if (hideRatings) {
            rendered = rendered.replace(/\s*\(\d{2,4}\??\)/g, '')
            if (message.matches('.game-over-message-component')) {
              const previous = node.parentElement.previousSibling
              if (
                node.parentElement.matches('strong') &&
                previous &&
                /Your new .*? rating is\s*$/i.test(original(previous))
              ) {
                rendered = ''
              }
              rendered = rendered
                .replace(/Your new .*? rating is\s*/gi, '')
                .replace(/^\s*\([+-]\d+\)\.?/, '')
            }
          } else if (node.previousSibling?.hasAttribute?.('data-cd-name')) {
            rendered = rendered.replace(/^\s*\(\d{2,4}\??\)/, '')
          }
        }
        if (rendered !== node.nodeValue) {
          edits.set(node, { source, rendered })
          node.nodeValue = rendered
        }
      }
    }
  }

  const watch = lichess ? 'a.user-link' : [username, nav, author, messages].join(', ')
  function relevant({ target, type, attributeName, oldValue, addedNodes, removedNodes }) {
    const element = target.nodeType === Node.TEXT_NODE ? target.parentElement : target
    if (!element || element.closest('wc-chess-board, cg-board')) return false
    if (attributeName === 'data-user') return element === document.body
    if (attributeName === 'class') {
      return /(?:^|\s)(?:player|ruser)-(?:top|bottom)(?:\s|$)/.test(
        `${oldValue} ${element.className}`,
      )
    }
    if (element.closest(watch)) return true
    return (
      type === 'childList' &&
      [...addedNodes, ...removedNodes].some(
        (node) => node instanceof Element && (node.matches(watch) || node.querySelector(watch)),
      )
    )
  }
  function update() {
    if (hideOpponent) markPlayers()
    if (!lichess) redactMessages(false)
  }
  const observer = new MutationObserver((changes) => {
    if (changes.some(relevant)) update()
  })
  if (hideOpponent || (hideRatings && !lichess)) {
    update()
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['class', 'data-user', 'href'],
      attributeOldValue: true,
    })
  }
  window.__chessDesktopVisibility = () => {
    observer.disconnect()
    style.remove()
    for (const node of document.querySelectorAll('[data-cd-name], [data-cd-opponent]')) {
      node.removeAttribute('data-cd-name')
      node.removeAttribute('data-cd-opponent')
    }
    if (!lichess && (hideOpponent || hideRatings)) redactMessages(true)
    delete window.__chessDesktopVisibility
  }
}

;(() => {
  const has = (selector) => Boolean(document.querySelector(selector))
  const lichess = location.hostname === 'lichess.org' || location.hostname.endsWith('.lichess.org')
  if (lichess) {
    if (
      has(`
      [class*="resign"], [class*="takeback"], [class*="draw-yes"],
      [title*="resign" i], [title*="abort" i], [title*="takeback" i], [title*="offer draw" i],
      [aria-label*="resign" i], [aria-label*="abort" i], [aria-label*="takeback" i]
    `)
    )
      return 'playing'
    if (!has('cg-board, .cg-wrap, .round__app, .rcontrols')) return 'unknown'
    const result = document.querySelector('.result-wrap .result, .status .result')
    if (result && !result.textContent.trim()) return 'aborted'
    if (has('[class*="copy-me"], [class*="rematch"]')) return 'finished'
  } else {
    if (
      has(`
      [aria-label="Resign" i], [aria-label="Abort" i], [aria-label="Draw" i],
      [aria-label="Undo" i], [aria-label="Takeback" i],
      [class*="resign-button"], [class*="draw-button"], [class*="abort-button"]
    `)
    )
      return 'playing'
    if (
      !has(
        'wc-chess-board, #board-layout-chessboard, [class*="board-layout"], [class*="chessboard"]',
      )
    )
      return 'unknown'
  }
  return 'spectating'
})()

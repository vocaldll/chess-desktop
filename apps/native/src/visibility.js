function _applyVisibility(hideChat, hideRatings) {
  const id = 'chess-desktop-visibility'
  document.getElementById(id)?.remove()
  if (!document.head || !(hideChat || hideRatings)) return

  const style = document.createElement('style')
  style.id = id
  if (hideChat) {
    style.textContent +=
      '.resizable-chat-area-component, [data-tab="GameViewTab.Chat"], .mchat { display: none !important; }'
  }
  if (hideRatings) {
    style.textContent +=
      '[class*="cc-user-rating"], .rating-score-component, .game-over-stat-card-rating, .ruser-top rating, .ruser-bottom rating, .game__meta a.user-link .rating, .crosstable a.user-link .rating { visibility: hidden !important; }'
  }
  document.head.append(style)
}

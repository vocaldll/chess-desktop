;(() => {
  const id = 'chess-desktop-hide-chat'
  if (!document.head || document.getElementById(id)) return

  const style = document.createElement('style')
  style.id = id
  style.textContent = `
    .resizable-chat-area-component, [data-tab="GameViewTab.Chat"], .mchat {
      display: none !important;
    }
  `
  document.head.append(style)
})()

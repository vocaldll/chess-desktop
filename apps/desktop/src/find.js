function _showFind(colors) {
  const existing = document.querySelector('[data-chess-desktop-find]')
  if (existing?.shadowRoot) {
    existing.shadowRoot.querySelector('input').select()
    return
  }

  const host = document.createElement('div')
  host.dataset.chessDesktopFind = ''
  host.style.cssText = 'all:initial;position:fixed;top:10px;right:16px;z-index:2147483647'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
    <style>
      :host { ${colors} }
      form { display:flex; align-items:center; gap:4px; background:var(--surface); border:1px solid var(--border-strong);
        color:var(--foreground); padding:6px; border-radius:9px; font:13px system-ui; box-shadow:0 3px 14px #0005 }
      input,button { background:var(--control); color:inherit; border:0; border-radius:5px; padding:6px }
      button { cursor:pointer; min-width:28px }
      input:invalid { outline:1px solid var(--error-foreground) }
    </style>
    <form>
      <input placeholder="Find on page" aria-label="Find on page" autocomplete="off">
      <button type="button" aria-label="Previous match">↑</button>
      <button type="submit" aria-label="Next match">↓</button>
      <button type="button" aria-label="Close">×</button>
    </form>`
  const field = root.querySelector('input')
  const [previous, , close] = root.querySelectorAll('button')
  const search = (backwards) => {
    if (!field.value) return
    const found = window.find(field.value, false, backwards, true)
    field.setCustomValidity(found ? '' : 'No matches')
    field.focus()
  }
  root.querySelector('form').onsubmit = (event) => {
    event.preventDefault()
    search(false)
  }
  previous.onclick = () => search(true)
  close.onclick = () => host.remove()
  field.oninput = () => field.setCustomValidity('')
  host.onkeydown = (event) => {
    event.stopPropagation()
    if (event.key === 'Escape') host.remove()
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault()
      search(true)
    }
  }
  document.body.append(host)
  field.focus()
}

function _showNotice(notice, colors) {
  const ID = 'chess-desktop-notice'
  const FADE = 200
  const SVG = 'http://www.w3.org/2000/svg'
  const ICONS = {
    'sound-on': [
      'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
      'M16 9a5 5 0 0 1 0 6',
      'M19.364 18.364a9 9 0 0 0 0-12.728',
    ],
    'sound-off': [
      'M16 9a5 5 0 0 1 .95 2.293',
      'M19.364 5.636a9 9 0 0 1 1.889 9.96',
      'm2 2 20 20',
      'm7 7-.587.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298V11',
      'M9.828 4.172A.686.686 0 0 1 11 4.657v.686',
    ],
    pin: [
      'M12 17v5',
      'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
    ],
    'pin-off': [
      'M12 17v5',
      'M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89',
      'm2 2 20 20',
      'M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11',
    ],
    'site-switch': ['M8 3 4 7l4 4', 'M4 7h16', 'm16 21 4-4-4-4', 'M20 17H4'],
    fullscreen: [
      'M8 3H5a2 2 0 0 0-2 2v3',
      'M21 8V5a2 2 0 0 0-2-2h-3',
      'M3 16v3a2 2 0 0 0 2 2h3',
      'M16 21h3a2 2 0 0 0 2-2v-3',
    ],
    review: ['M21 12a9 9 0 1 1-9-9'],
    download: ['M12 15V3', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5'],
    alert: [
      'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3',
      'M12 9v4',
      'M12 17h.01',
    ],
  }
  const CSS = `
    :host { ${colors} }
    :host { all: initial; position: fixed; top: 16px; left: 50%; z-index: 2147483647;
      transform: translate(-50%, -10px); opacity: 0; pointer-events: none;
      transition: opacity ${FADE}ms ease, transform ${FADE}ms ease }
    :host(.visible) { opacity: 1; transform: translate(-50%, 0); pointer-events: auto }
    @media (prefers-reduced-motion: reduce) {
      :host, :host(.visible) { transform: translate(-50%, 0); transition: opacity ${FADE}ms ease }
    }
    div { display: flex; align-items: center; gap: 12px; padding: 10px 16px; white-space: nowrap;
      border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--foreground);
      box-shadow: 0 8px 28px #0009; font: 13px/18px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
      cursor: default; user-select: none }
    span { display: flex; align-items: center; gap: 8px }
    strong { max-width: 60vw; overflow: hidden; text-overflow: ellipsis; font-weight: 600 }
    small { display: flex; align-items: center; gap: 4px; font-size: 13px; color: var(--muted) }
    kbd { display: flex; align-items: center; min-width: 22px; height: 20px; padding: 0 6px;
      justify-content: center; box-sizing: border-box; border: 1px solid var(--border-strong); border-radius: 5px;
      background: var(--field); color: var(--foreground); font: 11px/1 ui-monospace, Consolas, monospace }
    @media (prefers-reduced-motion: no-preference) {
      .review { animation: spin 900ms linear infinite }
      @keyframes spin { to { transform: rotate(360deg) } }
    }
    svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8;
      stroke-linecap: round; stroke-linejoin: round }`

  const previous = document.getElementById(ID)
  if (previous) {
    clearTimeout(previous.chessDesktopTimer)
    previous.remove()
  }
  if (!notice) return

  const element = (tag, ...children) => {
    const node = document.createElement(tag)
    node.append(...children)
    return node
  }
  const icon = document.createElementNS(SVG, 'svg')
  if (notice.icon === 'review') icon.classList.add('review')
  icon.setAttribute('viewBox', '0 0 24 24')
  for (const d of ICONS[notice.icon] ?? []) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', d)
    icon.append(path)
  }
  const pill = element('div', element('span', icon, element('strong', notice.title)))
  if (notice.keys.length > 0) {
    const hint = element('small', 'Press')
    notice.keys.forEach((key, index) => {
      if (index > 0) hint.append('or')
      hint.append(element('kbd', key))
    })
    hint.append(`to ${notice.action}`)
    pill.append(hint)
  }

  const host = document.createElement('div')
  host.id = ID
  host.setAttribute('role', 'status')
  // Page zoom would otherwise scale the toast with the site.
  host.style.zoom = String(1 / notice.zoom)
  const root = host.attachShadow({ mode: 'open' })
  if ('adoptedStyleSheets' in root && typeof CSSStyleSheet === 'function') {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(CSS)
    root.adoptedStyleSheets = [sheet]
  } else {
    root.append(element('style', CSS))
  }
  root.append(pill)
  const parent = document.body ?? document.documentElement
  parent.append(host)

  const hide = () => {
    clearTimeout(host.chessDesktopTimer)
    host.classList.remove('visible')
    host.chessDesktopTimer = setTimeout(() => host.remove(), FADE)
  }
  pill.addEventListener('click', hide)
  requestAnimationFrame(() => host.classList.add('visible'))
  host.chessDesktopTimer = setTimeout(hide, notice.duration)
}

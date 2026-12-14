function _installLinks(domain, prefix) {
  if (window !== window.top) return
  const post = window.ipc.postMessage.bind(window.ipc)
  const follow = (event) => {
    if (!event.isTrusted || event.defaultPrevented || event.button > 1) return
    const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement)
    if (!link?.href || link.hasAttribute('download')) return
    const url = new URL(link.href)
    if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) return
    const sameSite = url.hostname === domain || url.hostname.endsWith(`.${domain}`)
    if (sameSite && link.target !== '_blank' && event.button !== 1) return
    event.preventDefault()
    post(prefix + url.href)
  }
  window.addEventListener('click', follow)
  window.addEventListener('auxclick', follow)
}

;(() => {
  if (window !== window.top || window.__chessDesktopConsent) return
  if (!document.querySelector('script[src*="cookielaw.org"]')) return
  window.__chessDesktopConsent = true
  const deadline = Date.now() + 15000
  const reject = () => {
    if (document.cookie.split(';').some((item) => item.trim().startsWith('OptanonAlertBoxClosed=')))
      return
    if (typeof window.OneTrust?.RejectAll === 'function') {
      window.OneTrust.RejectAll()
    } else if (Date.now() < deadline) {
      setTimeout(reject, 250)
    }
  }
  reject()
})()

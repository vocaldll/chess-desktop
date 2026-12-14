async function _exportGame(game) {
  const current = () =>
    location.pathname.match(/^\/(?:analysis\/)?game\/(?:[a-z-]+\/)?(\d+)\/?$/)?.[1] === game
  if (!current()) return

  async function waitFor(query) {
    const until = Date.now() + 8000
    while (current() && Date.now() < until) {
      const node = document.querySelector(query)
      if (node) return node
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error()
  }

  let opened = false
  try {
    if (!document.querySelector('#share-modal dialog[open]')) {
      const share = await waitFor('button[aria-label="Share"]:enabled')
      share.click()
      opened = true
    }
    const node = await waitFor('#share-modal [pgn]:not([pgn=""])')
    if (current()) window.ipc.postMessage(node.getAttribute('pgn'))
  } catch {
    if (current()) window.ipc.postMessage('')
  } finally {
    if (opened) document.querySelector('#share-modal button[aria-label="Close"]')?.click()
  }
}

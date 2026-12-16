export async function readCurrentGamePgn(): Promise<string | null> {
  function waitForElement<T extends Element>(selector: string): Promise<T | null> {
    const existing = document.querySelector<T>(selector)
    if (existing) {
      return Promise.resolve(existing)
    }

    return new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        const element = document.querySelector<T>(selector)
        if (!element) {
          return
        }

        clearTimeout(timeout)
        observer.disconnect()
        resolve(element)
      })
      const timeout = setTimeout(() => {
        observer.disconnect()
        resolve(null)
      }, 8_000)

      observer.observe(document.documentElement, { childList: true, subtree: true })
    })
  }

  const existingModal = document.querySelector('#share-modal dialog[open]')
  const shareButton = await waitForElement<HTMLButtonElement>(
    'button:enabled:has([data-glyph="graph-nodes-share"])',
  )
  if (!shareButton) {
    return null
  }

  if (!existingModal) {
    shareButton.click()
  }

  const pgnElement = await waitForElement<HTMLElement>('#share-modal [pgn]:not([pgn=""])')
  const pgn = pgnElement?.getAttribute('pgn') ?? null

  if (!existingModal) {
    document
      .querySelector<HTMLButtonElement>('#share-modal button:has([data-glyph="mark-cross"])')
      ?.click()
  }

  return pgn
}

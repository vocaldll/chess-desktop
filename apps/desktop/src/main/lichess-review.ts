import type { WebContents } from 'electron'
import type { SiteId } from '../shared/sites'
import { slateTheme } from '../shared/theme'
import { InsertedCss } from './inserted-css'
import { getSiteAdapter } from './site-adapters'

const { colors, radii, fontSizes, fontWeights } = slateTheme

const REVIEW_BUTTON_CSS = `
  button[data-chess-desktop-review-on-lichess] {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.45em;
    max-width: 100%;
    margin: 8px 0 0;
    padding: 0;
    border: 1px solid ${colors.borderStrong};
    background: ${colors.control};
    color: ${colors.text};
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 120ms;
  }

  button[data-chess-desktop-review-on-lichess] svg {
    width: 1.15em;
    height: 1.15em;
    flex: none;
  }

  button[data-chess-desktop-review-on-lichess="compact"] {
    /* The history cell disables pointer events so clicks reach the row link. */
    pointer-events: auto;
    display: inline-flex;
    min-height: 28px;
    margin: 3px 0;
    padding: 4px 9px;
    border-radius: ${radii.sm};
    font: ${fontWeights.semibold} ${fontSizes.sm}/1.3 system-ui, sans-serif;
  }

  button[data-chess-desktop-review-on-lichess]:hover {
    background: ${colors.controlHover};
  }

  button[data-chess-desktop-review-on-lichess]:active {
    background: ${colors.controlActive};
  }

  button[data-chess-desktop-review-on-lichess]:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  button[data-chess-desktop-review-on-lichess]:disabled {
    opacity: 0.7;
    cursor: progress;
  }
`

const LICHESS_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50"><path fill="currentColor" stroke="currentColor" stroke-linejoin="round" d="M38.956.5c-3.53.418-6.452.902-9.286 2.984C5.534 1.786-.692 18.533.68 29.364 3.493 50.214 31.918 55.785 41.329 41.7c-7.444 7.696-19.276 8.752-28.323 3.084S-.506 27.392 4.683 17.567C9.873 7.742 18.996 4.535 29.03 6.405c2.43-1.418 5.225-3.22 7.655-3.187l-1.694 4.86 12.752 21.37c-.439 5.654-5.459 6.112-5.459 6.112-.574-1.47-1.634-2.942-4.842-6.036-3.207-3.094-17.465-10.177-15.788-16.207-2.001 6.967 10.311 14.152 14.04 17.663 3.73 3.51 5.426 6.04 5.795 6.756 0 0 9.392-2.504 7.838-8.927L37.4 7.171z"/></svg>'

interface ReviewButtonState {
  destroy(): void
}

type ReviewWindow = Window & {
  __chessDesktopLichessReview?: ReviewButtonState
}

export function installReviewButtons(logo: string): void {
  const marker = 'data-chess-desktop-review-on-lichess'
  const selector =
    'a[class*="cc-button-component"][href*="/analysis/game/"][aria-label="Game Review"], a.game-accuracy-review-button[href*="/analysis/game/"]'
  const stateWindow = window as ReviewWindow

  stateWindow.__chessDesktopLichessReview?.destroy()

  const icon = new DOMParser().parseFromString(logo, 'image/svg+xml').documentElement
  icon.setAttribute('aria-hidden', 'true')
  const actions = new Map<HTMLAnchorElement, HTMLButtonElement>()
  let frame = 0

  // Full buttons take the size and type of the Game Review button they sit under.
  const sizes = new ResizeObserver((entries) => {
    for (const { target, borderBoxSize } of entries) {
      const button = actions.get(target as HTMLAnchorElement)
      const box = borderBoxSize[0]
      if (!button || !box) continue
      const style = getComputedStyle(target)
      Object.assign(button.style, {
        width: `${box.inlineSize}px`,
        height: `${box.blockSize}px`,
        marginInline: style.marginInline,
        borderRadius: style.borderRadius,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
      })
      const label = button.lastChild as Text
      label.data = 'Review on Lichess'
      if (button.scrollWidth > button.clientWidth) label.data = 'Lichess'
    }
  })

  const gameUrl = (link: HTMLAnchorElement): string | null => {
    let reviewUrl: URL
    try {
      reviewUrl = new URL(link.href, location.href)
    } catch {
      return null
    }

    const match = reviewUrl.pathname.match(/^\/analysis\/game\/([a-z-]+)\/(\d+)/)
    if (!match) {
      return null
    }

    reviewUrl.pathname = `/game/${match[1]}/${match[2]}`
    reviewUrl.search = ''
    reviewUrl.hash = ''
    return reviewUrl.toString()
  }

  const addButtons = (): void => {
    frame = 0

    for (const [link, button] of actions) {
      if (!link.isConnected || !link.matches(selector) || !button.isConnected) {
        sizes.unobserve(link)
        button.remove()
        actions.delete(link)
      }
    }

    for (const link of document.querySelectorAll<HTMLAnchorElement>(selector)) {
      const game = gameUrl(link)
      const existing = actions.get(link)
      if (existing?.getAttribute('data-chess-desktop-game-url') === game) {
        continue
      }

      if (existing) {
        sizes.unobserve(link)
        existing.remove()
        actions.delete(link)
      }

      if (!game) {
        continue
      }

      const compact = link.classList.contains('game-accuracy-review-button')
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute(marker, compact ? 'compact' : 'full')
      button.setAttribute('data-chess-desktop-game-url', game)
      button.setAttribute('aria-label', 'Review on Lichess')
      button.title = 'Import this game publicly on Lichess and request computer analysis'
      button.append(icon.cloneNode(true), compact ? 'Lichess' : 'Review on Lichess')
      link.after(button)
      actions.set(link, button)
      if (!compact) sizes.observe(link, { box: 'border-box' })
    }
  }

  const schedule = (): void => {
    if (frame) {
      return
    }

    frame = requestAnimationFrame(addButtons)
  }

  const containsReviewLink = (node: Node): boolean => {
    if (!(node instanceof Element)) {
      return false
    }

    return node.matches(selector) || Boolean(node.querySelector(selector))
  }

  const containsReviewButton = (node: Node): boolean => {
    return (
      node instanceof Element &&
      (node.hasAttribute(marker) || Boolean(node.querySelector(`[${marker}]`)))
    )
  }

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.target instanceof Element && mutation.target.closest('wc-chess-board')) {
        continue
      }

      if (
        mutation.type === 'attributes'
          ? actions.has(mutation.target as HTMLAnchorElement) ||
            (mutation.target instanceof Element && mutation.target.matches(selector))
          : [...mutation.addedNodes].some(containsReviewLink) ||
            [...mutation.removedNodes].some(
              (node) => containsReviewLink(node) || containsReviewButton(node),
            )
      ) {
        schedule()
        break
      }
    }
  })
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributeFilter: ['href', 'aria-label'],
  })

  stateWindow.__chessDesktopLichessReview = {
    destroy: () => {
      observer.disconnect()
      sizes.disconnect()
      cancelAnimationFrame(frame)
      for (const button of actions.values()) {
        button.remove()
      }
      delete stateWindow.__chessDesktopLichessReview
    },
  }

  addButtons()
}

export function removeReviewButtons(): void {
  const stateWindow = window as ReviewWindow
  stateWindow.__chessDesktopLichessReview?.destroy()
  document.querySelectorAll('[data-chess-desktop-review-on-lichess]').forEach((button) => {
    button.remove()
  })
}

const styles = new InsertedCss()
const appliedSettings = new WeakMap<WebContents, { siteId: SiteId; enabled: boolean }>()

export function applyReviewOnLichess(
  contents: WebContents | null,
  siteId: SiteId,
  enabled: boolean,
  refresh = false,
): void {
  if (!contents || contents.isDestroyed()) {
    return
  }

  const applied = appliedSettings.get(contents)
  if (!refresh && applied?.siteId === siteId && applied.enabled === enabled) {
    return
  }

  appliedSettings.set(contents, { siteId, enabled })

  const styleVersion = styles.start(contents)

  if (!enabled || !getSiteAdapter(siteId).capabilities.reviewOnLichess) {
    contents.executeJavaScript(`(${removeReviewButtons.toString()})()`).catch(() => null)
    return
  }

  styles.insert(contents, styleVersion, REVIEW_BUTTON_CSS)

  contents
    .executeJavaScript(`(${installReviewButtons.toString()})(${JSON.stringify(LICHESS_LOGO)})`)
    .catch(() => null)
}

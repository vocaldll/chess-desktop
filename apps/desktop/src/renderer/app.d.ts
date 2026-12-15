/// <reference types="vite/client" />

import type { DesktopApi } from '../preload/index'

declare global {
  interface Window {
    api: DesktopApi
  }

  interface Element {
    setHTML(
      html: string,
      options?: { sanitizer?: { removeElements?: string[]; removeAttributes?: string[] } },
    ): void
  }

  namespace svelteHTML {
    interface IntrinsicElements {
      webview: {
        src?: string
        partition?: string
        allowpopups?: boolean
        useragent?: string
        class?: string
      }
    }
  }
}

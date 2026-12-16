import { tick } from 'svelte'
import { type SignInProvider, type SiteId, signInProvider } from '$shared/sites'
import type { SiteWebviewElement } from './webview-element'

class Browser {
  element = $state<SiteWebviewElement | null>(null)
  url = $state('')
  canGoBack = $state(false)
  canGoForward = $state(false)
  isLoading = $state(false)
  signIn = $state<SignInProvider | null>(null)
  clearing = $state<SiteId | null>(null)

  // Effect cleanups still see the old value of `element`, so a site being left checks this instead.
  #attached: SiteWebviewElement | null = null

  async clearData(siteId: SiteId): Promise<void> {
    this.clearing = siteId
    try {
      // An open page could save its data again, so it has to close first.
      await tick()
      await window.api.webview.clearData(siteId)
    } finally {
      this.clearing = null
    }
  }

  enterSite(url: string): void {
    this.url = url
    this.canGoBack = false
    this.canGoForward = false
    this.isLoading = false
  }

  attach(element: SiteWebviewElement): void {
    this.#attached = element
    this.element = element
  }

  detach(element?: SiteWebviewElement): void {
    if (!element || this.#attached === element) {
      this.#attached = null
      this.element = null
    }
  }

  syncHistory(): void {
    const element = this.element
    if (!element) {
      return
    }

    const current = element.getURL()
    if (current) {
      this.url = current
    }

    this.canGoBack = element.canGoBack()
    this.canGoForward = element.canGoForward()
  }

  back(): void {
    this.element?.goBack()
  }

  forward(): void {
    this.element?.goForward()
  }

  reload(): void {
    this.element?.reload()
  }

  navigate(url: string): void {
    const provider = signInProvider(url)
    if (provider) {
      this.signIn = provider
      return
    }
    this.element?.loadURL(url).catch(() => undefined)
  }
}

export const browser = new Browser()

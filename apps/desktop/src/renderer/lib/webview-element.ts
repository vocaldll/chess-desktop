export interface GuestIpcMessageEvent extends Event {
  channel: string
  args: unknown[]
}

export interface FailedLoadEvent extends Event {
  errorCode: number
  errorDescription: string
  isMainFrame: boolean
}

export interface FoundInPageEvent extends Event {
  result: {
    requestId: number
    activeMatchOrdinal: number
    matches: number
    finalUpdate: boolean
  }
}

export interface SiteWebviewElement extends HTMLElement {
  src: string
  goBack(): void
  goForward(): void
  reload(): void
  isLoading(): boolean
  stop(): void
  canGoBack(): boolean
  canGoForward(): boolean
  getURL(): string
  loadURL(url: string): Promise<void>
  send(channel: string, ...args: unknown[]): void
  findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }): number
  stopFindInPage(action: 'clearSelection' | 'keepSelection' | 'activateSelection'): void
}

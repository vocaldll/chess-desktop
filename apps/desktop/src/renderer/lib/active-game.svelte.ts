import { tick } from 'svelte'
import { SITES, type SiteId, type SiteLink, signInProvider } from '$shared/sites'
import { browser } from './browser.svelte'
import { notices } from './notices.svelte'
import { settings } from './settings.svelte'

class ActiveGame {
  playing = $state(false)
  retainedSites = $state<SiteId[]>([])
  #opening: SiteLink | null = null

  connect(): () => void {
    let stateVersion = 0
    const stopPlaying = window.api.activeGame.onPlayingChange((playing) => {
      stateVersion += 1
      this.playing = playing
    })

    void window.api.activeGame.isPlaying().then((playing) => {
      if (stateVersion === 0) {
        this.playing = playing
      }
    })

    return stopPlaying
  }

  async switchTo(siteId: SiteId): Promise<void> {
    const current = settings.current.activeSite
    if (current === siteId || settings.current.singleSite) {
      return
    }

    if (this.playing && !settings.current.keepSitesLoaded) {
      this.reportGame(current)
      return
    }

    const previousRetained = this.retainedSites
    this.retainedSites = settings.current.keepSitesLoaded
      ? [...new Set([...previousRetained, current])]
      : []

    try {
      await settings.set('activeSite', siteId)
    } catch (error) {
      this.retainedSites = previousRetained
      throw error
    }
  }

  async open(siteId: SiteId, url: string): Promise<void> {
    const loaded = settings.current.activeSite === siteId || this.retainedSites.includes(siteId)
    // The browser explains sign-in pages that only work outside the app instead of loading them.
    const startsOnUrl = !loaded && !signInProvider(url)
    this.#opening = startsOnUrl ? { siteId, url } : null
    try {
      await this.switchTo(siteId)
      await tick()
    } finally {
      this.#opening = null
    }
    if (!startsOnUrl && settings.current.activeSite === siteId) browser.navigate(url)
  }

  reportGame(siteId: SiteId): void {
    notices.report('error', `Finish your ${SITES[siteId].name} game first`)
  }

  openingUrl(siteId: SiteId): string | null {
    return this.#opening?.siteId === siteId ? this.#opening.url : null
  }
}

export const activeGame = new ActiveGame()

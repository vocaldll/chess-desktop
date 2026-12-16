import { tick } from 'svelte'
import { activeGame } from './active-game.svelte'
import { browser } from './browser.svelte'
import { notices } from './notices.svelte'
import { settings } from './settings.svelte'

class LichessReview {
  ready = $state<string | null>(null)
  openingUrl: string | null = null

  async import(source: string): Promise<string | null> {
    try {
      const url = await window.api.reviewOnLichess.start(source)
      notices.clear('review')
      return url
    } catch (error) {
      if (settings.current.singleSite) return null
      this.fail(
        error instanceof Error && error.message.endsWith('Lichess import timed out')
          ? 'Lichess import timed out. Try again.'
          : "Couldn't import this game to Lichess. Try again.",
      )
      return null
    }
  }

  async present(url: string): Promise<void> {
    const canOpen =
      settings.current.activeSite === 'chesscom' && (await window.api.webview.canUnload('lichess'))
    if (settings.current.singleSite) return
    if (canOpen) {
      await this.open(url)
      return
    }

    this.ready = url
    if (activeGame.playing) {
      notices.show({
        source: 'review',
        icon: 'ready',
        title: 'Lichess review ready. You can open it after your game.',
        keys: [],
        action: '',
      })
    }
  }

  async open(url: string): Promise<void> {
    const loaded =
      settings.current.activeSite === 'lichess' || activeGame.retainedSites.includes('lichess')
    this.ready = null
    this.openingUrl = url
    try {
      await activeGame.switchTo('lichess')
      await tick()
    } finally {
      this.openingUrl = null
    }
    if (loaded && settings.current.activeSite === 'lichess') browser.navigate(url)
  }

  fail(title: string): void {
    notices.show({ source: 'review', icon: 'error', title, keys: [], action: '' })
  }
}

export const lichessReview = new LichessReview()

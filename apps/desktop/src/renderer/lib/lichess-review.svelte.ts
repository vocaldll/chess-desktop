import { activeGame } from './active-game.svelte'
import { notices } from './notices.svelte'
import { settings } from './settings.svelte'

class LichessReview {
  ready = $state<string | null>(null)
  attempt = 0

  async import(source: string, attempt: number): Promise<string | null> {
    if (attempt !== this.attempt) return null
    try {
      const url = await window.api.reviewOnLichess.start(source)
      if (attempt !== this.attempt) return null
      notices.clear('review')
      return url
    } catch (error) {
      if (settings.current.singleSite || attempt !== this.attempt) return null
      const reason = error instanceof Error ? error.message : ''
      this.fail(
        reason.endsWith('Lichess import timed out')
          ? 'Lichess import timed out. Try again.'
          : reason.endsWith('Lichess import limit reached')
            ? 'Too many Lichess imports. Try again in a minute.'
            : "Couldn't import this game to Lichess. Try again.",
      )
      return null
    }
  }

  async present(url: string): Promise<void> {
    const { attempt } = this
    const canOpen =
      settings.current.activeSite === 'chesscom' &&
      (settings.current.keepSitesLoaded || !activeGame.playing) &&
      (await window.api.webview.canUnload('lichess'))
    if (settings.current.singleSite || attempt !== this.attempt) return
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
    this.ready = null
    await activeGame.open('lichess', url)
  }

  // A review belongs to the accounts it was started with, so it can't continue on another one.
  cancel(): void {
    this.attempt += 1
    this.ready = null
    notices.clear('review')
  }

  fail(title: string): void {
    notices.show({ source: 'review', icon: 'error', title, keys: [], action: '' })
  }
}

export const lichessReview = new LichessReview()

<script lang="ts">
  import { tick, untrack } from 'svelte'
  import {
    isHistoryGame,
    isReviewPgn,
    REVIEW_ON_LICHESS_CHANNEL,
    REVIEW_ON_LICHESS_FAILED_CHANNEL,
    REVIEW_ON_LICHESS_FINISHED_CHANNEL,
    REVIEW_ON_LICHESS_STARTED_CHANNEL,
  } from '$shared/lichess-review'
  import { SITES, type SiteId } from '$shared/sites'
  import { activeGame } from './active-game.svelte'
  import { browser } from './browser.svelte'
  import { notices } from './notices.svelte'
  import type { GuestIpcMessageEvent, SiteWebviewElement } from './webview-element'

  let { siteId, active }: { siteId: SiteId; active: boolean } = $props()
  let ready = false
  let element = $state<HTMLElement | null>(null)

  const site = $derived(SITES[siteId])
  const resumeUrl = $derived(browser.rememberedUrl(siteId))

  $effect(() => {
    const frame = element
    if (!frame) return
    const markReady = () => { ready = true }
    frame.addEventListener('dom-ready', markReady, { once: true })
    return () => frame.removeEventListener('dom-ready', markReady)
  })

  $effect(() => {
    if (!element || !active) {
      return
    }

    const webview = element as unknown as SiteWebviewElement
    browser.enterSite(siteId)
    browser.attach(webview)

    const sync = () => browser.syncHistory(siteId)
    if (ready) {
      untrack(sync)
      browser.isLoading = webview.isLoading()
    }

    const reviewNotice = (icon: 'review' | 'review-error', title: string) => {
      notices.show({ source: 'review', icon, title, keys: [], action: '' })
    }
    const reviewError = (title: string) => reviewNotice('review-error', title)
    const onGuestMessage = (event: Event) => {
      const message = event as GuestIpcMessageEvent
      const payload = message.args[0]

      if (siteId !== 'chesscom') {
        return
      }

      if (message.channel === REVIEW_ON_LICHESS_STARTED_CHANNEL) {
        reviewNotice('review', 'Preparing Lichess review…')
        return
      }

      if (message.channel === REVIEW_ON_LICHESS_FAILED_CHANNEL) {
        reviewError("Couldn't read this game from Chess.com. Try again.")
        return
      }

      if (message.channel !== REVIEW_ON_LICHESS_CHANNEL || (!isReviewPgn(payload) && !isHistoryGame(payload))) {
        return
      }

      void (async () => {
        try {
          const url = await window.api.reviewOnLichess.start(payload)
          notices.clear('review')
          if (!webview.isConnected) return
          webview.send(REVIEW_ON_LICHESS_FINISHED_CHANNEL)
          if (!active) return
          const loaded = activeGame.retainedSites.includes('lichess')
          browser.setRememberedUrl('lichess', url)
          await activeGame.switchTo('lichess')
          if (loaded) {
            await tick()
            browser.navigate(url)
          }
        } catch (error) {
          notices.clear('review')
          if (webview.isConnected) {
            reviewError(error instanceof Error && error.message.endsWith('Lichess import timed out')
              ? 'Lichess import timed out. Try again.'
              : "Couldn't import this game to Lichess. Try again.")
            webview.send(REVIEW_ON_LICHESS_FAILED_CHANNEL)
          }
        }
      })()
    }

    const events = ['dom-ready', 'did-navigate', 'did-navigate-in-page']
    for (const event of events) {
      webview.addEventListener(event, sync)
    }
    webview.addEventListener('ipc-message', onGuestMessage)

    return () => {
      for (const event of events) {
        webview.removeEventListener(event, sync)
      }
      webview.removeEventListener('ipc-message', onGuestMessage)
      browser.detach(webview)
    }
  })
</script>

<webview
  bind:this={element}
  class="frame"
  class:active
  src={resumeUrl}
  partition={site.partition}
  allowpopups
></webview>

<style>
  .frame {
    position: absolute;
    inset: 0;
    visibility: hidden;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .frame.active {
    visibility: visible;
    pointer-events: auto;
  }
</style>

<script lang="ts">
  import { untrack } from 'svelte'
  import {
    isHistoryGame,
    isReviewPgn,
    REVIEW_ON_LICHESS_CHANNEL,
    REVIEW_ON_LICHESS_FAILED_CHANNEL,
    REVIEW_ON_LICHESS_FINISHED_CHANNEL,
    REVIEW_ON_LICHESS_STARTED_CHANNEL,
  } from '$shared/lichess-review'
  import { SITES, type SiteId } from '$shared/sites'
  import { browser } from './browser.svelte'
  import { lichessReview } from './lichess-review.svelte'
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

    const events = ['dom-ready', 'did-navigate', 'did-navigate-in-page']
    for (const event of events) {
      webview.addEventListener(event, sync)
    }

    return () => {
      for (const event of events) {
        webview.removeEventListener(event, sync)
      }
      browser.detach(webview)
    }
  })

  $effect(() => {
    if (!element || siteId !== 'chesscom') return

    const webview = element as unknown as SiteWebviewElement
    let reading = false

    const readFailed = () => {
      reading = false
      lichessReview.fail("Couldn't read this game from Chess.com. Try again.")
    }
    const onPageGone = () => {
      if (reading) readFailed()
    }
    const onGuestMessage = async (event: Event) => {
      const { channel, args: [payload] } = event as GuestIpcMessageEvent

      if (channel === REVIEW_ON_LICHESS_STARTED_CHANNEL) {
        reading = true
        notices.show({ source: 'review', icon: 'review', title: 'Preparing Lichess review…', keys: [], action: '' })
      } else if (channel === REVIEW_ON_LICHESS_FAILED_CHANNEL) {
        readFailed()
      } else if (channel === REVIEW_ON_LICHESS_CHANNEL && (isReviewPgn(payload) || isHistoryGame(payload))) {
        reading = false
        const url = await lichessReview.import(payload)
        if (webview.isConnected) {
          webview.send(url ? REVIEW_ON_LICHESS_FINISHED_CHANNEL : REVIEW_ON_LICHESS_FAILED_CHANNEL)
        }
        if (url) await lichessReview.present(url)
      }
    }

    webview.addEventListener('ipc-message', onGuestMessage)
    webview.addEventListener('did-navigate', onPageGone)

    return () => {
      webview.removeEventListener('ipc-message', onGuestMessage)
      webview.removeEventListener('did-navigate', onPageGone)
      onPageGone()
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

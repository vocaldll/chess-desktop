<script lang="ts">
  import { tick, untrack } from 'svelte'
  import {
    chesscomGameKey,
    isReviewPgn,
    REVIEW_ON_LICHESS_CHANNEL,
    REVIEW_ON_LICHESS_CONTINUE_CHANNEL,
    REVIEW_ON_LICHESS_FAILED_CHANNEL,
    REVIEW_ON_LICHESS_NAVIGATE_CHANNEL
  } from '$shared/lichess-review'
  import { isSiteURL, SITES, type SiteId } from '$shared/sites'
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
    let pendingReviewGame = ''
    browser.enterSite(siteId)
    browser.attach(webview)

    const sync = () => browser.syncHistory(siteId)
    if (ready) {
      untrack(sync)
      browser.isLoading = webview.isLoading()
    }

    const reviewError = (title: string) => {
      notices.show({ source: 'review-error', icon: 'review-error', title, keys: [], action: '' })
    }
    const onDomReady = () => {
      sync()

      const currentGame = chesscomGameKey(webview.getURL())
      if (!pendingReviewGame || !currentGame) {
        return
      }

      if (currentGame === pendingReviewGame) {
        pendingReviewGame = ''
        webview.send(REVIEW_ON_LICHESS_CONTINUE_CHANNEL)
      } else {
        pendingReviewGame = ''
      }
    }
    const onGuestMessage = (event: Event) => {
      const message = event as GuestIpcMessageEvent
      const payload = message.args[0]

      if (siteId !== 'chesscom') {
        return
      }

      if (message.channel === REVIEW_ON_LICHESS_FAILED_CHANNEL) {
        reviewError("Couldn't read this game from Chess.com. Try again.")
        return
      }

      if (message.channel === REVIEW_ON_LICHESS_NAVIGATE_CHANNEL) {
        const game = typeof payload === 'string' ? chesscomGameKey(payload) : null
        if (!game || typeof payload !== 'string' || !isSiteURL('chesscom', payload)) {
          return
        }

        pendingReviewGame = game
        void webview.loadURL(payload).catch(() => {
          pendingReviewGame = ''
          if (webview.isConnected) {
            reviewError("Couldn't open this game on Chess.com. Try again.")
            webview.send(REVIEW_ON_LICHESS_FAILED_CHANNEL)
          }
        })
        return
      }

      if (message.channel !== REVIEW_ON_LICHESS_CHANNEL || !isReviewPgn(payload)) {
        return
      }

      void (async () => {
        try {
          const url = await window.api.reviewOnLichess.start(payload)
          const loaded = activeGame.retainedSites.includes('lichess')
          browser.setRememberedUrl('lichess', url)
          await activeGame.switchTo('lichess')
          if (loaded) {
            await tick()
            browser.navigate(url)
          }
        } catch (error) {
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
    webview.addEventListener('dom-ready', onDomReady)
    for (const event of events.slice(1)) {
      webview.addEventListener(event, sync)
    }
    webview.addEventListener('ipc-message', onGuestMessage)

    return () => {
      webview.removeEventListener('dom-ready', onDomReady)
      for (const event of events.slice(1)) {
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

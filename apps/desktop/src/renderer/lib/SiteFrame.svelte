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
  import { canReviewOnLichess } from '$shared/settings'
  import { SITES, type SiteId } from '$shared/sites'
  import { activeGame } from './active-game.svelte'
  import { browser } from './browser.svelte'
  import { lichessReview } from './lichess-review.svelte'
  import { notices } from './notices.svelte'
  import OffTheBoard from './OffTheBoard.svelte'
  import { settings } from './settings.svelte'
  import type { FailedLoadEvent, GuestIpcMessageEvent, SiteWebviewElement } from './webview-element'

  const ABORTED_BY_USER = -3
  // A new connection often drops its first requests while it is still being set up.
  const RECONNECT_DELAY = 2_000

  interface Problem {
    title: string
    description: string
    action: string
    code?: string
  }

  interface Props {
    siteId: SiteId
    partition: string
    active: boolean
  }

  let { siteId, partition, active }: Props = $props()
  let ready = false
  let element = $state<HTMLElement | null>(null)
  let problem = $state<Problem | null>(null)

  const site = $derived(SITES[siteId])
  const unreachable = $derived(problem?.code !== undefined)
  const reviewEnabled = $derived(canReviewOnLichess(settings.current))
  const openingUrl = untrack(() => activeGame.openingUrl(siteId) ?? site.startUrl)

  $effect(() => {
    const frame = element
    if (!frame) return
    const markReady = () => { ready = true }
    frame.addEventListener('dom-ready', markReady, { once: true })
    return () => frame.removeEventListener('dom-ready', markReady)
  })

  $effect(() => {
    const frame = element
    if (!frame) return

    const onLoadStart = () => {
      problem = null
    }
    const onLoadFailed = (event: Event) => {
      const { errorCode, errorDescription, isMainFrame } = event as FailedLoadEvent
      if (!isMainFrame || errorCode === ABORTED_BY_USER) return
      problem = {
        title: `Can't reach ${site.name}`,
        description: 'Check your internet connection and try again.',
        action: 'Try again',
        code: errorDescription,
      }
    }
    const onCrashed = () => {
      problem = {
        title: `${site.name} stopped working`,
        description: 'The page closed unexpectedly. Reload it to continue.',
        action: 'Reload',
      }
    }

    frame.addEventListener('did-start-loading', onLoadStart)
    frame.addEventListener('did-fail-load', onLoadFailed)
    frame.addEventListener('render-process-gone', onCrashed)

    return () => {
      frame.removeEventListener('did-start-loading', onLoadStart)
      frame.removeEventListener('did-fail-load', onLoadFailed)
      frame.removeEventListener('render-process-gone', onCrashed)
    }
  })

  $effect(() => {
    if (!element || !unreachable) return

    const webview = element as unknown as SiteWebviewElement
    let timer: ReturnType<typeof setTimeout> | undefined
    const retry = () => {
      clearTimeout(timer)
      timer = setTimeout(() => webview.reload(), RECONNECT_DELAY)
    }
    window.addEventListener('online', retry)

    return () => {
      window.removeEventListener('online', retry)
      clearTimeout(timer)
    }
  })

  $effect(() => {
    if (!element || !active) {
      return
    }

    const webview = element as unknown as SiteWebviewElement
    browser.enterSite(openingUrl)
    browser.attach(webview)

    const sync = () => browser.syncHistory()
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
    if (!element || siteId !== 'chesscom' || !reviewEnabled) return

    const webview = element as unknown as SiteWebviewElement
    let reading = false
    let { attempt } = lichessReview

    const readFailed = () => {
      reading = false
      if (attempt !== lichessReview.attempt) return
      lichessReview.fail("Couldn't read this game from Chess.com. Try again.")
    }
    const onPageGone = () => {
      if (reading && reviewEnabled) readFailed()
    }
    const onGuestMessage = async (event: Event) => {
      const { channel, args: [payload] } = event as GuestIpcMessageEvent

      if (channel === REVIEW_ON_LICHESS_STARTED_CHANNEL) {
        reading = true
        attempt = lichessReview.attempt
        notices.show({ source: 'review', icon: 'review', title: 'Preparing Lichess review…', keys: [], action: '' })
      } else if (channel === REVIEW_ON_LICHESS_FAILED_CHANNEL) {
        readFailed()
      } else if (channel === REVIEW_ON_LICHESS_CHANNEL && (isReviewPgn(payload) || isHistoryGame(payload))) {
        reading = false
        const url = await lichessReview.import(payload, attempt)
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
  class="frame {active && !problem ? 'active' : ''}"
  src={openingUrl}
  {partition}
  allowpopups
></webview>

{#if active && problem}
  <div class="error">
    <div>
      <OffTheBoard {siteId} />
      <h2>{problem.title}</h2>
      <p>{problem.description}</p>
      <button type="button" class="button" onclick={() => browser.reload()}>{problem.action}</button>
      {#if problem.code}
        <small>{problem.code}</small>
      {/if}
    </div>
  </div>
{/if}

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

  .error {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    isolation: isolate;
    padding: var(--cd-space-6);
    overflow: hidden;
    text-align: center;
  }

  h2 {
    margin: 0 0 var(--cd-space-2);
    font-size: var(--cd-font-size-xl);
  }

  p {
    margin: 0 0 var(--cd-space-5);
    color: var(--cd-text-muted);
    line-height: 1.5;
  }

  small {
    display: block;
    margin-top: var(--cd-space-5);
    color: var(--cd-text-subtle);
    font-size: var(--cd-font-size-xs);
    user-select: text;
  }
</style>

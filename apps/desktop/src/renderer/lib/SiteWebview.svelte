<script lang="ts">
  import { activePartition } from '$shared/accounts'
  import { canReviewOnLichess } from '$shared/settings'
  import { accounts } from './accounts.svelte'
  import { activeGame } from './active-game.svelte'
  import { browser } from './browser.svelte'
  import FindBar from './FindBar.svelte'
  import { lichessReview } from './lichess-review.svelte'
  import { notices } from './notices.svelte'
  import { onboarding } from './onboarding.svelte'
  import { overlays } from './overlays.svelte'
  import SiteFrame from './SiteFrame.svelte'
  import { settings } from './settings.svelte'

  const activeSite = $derived(onboarding.displayedSite)
  const mountedSites = $derived(
    settings.enabledSites.filter((siteId) =>
      siteId !== accounts.clearing &&
      (siteId === activeSite || siteId === settings.current.activeSite || activeGame.retainedSites.includes(siteId))
    )
  )

  $effect(() => {
    if (settings.current.singleSite || !settings.current.keepSitesLoaded) activeGame.retainedSites = []
  })

  $effect(() => {
    if (!canReviewOnLichess(settings.current)) {
      lichessReview.ready = null
      notices.clear('review')
    }
    if (settings.current.singleSite) notices.clear('site-switch')
  })

  $effect(() => {
    const unsubscribers = [
      window.api.webview.onLoadStart(() => {
        browser.isLoading = true
      }),
      window.api.webview.onLoadStop(() => {
        browser.isLoading = false
        browser.syncHistory()
      })
    ]

    return () => {
      for (const unsubscribe of unsubscribers) {
        unsubscribe()
      }
    }
  })
</script>

<div class="content" hidden={onboarding.pickingSite} inert={overlays.open}>
  {#each mountedSites as siteId (activePartition(settings.current.accounts, siteId))}
    <SiteFrame
      {siteId}
      partition={activePartition(settings.current.accounts, siteId)}
      active={siteId === activeSite}
    />
  {/each}

  <FindBar />
</div>

<style>
  .content {
    position: relative;
    flex: 1;
    min-height: 0;
  }
</style>

<script lang="ts">
  import { SITE_ORDER } from '$shared/sites'
  import { activeGame } from './active-game.svelte'
  import { browser } from './browser.svelte'
  import FindBar from './FindBar.svelte'
  import { onboarding } from './onboarding.svelte'
  import { overlays } from './overlays.svelte'
  import SiteFrame from './SiteFrame.svelte'
  import { settings } from './settings.svelte'

  const activeSite = $derived(onboarding.displayedSite)
  const mountedSites = $derived(
    SITE_ORDER.filter((siteId) =>
      siteId !== browser.clearing &&
      (siteId === activeSite || siteId === settings.current.activeSite || activeGame.retainedSites.includes(siteId))
    )
  )

  $effect(() => {
    if (!settings.current.keepSitesLoaded) activeGame.retainedSites = []
  })

  $effect(() => {
    const unsubscribers = [
      window.api.webview.onLoadStart(() => {
        browser.isLoading = true
      }),
      window.api.webview.onLoadStop(() => {
        browser.isLoading = false
        browser.syncHistory(activeSite)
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
  {#each mountedSites as siteId (siteId)}
    <SiteFrame {siteId} active={siteId === activeSite} />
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

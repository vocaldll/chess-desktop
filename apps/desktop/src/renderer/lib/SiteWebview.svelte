<script lang="ts">
  import { SITE_ORDER, SITES } from '$shared/sites'
  import { activeGame } from './active-game.svelte'
  import { browser } from './browser.svelte'
  import FindBar from './FindBar.svelte'
  import { onboarding } from './onboarding.svelte'
  import { overlays } from './overlays.svelte'
  import SiteFrame from './SiteFrame.svelte'
  import { settings } from './settings.svelte'

  const activeSite = $derived(onboarding.displayedSite)
  const site = $derived(SITES[activeSite])
  const mountedSites = $derived(
    SITE_ORDER.filter((siteId) =>
      siteId === activeSite || siteId === settings.current.activeSite || activeGame.retainedSites.includes(siteId)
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
      }),
      window.api.webview.onLoadError((error) => {
        browser.isLoading = false
        browser.error = error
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

  {#if browser.error}
    <div class="error">
      <div class="card">
        <h2>Can't reach {site.name}</h2>
        <p>{browser.error.errorDescription}</p>
        <button type="button" class="button" onclick={() => browser.reload()}>Try again</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .content {
    position: relative;
    flex: 1;
    min-height: 0;
  }

  .error {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: var(--cd-background);
  }

  .card {
    max-width: 380px;
    padding: var(--cd-space-6);
    text-align: center;
  }

  .card h2 {
    margin: 0 0 var(--cd-space-2);
    font-size: var(--cd-font-size-xl);
  }

  .card p {
    margin: 0 0 var(--cd-space-5);
    color: var(--cd-text-muted);
    line-height: 1.5;
    word-break: break-word;
  }
</style>

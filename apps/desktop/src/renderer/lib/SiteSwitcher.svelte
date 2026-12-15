<script lang="ts">
  import { SITE_ORDER, SITES, type SiteId } from '$shared/sites'
  import { activeGame } from './active-game.svelte'
  import { browser } from './browser.svelte'
  import ChessComMark from './marks/ChessComMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'
  import { anchor } from './onboarding.svelte'
  import { settings } from './settings.svelte'

  const marks = {
    chesscom: ChessComMark,
    lichess: LichessMark
  }

  function select(id: SiteId): void {
    if (settings.current.activeSite !== id) {
      void activeGame.switchTo(id)
    }
  }
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: These buttons are not form controls. -->
<div class="switcher" role="group" aria-label="Chess site" use:anchor={'switcher'}>
  {#each SITE_ORDER as id (id)}
    {@const Mark = marks[id]}
    {@const active = settings.current.activeSite === id}
    <button
      type="button"
      class="site"
      class:active
      title={SITES[id].name}
      aria-label={SITES[id].name}
      aria-pressed={active}
      onclick={() => select(id)}
    >
      <Mark size={16} />
      {#if active && browser.isLoading}
        <span class="loading" role="status" aria-label="Loading {SITES[id].name}"></span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .switcher {
    display: flex;
    align-items: center;
    flex: none;
    gap: 1px;
    -webkit-app-region: no-drag;
  }

  .site {
    display: grid;
    place-items: center;
    position: relative;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: var(--cd-text-muted);
    cursor: pointer;
    opacity: 0.35;
    transition:
      opacity var(--cd-transition),
      color var(--cd-transition);
  }

  .loading {
    position: absolute;
    inset: 1px;
    border: 1.5px solid var(--cd-border);
    border-top-color: currentColor;
    border-right-color: currentColor;
    border-radius: 50%;
  }

  @media (prefers-reduced-motion: no-preference) {
    .loading {
      animation: spin 850ms linear infinite;
    }
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .site:hover {
    opacity: 0.7;
  }

  .site.active {
    color: var(--cd-text);
    opacity: 1;
  }

  .site:focus-visible {
    outline: 2px solid var(--cd-accent);
    outline-offset: -2px;
  }
</style>

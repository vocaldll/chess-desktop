<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Copy from '@lucide/svelte/icons/copy'
  import House from '@lucide/svelte/icons/house'
  import Minus from '@lucide/svelte/icons/minus'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import Settings from '@lucide/svelte/icons/settings'
  import Square from '@lucide/svelte/icons/square'
  import X from '@lucide/svelte/icons/x'
  import { SITES } from '$shared/sites'
  import { browser } from './browser.svelte'
  import { fullscreen } from './fullscreen.svelte'
  import { anchor } from './onboarding.svelte'
  import { settings } from './settings.svelte'
  import UrlBar from './UrlBar.svelte'
  import { updates } from './updates.svelte'

  import VolumeControl from './VolumeControl.svelte'

  interface Props {
    onOpenSettings: () => void
  }

  let { onOpenSettings }: Props = $props()

  const ICON = 16
  const CONTROL_ICON = 12
  const STROKE = 1.8
  const CONTROL_STROKE = 1.6

  let isMaximized = $state(false)
  let addressFocused = $state(false)
  const reloadLabel = $derived(browser.isLoading ? 'Stop loading' : 'Reload')

  $effect(() => {
    window.api.window.isMaximized().then((value) => {
      isMaximized = value
    })

    return window.api.window.onMaximizeChange((value) => {
      isMaximized = value
    })
  })

  $effect(() =>
    window.api.shortcuts.onCommand((command) => {
      if (command === 'reload') {
        browser.reload()
      } else if (command === 'back') {
        browser.back()
      } else if (command === 'forward') {
        browser.forward()
      }
    })
  )
</script>

{#if !fullscreen.active}
  <header class="titlebar" class:interactive={addressFocused}>
    <div class="group leading">
      <button
        type="button"
        class="btn"
        title="Back"
        aria-label="Back"
        disabled={!browser.canGoBack}
        onclick={() => browser.back()}
      >
        <ArrowLeft size={ICON} strokeWidth={STROKE} />
      </button>
      <button
        type="button"
        class="btn"
        title="Forward"
        aria-label="Forward"
        disabled={!browser.canGoForward}
        onclick={() => browser.forward()}
      >
        <ArrowRight size={ICON} strokeWidth={STROKE} />
      </button>
      <button
        type="button"
        class="btn"
        title={reloadLabel}
        aria-label={reloadLabel}
        onclick={() => browser.isLoading ? browser.element?.stop() : browser.reload()}
      >
        {#if browser.isLoading}
          <X size={ICON} strokeWidth={STROKE} />
        {:else}
          <RotateCw size={ICON} strokeWidth={STROKE} />
        {/if}
      </button>
      <button
        type="button"
        class="btn"
        title="Home"
        aria-label="Home"
        onclick={() => browser.navigate(SITES[settings.current.activeSite].startUrl)}
      >
        <House size={ICON} strokeWidth={STROKE} />
      </button>
    </div>

    <div class="omnibox">
      <UrlBar bind:editing={addressFocused} />
    </div>

    <div class="group trailing">
      {#if updates.checkResult?.status === 'available' && !updates.downloadedVersion}
        <span class="update installing" title="Downloading version {updates.checkResult.version}">
          <span class="update-dot"></span>
          <span class="update-label">Updating…</span>
        </span>
      {:else if updates.downloadedVersion !== null}
        <button
          type="button"
          class="update"
          class:installing={updates.installing}
          title={`Restart to update to version ${updates.downloadedVersion}`}
          disabled={updates.installing}
          onclick={() => updates.install()}
        >
          <span class="update-dot"></span>
          <span class="update-label">{updates.installing ? 'Restarting' : 'Restart to update'}</span>
        </button>
      {/if}

      <VolumeControl />

      <button
        type="button"
        class="btn"
        title="Settings"
        aria-label="Settings"
        onclick={onOpenSettings}
        use:anchor={'settings'}
      >
        <Settings size={ICON} strokeWidth={STROKE} />
      </button>

      <button
        type="button"
        class="btn control"
        title="Minimize"
        aria-label="Minimize"
        onclick={() => window.api.window.minimize()}
        use:anchor={'controlStrip'}
      >
        <Minus size={CONTROL_ICON} strokeWidth={CONTROL_STROKE} />
      </button>
      <button
        type="button"
        class="btn control"
        title={isMaximized ? 'Restore' : 'Maximize'}
        aria-label={isMaximized ? 'Restore' : 'Maximize'}
        onclick={() => window.api.window.toggleMaximize()}
      >
        {#if isMaximized}
          <Copy size={CONTROL_ICON} strokeWidth={CONTROL_STROKE} />
        {:else}
          <Square size={CONTROL_ICON} strokeWidth={CONTROL_STROKE} />
        {/if}
      </button>
      <button
        type="button"
        class="btn control close"
        title="Close"
        aria-label="Close"
        onclick={() => window.api.window.close()}
      >
        <X size={CONTROL_ICON} strokeWidth={CONTROL_STROKE} />
      </button>
    </div>
  </header>
{/if}

<style>
  .titlebar {
    --omnibox-width: min(520px, 52vw);

    position: relative;
    display: grid;
    grid-template-columns:
      minmax(192px, 1fr)
      minmax(0, calc(var(--omnibox-width) + var(--cd-space-4) * 2))
      minmax(192px, 1fr);
    align-items: center;
    flex: 0 0 var(--cd-titlebar-height);
    height: var(--cd-titlebar-height);
    background: transparent;
    -webkit-app-region: drag;
  }

  .titlebar.interactive {
    -webkit-app-region: no-drag;
  }

  .titlebar::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 4px;
    -webkit-app-region: no-drag;
  }

  .group {
    display: flex;
    align-items: center;
    gap: 2px;
    -webkit-app-region: no-drag;
  }

  /* Margin rather than titlebar padding so the omnibox track stays centered on the window. */
  .leading {
    justify-self: start;
    margin-left: var(--cd-space-2);
  }

  .trailing {
    justify-self: end;
    max-width: 100%;
    min-width: 0;
  }

  .omnibox {
    display: flex;
    align-items: center;
    gap: var(--cd-space-2);
    min-width: 0;
    padding: 0 var(--cd-space-4);
  }

  .btn {
    display: grid;
    place-items: center;
    flex: none;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: var(--cd-text-muted);
    cursor: pointer;
    transition:
      background var(--cd-transition),
      color var(--cd-transition);
  }

  .btn:hover:where(:enabled) {
    background: var(--cd-surface-hover);
    color: var(--cd-text);
  }

  .btn:disabled {
    color: var(--cd-text-subtle);
    opacity: 0.4;
    cursor: default;
  }

  .btn:focus-visible {
    outline: 2px solid var(--cd-accent);
    outline-offset: -2px;
  }

  .update-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .update {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    margin-right: var(--cd-space-2);
    padding: 0 10px;
    border: 1px solid var(--cd-border);
    border-radius: 999px;
    background: var(--cd-surface-raised);
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
    font-family: inherit;
    white-space: nowrap;
    overflow: hidden;
    cursor: pointer;
    animation: update-in 160ms ease;
    transition:
      background var(--cd-transition),
      color var(--cd-transition);
  }

  span.update { cursor: default; }

  .update:hover:where(:enabled) {
    background: var(--cd-surface-hover);
    color: var(--cd-text);
  }

  .update:disabled {
    cursor: default;
  }

  .update:focus-visible {
    outline: 2px solid var(--cd-accent);
    outline-offset: -2px;
  }

  .update-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--cd-brand);
  }

  .update.installing .update-dot {
    animation: pulse 900ms ease-in-out infinite;
  }

  @keyframes update-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }

  @keyframes pulse {
    50% {
      opacity: 0.25;
    }
  }


  .control {
    width: 36px;
    height: var(--cd-titlebar-height);
    border-radius: 0;
  }

  .close:hover:where(:enabled) {
    background: var(--cd-danger);
    color: #fff;
  }

  @media (prefers-reduced-motion: reduce) {
    .update,
    .update.installing .update-dot {
      animation: none;
    }
  }

</style>

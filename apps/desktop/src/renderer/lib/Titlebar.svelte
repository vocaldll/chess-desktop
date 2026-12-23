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
  import { overlays } from './overlays.svelte'
  import { settings } from './settings.svelte'
  import UpdateButton from './UpdateButton.svelte'
  import UrlBar from './UrlBar.svelte'
  import { updates } from './updates.svelte'
  import VolumeControl from './VolumeControl.svelte'

  const ICON = 16
  const CONTROL_ICON = 12
  const STROKE = 1.8
  const CONTROL_STROKE = 1.6

  let isMaximized = $state(false)
  let addressFocused = $state(false)
  const showUpdate = $derived(
    updates.checkResult?.status === 'available' ||
    updates.checkResult?.status === 'downloading' ||
    updates.downloadedVersion !== null
  )
  const reloadLabel = $derived(browser.isLoading ? 'Stop loading' : 'Reload')

  function toggleSettings(): void {
    const open = !overlays.settings
    overlays.dismiss()
    overlays.settings = open
  }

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
      if (overlays.open) return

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
  <header class={['titlebar', { interactive: addressFocused, updating: showUpdate }]}>
    <div class="group leading" onclickcapture={() => overlays.dismiss()}>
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

    <div
      class="omnibox"
      onclickcapture={() => overlays.dismiss()}
      onfocusin={() => overlays.dismiss()}
    >
      <UrlBar bind:editing={addressFocused} />
    </div>

    <div class="group trailing">
      <div class="group" onclickcapture={() => overlays.dismiss()}>
        {#if showUpdate}
          <UpdateButton />
        {/if}

        <VolumeControl />
      </div>

      <button
        type="button"
        class="btn"
        title="Settings"
        aria-label="Settings"
        aria-expanded={overlays.settings}
        onclick={toggleSettings}
        {@attach anchor('settings')}
      >
        <Settings size={ICON} strokeWidth={STROKE} />
      </button>

      <button
        type="button"
        class="btn control"
        title="Minimize"
        aria-label="Minimize"
        onclick={() => window.api.window.minimize()}
        {@attach anchor('controlStrip')}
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
    --side-width: 192px;
    --omnibox-width: min(520px, 52vw);

    position: relative;
    display: grid;
    grid-template-columns:
      minmax(var(--side-width), 1fr)
      minmax(0, calc(var(--omnibox-width) + var(--cd-space-4) * 2))
      minmax(var(--side-width), 1fr);
    align-items: center;
    flex: 0 0 var(--cd-titlebar-height);
    height: var(--cd-titlebar-height);
    background: transparent;
    -webkit-app-region: drag;
  }

  .titlebar.updating {
    --side-width: 310px;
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
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: -2px;
  }

  .control {
    width: 36px;
    height: var(--cd-titlebar-height);
    border-radius: 0;
  }

  .close:hover:where(:enabled) {
    background: var(--cd-danger);
    color: var(--cd-danger-contrast);
  }
</style>

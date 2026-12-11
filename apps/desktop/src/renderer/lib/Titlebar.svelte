<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Copy from '@lucide/svelte/icons/copy'
  import Minus from '@lucide/svelte/icons/minus'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import Settings from '@lucide/svelte/icons/settings'
  import Square from '@lucide/svelte/icons/square'
  import X from '@lucide/svelte/icons/x'
  import { browser } from './browser.svelte'
  import { fullscreen } from './fullscreen.svelte'
  import { anchor } from './onboarding.svelte'
  import ProgressBar from './ProgressBar.svelte'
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
  let spinning = $state(false)

  let stopAtRevolution = false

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
        reload()
      } else if (command === 'back') {
        browser.back()
      } else if (command === 'forward') {
        browser.forward()
      }
    })
  )

  $effect(() => {
    stopAtRevolution = !browser.isLoading
  })

  function reload(): void {
    spinning = true
    stopAtRevolution = true
    browser.reload()
  }

  function onRevolution(): void {
    if (stopAtRevolution) {
      spinning = false
    }
  }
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
      <button type="button" class="btn" title="Reload" aria-label="Reload" onclick={reload}>
        <span class="spin" class:spinning={spinning} onanimationiteration={onRevolution}>
          <RotateCw size={ICON} strokeWidth={STROKE} />
        </span>
      </button>
    </div>

    <div class="omnibox">
      <UrlBar bind:editing={addressFocused} />
    </div>

    <div class="group trailing">
      {#if updates.downloadedVersion !== null}
        <button
          type="button"
          class="update"
          class:installing={updates.installing}
          title={`Restart to update to version ${updates.downloadedVersion}`}
          disabled={updates.installing}
          onclick={() => updates.install()}
        >
          <span class="update-dot"></span>
          {updates.installing ? 'Restarting' : 'Restart to update'}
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

      <div class="divider"></div>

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

    <ProgressBar />
  </header>
{/if}

<style>
  .titlebar {
    --omnibox-width: 520px;

    position: relative;
    display: grid;
    grid-template-columns:
      minmax(max-content, 1fr)
      minmax(0, calc(var(--omnibox-width) + var(--cd-space-4) * 2))
      minmax(max-content, 1fr);
    align-items: center;
    flex: 0 0 var(--cd-titlebar-height);
    height: var(--cd-titlebar-height);
    background: var(--cd-surface);
    border-bottom: 1px solid var(--cd-border);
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
    width: 34px;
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

  .btn:hover:not(:disabled) {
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

  .spin {
    display: grid;
    place-items: center;
  }

  .spin.spinning {
    animation: spin 700ms linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .divider {
    width: 1px;
    height: 18px;
    margin: 0 var(--cd-space-2);
    background: var(--cd-border);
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
    cursor: pointer;
    animation: update-in 160ms ease;
    transition:
      background var(--cd-transition),
      color var(--cd-transition);
  }

  .update:hover:not(:disabled) {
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
    width: 44px;
    height: var(--cd-titlebar-height);
    border-radius: 0;
  }

  .close:hover:not(:disabled) {
    background: var(--cd-danger);
    color: #fff;
  }

  @media (prefers-reduced-motion: reduce) {
    .spin.spinning {
      animation: none;
    }

    .update,
    .update.installing .update-dot {
      animation: none;
    }
  }

</style>

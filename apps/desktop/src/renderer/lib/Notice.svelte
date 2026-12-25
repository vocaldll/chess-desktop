<script lang="ts">
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right'
  import Check from '@lucide/svelte/icons/check'
  import Download from '@lucide/svelte/icons/download'
  import LoaderCircle from '@lucide/svelte/icons/loader-circle'
  import Maximize from '@lucide/svelte/icons/maximize'
  import Pin from '@lucide/svelte/icons/pin'
  import PinOff from '@lucide/svelte/icons/pin-off'
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert'
  import Volume2 from '@lucide/svelte/icons/volume-2'
  import VolumeOff from '@lucide/svelte/icons/volume-off'
  import X from '@lucide/svelte/icons/x'
  import { activeGame } from './active-game.svelte'
  import { fullscreen } from './fullscreen.svelte'
  import Key from './Key.svelte'
  import { lichessReview } from './lichess-review.svelte'
  import { type Notice, notices } from './notices.svelte'

  const DISMISS_AFTER = 4000
  const DISMISS_ACTION_AFTER = 8000
  const ICON = 15
  const STROKE = 1.8

  const icons = {
    review: LoaderCircle,
    ready: Check,
    error: TriangleAlert,
    copied: Check,
    saved: Download,
    fullscreen: Maximize,
    pin: Pin,
    'pin-off': PinOff,
    'sound-on': Volume2,
    'sound-off': VolumeOff,
    'site-switch': ArrowLeftRight
  }

  let visible = $state(false)
  let shown = $state<Notice | null>(null)

  $effect(() => {
    const current = notices.current

    if (!current) {
      visible = false
      return
    }

    shown = current
    visible = true
    if (current.icon === 'review') return

    const timer = setTimeout(
      () => {
        visible = false
      },
      current.icon === 'saved' ? DISMISS_ACTION_AFTER : DISMISS_AFTER
    )

    return () => clearTimeout(timer)
  })

  function showDownload(): void {
    window.api.downloads.showInFolder()
    visible = false
  }
</script>

{#snippet lead({ icon, title }: Notice)}
  {const Icon = $derived(icons[icon])}
  <span class="lead">
    <span class={['icon', { spin: icon === 'review' }]}>
      <Icon size={ICON} strokeWidth={STROKE} />
    </span>
    <span class="title">{title}</span>
  </span>
{/snippet}

{#if shown}
  <div role="status" aria-hidden={!visible}>
    {#if shown.icon === 'saved'}
      <div
        class={['notice actions', { visible, 'below-titlebar': !fullscreen.active }]}
        inert={!visible}
      >
        {@render lead(shown)}
        <button type="button" class="button" onclick={showDownload}>Show in folder</button>
        <button type="button" class="dismiss" aria-label="Dismiss" onclick={() => (visible = false)}>
          <X size={ICON} strokeWidth={STROKE} />
        </button>
      </div>
    {:else}
      <button
        type="button"
        class={['notice', { visible, 'below-titlebar': !fullscreen.active }]}
        disabled={!visible}
        onclick={() => (visible = false)}
      >
        {@render lead(shown)}

        {#if shown.keys.length > 0}
          <span class="hint">
            Press
            {#each shown.keys as key, index (key)}
              {#if index > 0}or{/if}
              <Key label={key} />
            {/each}
            to {shown.action}
          </span>
        {/if}
      </button>
    {/if}
  </div>
{/if}

{#if lichessReview.ready && !activeGame.playing && !visible}
  {const url = $derived(lichessReview.ready)}

  <div role="status" class={['notice actions prompt visible', { 'below-titlebar': !fullscreen.active }]}>
    <span class="lead">
      <span class="icon"><Check size={ICON} strokeWidth={STROKE} /></span>
      <span class="title">Lichess review ready</span>
    </span>
    <button type="button" class="button" onclick={() => lichessReview.open(url)}>Open</button>
    <button type="button" class="dismiss" aria-label="Dismiss" onclick={() => (lichessReview.ready = null)}>
      <X size={ICON} strokeWidth={STROKE} />
    </button>
  </div>
{/if}

<style>
  .notice {
    position: fixed;
    top: var(--cd-space-5);
    left: 50%;
    z-index: 5000;
    display: flex;
    max-width: min(640px, calc(100vw - 48px));
    align-items: center;
    gap: var(--cd-space-3);
    padding: 10px var(--cd-space-4);
    border: 1px solid var(--cd-border);
    border-radius: var(--cd-radius-lg);
    background: var(--cd-surface-raised);
    box-shadow: var(--cd-shadow-popover);
    font: inherit;
    white-space: nowrap;
    pointer-events: none;
    opacity: 0;
    transform: translate(-50%, -10px);
    transition:
      opacity 200ms ease,
      transform 200ms ease;
  }

  .notice.below-titlebar {
    top: calc(var(--cd-titlebar-height) + var(--cd-space-4));
  }

  .notice.visible {
    pointer-events: auto;
    opacity: 1;
    transform: translate(-50%, 0);
  }

  .actions {
    padding: var(--cd-space-2) var(--cd-space-2) var(--cd-space-2) var(--cd-space-4);
  }

  .prompt {
    /* Wait for the previous notice to fade out. */
    transition-delay: 200ms;
  }

  @starting-style {
    .prompt {
      opacity: 0;
    }
  }

  .actions .button {
    min-height: 28px;
    padding: 4px 12px;
  }

  .dismiss {
    display: flex;
    padding: 6px;
    border: 0;
    border-radius: var(--cd-radius-lg);
    background: transparent;
    color: var(--cd-text-muted);
    cursor: pointer;
  }

  .dismiss:hover {
    background: var(--cd-control);
    color: var(--cd-text);
  }

  .dismiss:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
  }

  .lead {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--cd-space-2);
    color: var(--cd-text);
  }

  .icon {
    display: flex;
  }

  @media (prefers-reduced-motion: no-preference) {
    .spin {
      animation: spin 900ms linear infinite;
    }
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-semibold);
  }

  .hint {
    display: flex;
    align-items: center;
    gap: var(--cd-space-1);
    font-size: var(--cd-font-size-sm);
    color: var(--cd-text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .notice,
    .notice.visible {
      transform: translate(-50%, 0);
      transition: opacity 200ms ease;
    }
  }
</style>

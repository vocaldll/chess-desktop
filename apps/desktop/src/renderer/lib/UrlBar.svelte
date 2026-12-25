<script lang="ts">
  import ZoomIn from '@lucide/svelte/icons/zoom-in'
  import ZoomOut from '@lucide/svelte/icons/zoom-out'
  import { normalizeSiteInput, SITES } from '$shared/sites'
  import { DEFAULT_ZOOM } from '$shared/zoom'
  import { activeGame } from './active-game.svelte'
  import { browser } from './browser.svelte'
  import { anchor, onboarding } from './onboarding.svelte'
  import SiteSwitcher from './SiteSwitcher.svelte'
  import { settings } from './settings.svelte'

  interface Props {
    editing?: boolean
  }

  let { editing = $bindable(false) }: Props = $props()

  let root = $state<HTMLElement | null>(null)
  let field = $state<HTMLInputElement | null>(null)
  let draft = $state('')
  let rejection = $state<string | null>(null)
  const site = $derived(SITES[onboarding.displayedSite])
  const siteNames = $derived(settings.enabledSites.map((id) => SITES[id].name).join(' or '))
  const zoom = $derived(settings.current.zoom[site.id])

  $effect(() => {
    if (!editing) {
      draft = browser.url
    }
  })

  $effect(() => {
    if (!editing) {
      return
    }

    const onPointerDown = (event: PointerEvent) => {
      if (root && !root.contains(event.target as Node)) {
        field?.blur()
      }
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  })

  $effect(() =>
    window.api.shortcuts.onCommand((command) => {
      if (command === 'focus-address') {
        field?.focus()
        field?.select()
      }
    })
  )

  function onFocus(): void {
    editing = true
    field?.select()
  }

  function onBlur(): void {
    editing = false
    rejection = null
  }

  async function submit(): Promise<void> {
    const target = normalizeSiteInput(site.id, draft)
    if (target) {
      browser.navigate(target)
      field?.blur()
      return
    }

    for (const otherSite of settings.enabledSites) {
      const otherTarget = normalizeSiteInput(otherSite, draft)
      if (!otherTarget) continue

      const blockedBy = await window.api.webview.gameBlockingSwitch(otherSite)
      if (!editing) return
      if (blockedBy) {
        rejection = `Finish your ${SITES[blockedBy].name} game first`
        return
      }

      field?.blur()
      await activeGame.open(otherSite, otherTarget)
      return
    }

    rejection = `Use a ${siteNames} address`
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      void submit()
    } else if (event.key === 'Escape') {
      draft = browser.url
      rejection = null
      field?.blur()
    }
  }

  function resetZoom(): void {
    settings.setZoom(settings.current.activeSite, DEFAULT_ZOOM)
  }
</script>

<div class={['urlbar', { editing, rejected: rejection }]} bind:this={root}>
  <SiteSwitcher />
  <span class="divider"></span>

  <div class="address" {@attach anchor('address')}>
    <input
      bind:this={field}
      bind:value={draft}
      type="text"
      aria-label="Address"
      aria-invalid={rejection !== null}
      spellcheck="false"
      autocomplete="off"
      autocorrect="off"
      placeholder={`Enter a ${site.name} address`}
      onfocus={onFocus}
      onblur={onBlur}
      oninput={() => (rejection = null)}
      onkeydown={onKeydown}
    />

    {#if rejection}
      <span role="alert">{rejection}</span>
    {/if}

    {#if zoom !== DEFAULT_ZOOM}
      <button
        type="button"
        class="zoom"
        title={`Zoom is ${zoom}%, click to reset`}
        aria-label={`Zoom is ${zoom} percent, click to reset`}
        onclick={resetZoom}
      >
        {#if zoom > DEFAULT_ZOOM}
          <ZoomIn size={12} strokeWidth={1.8} />
        {:else}
          <ZoomOut size={12} strokeWidth={1.8} />
        {/if}
        {zoom}%
      </button>
    {/if}
  </div>
</div>

<style>
  .urlbar {
    display: flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    height: 30px;
    padding-left: var(--cd-space-1);
    background: var(--cd-field);
    border: 1px solid transparent;
    border-radius: var(--cd-radius-md);
    transition:
      background var(--cd-transition),
      border-color var(--cd-transition);
    -webkit-app-region: no-drag;
  }

  .urlbar:hover {
    background: var(--cd-surface-hover);
  }

  .urlbar.editing {
    background: var(--cd-surface-hover);
    border-color: var(--cd-border);
  }

  .urlbar.rejected {
    border-color: var(--cd-danger);
  }

  .divider {
    flex: none;
    width: 1px;
    height: 16px;
    margin-left: 6px;
    background: var(--cd-divider);
  }

  .address {
    display: flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    height: 100%;
    padding-right: var(--cd-space-1);
  }

  [role="alert"] {
    color: var(--cd-text);
    font-size: var(--cd-font-size-sm);
  }

  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    background: transparent;
    color: var(--cd-text);
    margin-left: 10px;
    font-family: inherit;
    font-size: var(--cd-font-size-base);
    letter-spacing: 0.01em;
    text-overflow: ellipsis;
    outline: none;
  }

  input::placeholder {
    color: var(--cd-text-subtle);
  }

  .urlbar.editing input {
    color: var(--cd-text);
    text-overflow: clip;
  }

  input::selection {
    background: var(--cd-accent);
    color: var(--cd-accent-contrast);
  }

  .zoom {
    display: flex;
    align-items: center;
    gap: 3px;
    flex: none;
    height: 20px;
    padding: 0 7px;
    border: 0;
    border-radius: var(--cd-radius-pill);
    background: var(--cd-surface-hover);
    color: var(--cd-text-muted);
    font-family: inherit;
    font-size: var(--cd-font-size-xs);
    font-weight: var(--cd-font-weight-medium);
    cursor: pointer;
    transition:
      background var(--cd-transition),
      color var(--cd-transition);
  }

  .zoom:hover {
    background: var(--cd-border);
    color: var(--cd-text);
  }

  .zoom:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: -2px;
  }
</style>

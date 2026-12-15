<script lang="ts">
  import { flushSync, onDestroy, type Snippet } from 'svelte'
  import { overlays, trapFocus } from './overlays.svelte'

  interface Props {
    id: string
    status: Snippet
    title: string
    description: string
    details?: Snippet
    confirmLabel?: string
    cancelIcon?: Snippet
    cancelLabel: string
    emphasizeCancel?: boolean
    onRespond: (confirmed: boolean) => void
  }

  let {
    id,
    status,
    title,
    description,
    details,
    confirmLabel,
    cancelLabel,
    cancelIcon,
    emphasizeCancel = false,
    onRespond
  }: Props = $props()
  const cancelIsMain = $derived(emphasizeCancel || !confirmLabel)
  let dialog: HTMLDialogElement
  let cancelButton: HTMLButtonElement

  const cancel = () => respond(false)
  const layer = $derived(overlays.dialogs.indexOf(cancel))
  const covered = $derived(layer !== -1 && layer < overlays.dialogs.length - 1)

  export function show(): void {
    if (dialog.open) return
    dialog.show()
    cancelButton.focus()
    overlays.dialogs.push(cancel)
    window.api.shortcuts.setRecording(true)
  }

  function leave(): void {
    overlays.dialogs = overlays.dialogs.filter((other) => other !== cancel)
    window.api.shortcuts.setRecording(overlays.dialogs.length > 0)
  }

  function respond(confirmed: boolean): void {
    leave()
    // The element that had focus before must stop being inert before the dialog hands focus back.
    flushSync()
    dialog.close()
    onRespond(confirmed)
  }

  function onKeydown(event: KeyboardEvent): void {
    if (layer === -1 || covered) return

    event.stopImmediatePropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      cancel()
    } else if (event.key === 'Tab') {
      trapFocus(event, dialog)
    }
  }

  onDestroy(() => {
    if (dialog.open) leave()
  })
</script>

<svelte:window onkeydowncapture={onKeydown} />

<div class="overlay" style:z-index={4000 + layer} inert={covered}>
  <dialog
    bind:this={dialog}
    aria-modal="true"
    aria-labelledby="{id}-title"
    aria-describedby="{id}-description"
  >
    <div class="body">
      <div class="status">{@render status()}</div>
      <h2 id="{id}-title">{title}</h2>
      <p id="{id}-description">{description}</p>
      {@render details?.()}
    </div>
    <footer>
      <button
        type="button"
        bind:this={cancelButton}
        class="button"
        class:quiet={!cancelIsMain}
        onclick={cancel}
      >{@render cancelIcon?.()}{cancelLabel}</button>
      {#if confirmLabel}
        <button
          type="button"
          class="button"
          class:quiet={cancelIsMain}
          onclick={() => respond(true)}
        >{confirmLabel}</button>
      {/if}
    </footer>
  </dialog>
</div>

<style>
  .overlay {
    position: fixed;
    inset: var(--cd-overlay-top) 0 0;
    display: grid;
    place-items: center;
    grid-template-rows: minmax(0, 1fr);
    padding: 24px;
    background: var(--cd-scrim);
  }

  .overlay:not(:has(> dialog[open])) {
    display: none;
  }

  dialog {
    position: static;
    width: min(480px, 100%);
    max-height: 100%;
    margin: 0;
    overflow: auto;
    padding: 0;
    color: var(--cd-text);
    background: var(--cd-surface);
    border: 1px solid var(--cd-border);
    border-radius: var(--cd-radius-xl);
    box-shadow: var(--cd-shadow-modal);
  }

  .body {
    padding: var(--cd-space-5);
  }

  .status {
    display: flex;
    align-items: center;
    gap: var(--cd-space-2);
    color: var(--cd-brand);
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-medium);
  }

  h2 {
    margin: var(--cd-space-4) 0 var(--cd-space-2);
    font-size: var(--cd-font-size-2xl);
    font-weight: var(--cd-font-weight-semibold);
    letter-spacing: -0.02em;
  }

  p {
    margin: 0;
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-base);
    line-height: 1.6;
  }

  footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--cd-space-3);
    padding: var(--cd-space-3) var(--cd-space-5);
    border-top: 1px solid var(--cd-border);
  }

  .quiet {
    order: -1;
  }
</style>

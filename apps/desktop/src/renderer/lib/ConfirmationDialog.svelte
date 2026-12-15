<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte'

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

  export function show(): void {
    dialog.showModal()
    cancelButton.focus()
    window.api.shortcuts.setRecording(true)
  }

  function respond(confirmed: boolean): void {
    dialog.close()
    window.api.shortcuts.setRecording(false)
    onRespond(confirmed)
  }

  onDestroy(() => {
    if (dialog.open) window.api.shortcuts.setRecording(false)
  })
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="{id}-title"
  aria-describedby="{id}-description"
  onkeydown={(event) => event.stopPropagation()}
  oncancel={(event) => {
    event.preventDefault()
    respond(false)
  }}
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
      onclick={() => respond(false)}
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

<style>
  dialog {
    width: min(480px, calc(100vw - 48px));
    padding: 0;
    color: var(--cd-text);
    background: var(--cd-surface);
    border: 1px solid var(--cd-border);
    border-radius: var(--cd-radius-xl);
    box-shadow: var(--cd-shadow-modal);
  }

  dialog::backdrop {
    background: var(--cd-scrim);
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

<script lang="ts">
  import Check from '@lucide/svelte/icons/check'
  import { onMount } from 'svelte'
  import type { ReleaseNotes } from '$shared/ipc-channels'
  import icon from '../../../resources/icon.png'
  import ConfirmationDialog from './ConfirmationDialog.svelte'

  let { notes, onClose }: { notes: ReleaseNotes; onClose: () => void } = $props()
  let dialog: ConfirmationDialog
  onMount(() => dialog.show())

  const release = $derived(notes.version ? `tag/v${notes.version}` : 'latest')

  function showNotes(node: HTMLElement): void {
    node.setHTML(notes.html, {
      sanitizer: {
        removeElements: ['style', 'form'],
        removeAttributes: ['id', 'name', 'style'],
      },
    })
  }

  function openLinks(node: HTMLElement): () => void {
    const open = (event: MouseEvent): void => {
      const link = event.target instanceof Element && event.target.closest('a')
      if (!link) return
      event.preventDefault()
      window.api.updates.openLink(link.href)
    }

    node.addEventListener('click', open)
    return () => node.removeEventListener('click', open)
  }
</script>

<ConfirmationDialog
  bind:this={dialog}
  id="release-notes"
  title={notes.version ? `What's new in v${notes.version}` : "What's new"}
  description=""
  cancelLabel="Got it"
  large
  onRespond={onClose}
>
  {#snippet status()}<img src={icon} width="20" height="20" alt="" /> Chess Desktop{/snippet}
  {#snippet cancelIcon()}<Check size={16} />{/snippet}
  {#snippet details()}
    <div class="notes" {@attach openLinks}>
      <div class="markdown" {@attach showNotes}></div>
      <a class="release" href="https://github.com/vocaldll/chess-desktop/releases/{release}">View on GitHub</a>
    </div>
  {/snippet}
</ConfirmationDialog>

<style>
  .notes {
    min-height: 0;
    margin: var(--cd-space-3) calc(-1 * var(--cd-space-5)) calc(-1 * var(--cd-space-5));
    padding: var(--cd-space-5);
    border-top: 1px solid var(--cd-border);
    overflow: auto;
    overflow-wrap: anywhere;
    color: var(--cd-text-muted);
    line-height: 1.5;
    scrollbar-width: thin;
  }

  .notes :global(a) {
    color: var(--cd-brand);
    text-underline-offset: 3px;
  }

  .release {
    display: inline-block;
    margin-top: 12px;
  }

  .markdown :global {
    & > :first-child {
      margin-top: 0;
    }

    :is(h1, h2, h3, h4, h5, h6) {
      margin: 20px 0 10px;
      color: var(--cd-text);
      font-size: var(--cd-font-size-base);
      font-weight: var(--cd-font-weight-semibold);
      line-height: 1.3;
    }

    :is(h1, h2) {
      padding-bottom: 6px;
      border-bottom: 1px solid var(--cd-border-strong);
      font-size: var(--cd-font-size-xl);
    }

    h3 {
      font-size: var(--cd-font-size-lg);
    }

    :is(p, ul, ol, blockquote, pre, table, details) {
      margin: 0 0 10px;
    }

    :is(ul, ol) {
      padding-left: 20px;
    }

    :is(ul, ol) :is(ul, ol) {
      margin: 4px 0 0;
    }

    li + li {
      margin-top: 4px;
    }

    .task-list-item {
      list-style: none;
    }

    .task-list-item-checkbox {
      margin: 0 4px 0 -18px;
      vertical-align: -2px;
      accent-color: var(--cd-switch);
    }

    :is(strong, b, th, summary) {
      color: var(--cd-text);
      font-weight: var(--cd-font-weight-semibold);
    }

    :is(code, pre, tt, kbd) {
      font-family: var(--cd-font-mono);
      font-size: var(--cd-font-size-sm);
    }

    :is(code, kbd) {
      padding: 2px 5px;
      border-radius: var(--cd-radius-sm);
      background: var(--cd-field);
      color: var(--cd-text);
    }

    kbd {
      border: 1px solid var(--cd-border-strong);
    }

    pre {
      overflow-x: auto;
      padding: 10px 12px;
      border-radius: var(--cd-radius-md);
      background: var(--cd-field);
      color: var(--cd-text);
      overflow-wrap: normal;
    }

    pre code {
      padding: 0;
      background: none;
    }

    :is(blockquote, .markdown-alert) {
      margin: 0 0 10px;
      padding: 2px 0 2px 12px;
      border-left: 3px solid var(--cd-border-strong);
    }

    :is(blockquote, .markdown-alert) > :last-child {
      margin-bottom: 0;
    }

    .markdown-alert {
      --alert: var(--cd-brand);
      border-color: var(--alert);
    }

    :is(.markdown-alert-warning, .markdown-alert-caution) {
      --alert: var(--cd-danger);
    }

    .markdown-alert-title {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 4px;
      color: var(--cd-text);
      font-weight: var(--cd-font-weight-semibold);
    }

    .markdown-alert-title svg {
      fill: var(--alert);
    }

    table {
      border-collapse: collapse;
    }

    :is(th, td) {
      padding: 5px 10px;
      border: 1px solid var(--cd-border-strong);
      text-align: left;
    }

    img {
      max-width: 100%;
      height: auto;
      border-radius: var(--cd-radius-md);
    }

    hr {
      height: 1px;
      margin: 16px 0;
      border: 0;
      background: var(--cd-border-strong);
    }

    summary {
      cursor: pointer;
    }
  }
</style>

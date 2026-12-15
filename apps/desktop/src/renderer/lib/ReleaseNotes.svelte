<script lang="ts">
  import Check from '@lucide/svelte/icons/check'
  import { onMount } from 'svelte'
  import type { ReleaseNotes } from '$shared/ipc-channels'
  import icon from '../../../resources/icon.png'
  import ConfirmationDialog from './ConfirmationDialog.svelte'

  let { notes, onClose }: { notes: ReleaseNotes; onClose: () => void } = $props()
  let dialog: ConfirmationDialog
  onMount(() => dialog.show())

  const repository = 'https://github.com/vocaldll/chess-desktop'
  const release = $derived(notes.version ? `tag/v${notes.version}` : 'latest')

  function comparison(line: string): string | undefined {
    return line.match(/https:\/\/github\.com\/vocaldll\/chess-desktop\/compare\/([\w.-]+\.\.\.[\w.-]+)/)?.[1]
  }

  function open(event: MouseEvent, range?: string): void {
    event.preventDefault()
    window.api.updates.openRelease(range)
  }
</script>

<ConfirmationDialog
  bind:this={dialog}
  id="release-notes"
  title={notes.version ? `What's new in v${notes.version}` : "What's new"}
  description=""
  cancelLabel="Got it"
  onRespond={onClose}
>
  {#snippet status()}<img src={icon} width="20" height="20" alt="" /> Chess Desktop{/snippet}
  {#snippet cancelIcon()}<Check size={16} color="var(--cd-brand)" />{/snippet}
  {#snippet details()}
    <div class="notes">
      {#each notes.body.split(/\r?\n/) as line}
        {@const range = comparison(line)}
        {#if range}
          <p>Full changelog <a href="{repository}/compare/{range}" onclick={(event) => open(event, range)}>{range}</a></p>
        {:else if line.startsWith('#')}
          <h3>{line.replace(/^#+\s*/, '')}</h3>
        {:else if line.trim()}
          <p>{line.replace(/^[-*] /, '• ').replaceAll('**', '')}</p>
        {/if}
      {/each}
      <a class="release" href="{repository}/releases/{release}" onclick={(event) => open(event)}>View on GitHub</a>
    </div>
  {/snippet}
</ConfirmationDialog>

<style>
  a {
    color: var(--cd-brand);
    text-underline-offset: 3px;
  }

  .release {
    display: inline-block;
    margin-top: 12px;
  }

  .notes {
    max-height: 46vh;
    overflow: auto;
    overflow-wrap: anywhere;
    line-height: 1.5;
    scrollbar-width: thin;
    padding-right: 8px;
  }

  h3 {
    font-size: 15px;
    margin: 12px 0 6px;
  }

  p {
    margin: 6px 0;
    color: var(--cd-text-muted);
  }
</style>

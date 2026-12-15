<script lang="ts">
  import { onMount } from 'svelte'
  import type { ReleaseNotes } from '$shared/ipc-channels'
  import ConfirmationDialog from './ConfirmationDialog.svelte'
  import GitHubMark from './marks/GitHubMark.svelte'

  let { notes, onClose }: { notes: ReleaseNotes; onClose: () => void } = $props()
  let dialog: ConfirmationDialog
  onMount(() => dialog.show())

  function respond(confirmed: boolean): void {
    if (confirmed) window.api.updates.openRelease()
    onClose()
  }
</script>

<ConfirmationDialog
  bind:this={dialog}
  id="release-notes"
  title={notes.version ? `What's new in v${notes.version}` : "What's new"}
  description=""
  cancelLabel="Got it"
  confirmLabel="View on GitHub"
  onRespond={respond}
>
  {#snippet status()}<GitHubMark size={16} /> Chess Desktop{/snippet}
  {#snippet details()}
    <div class="notes">
      {#each notes.body.split(/\r?\n/) as line}
        {#if line.startsWith('#')}
          <h3>{line.replace(/^#+\s*/, '')}</h3>
        {:else if line.trim()}
          <p>{line.replace(/^[-*] /, '• ').replaceAll('**', '')}</p>
        {/if}
      {/each}
    </div>
  {/snippet}
</ConfirmationDialog>

<style>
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

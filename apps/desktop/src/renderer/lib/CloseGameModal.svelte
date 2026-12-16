<script lang="ts">
  import Clock3 from '@lucide/svelte/icons/clock-3'
  import { onMount } from 'svelte'
  import ConfirmationDialog from './ConfirmationDialog.svelte'

  let dialog: ConfirmationDialog

  onMount(() => window.api.window.onCloseRequested(() => dialog.show()))
</script>

<ConfirmationDialog
  bind:this={dialog}
  id="close-game"
  title="Leave your game?"
  description="Closing Chess Desktop won’t stop the clock. You could lose on time."
  confirmLabel="Close app"
  cancelLabel="Keep playing"
  emphasizeCancel
  danger
  onRespond={(confirmed) => window.api.window.respondToClose(confirmed)}
>
  {#snippet status()}<Clock3 size={15} strokeWidth={1.8} /> Game in progress{/snippet}
</ConfirmationDialog>

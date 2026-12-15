<script lang="ts">
  import { onMount } from 'svelte'
  import type { SignInProvider } from '$shared/sites'
  import ConfirmationDialog from './ConfirmationDialog.svelte'
  import ChessComMark from './marks/ChessComMark.svelte'

  let { provider, onClose }: { provider: SignInProvider; onClose: () => void } = $props()
  let dialog: ConfirmationDialog

  onMount(() => dialog.show())

  function respond(confirmed: boolean): void {
    if (confirmed) window.api.links.accountSettings()
    onClose()
  }
</script>

<ConfirmationDialog
  bind:this={dialog}
  id="sign-in"
  title="Sign in to Chess.com"
  description="Add a Chess.com password to sign in here. You can still use {provider} in your browser."
  confirmLabel="Open account settings"
  cancelLabel="Back to login"
  onRespond={respond}
>
  {#snippet status()}<ChessComMark size={16} /> {provider} sign-in{/snippet}
  {#snippet details()}
    <ol>
      <li>Open account settings in your browser and sign in with {provider} if asked.</li>
      <li>Under <strong>Settings → All Settings → Account</strong>, add an email address and a Chess.com password.</li>
      <li>Return here and sign in with your Chess.com username and new password.</li>
    </ol>
    {#if provider === 'Apple'}
      <p>If you chose Hide My Email, use your username instead of your Apple relay address.</p>
    {/if}
    <button type="button" onclick={() => window.api.links.signInGuide()}>View Chess.com guide</button>
  {/snippet}
</ConfirmationDialog>

<style>
  ol {
    padding-left: 20px;
    line-height: 1.5;
  }

  li + li {
    margin-top: 6px;
  }

  button {
    background: transparent;
    border: 0;
    color: var(--cd-brand);
    padding: 0;
    cursor: pointer;
  }

  button:hover {
    text-decoration: underline;
  }
</style>

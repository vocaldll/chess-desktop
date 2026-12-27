<script lang="ts">
  import { onMount } from 'svelte'
  import { MAX_ACCOUNT_NAME } from '$shared/accounts'
  import { SITES } from '$shared/sites'
  import { type AccountPrompt, accounts } from './accounts.svelte'
  import ConfirmationDialog from './ConfirmationDialog.svelte'
  import ChessComMark from './marks/ChessComMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'
  import { settings } from './settings.svelte'

  let { prompt, onClose }: { prompt: AccountPrompt; onClose: () => void } = $props()

  const rules = {
    chesscom:
      'Chess.com only allows more than one account with prior approval from its Support team. Without it, your accounts can be banned.',
    lichess:
      'Lichess doesn’t allow more than one account except in specific circumstances. Without permission, your accounts can be banned.'
  }
  const marks = { chesscom: ChessComMark, lichess: LichessMark }
  const { siteId } = $derived(prompt)
  const Mark = $derived(marks[siteId])
  const site = $derived(SITES[siteId].name)
  const current = $derived(prompt.kind === 'add' ? null : prompt.account)

  let dialog: ConfirmationDialog
  let field = $state<HTMLInputElement>()
  // svelte-ignore state_referenced_locally
  let draft = $state(prompt.kind === 'rename' ? prompt.account.name : '')
  const name = $derived(draft.trim())
  const taken = $derived(
    settings.current.accounts[siteId].list.some(
      (account) => account.id !== current?.id && account.name.toLowerCase() === name.toLowerCase()
    )
  )
  const valid = $derived(prompt.kind === 'remove' || (name !== '' && !taken))

  const text = $derived(
    {
      add: {
        title: `Add a ${site} account`,
        description:
          'It gets its own sign-in and site data, separate from your other accounts.',
        confirm: 'Add account'
      },
      rename: {
        title: 'Rename account',
        description: `This only changes the label in Chess Desktop, not your ${site} username.`,
        confirm: 'Rename'
      },
      remove: {
        title: `Remove ${current?.name}?`,
        description: `This signs you out and deletes everything ${site} saved for this account in the app. Your ${site} account and games aren’t affected.`,
        confirm: 'Remove account'
      }
    }[prompt.kind]
  )

  onMount(() => {
    dialog.show()
    field?.focus()
    field?.select()
  })

  function submit(event: SubmitEvent): void {
    event.preventDefault()
    if (valid) dialog.confirm()
  }

  function respond(confirmed: boolean): void {
    if (confirmed) {
      if (prompt.kind === 'add') void accounts.add(siteId, name)
      else if (prompt.kind === 'rename') void accounts.rename(siteId, prompt.account.id, name)
      else void accounts.remove(siteId, prompt.account.id)
    }
    onClose()
  }
</script>

<ConfirmationDialog
  bind:this={dialog}
  id="account"
  title={text.title}
  description={text.description}
  details={prompt.kind === 'remove' ? undefined : nameField}
  confirmLabel={text.confirm}
  confirmDisabled={!valid}
  cancelLabel="Cancel"
  danger={prompt.kind === 'remove'}
  onRespond={respond}
>
  {#snippet status()}<Mark size={16} /> {site}{/snippet}
</ConfirmationDialog>

{#snippet nameField()}
  <form onsubmit={submit}>
    <label for="account-name">Label</label>
    <input
      id="account-name"
      type="text"
      bind:this={field}
      bind:value={draft}
      maxlength={MAX_ACCOUNT_NAME}
      placeholder="e.g. Streaming, Practice, Tournaments"
      autocomplete="off"
      spellcheck="false"
      aria-invalid={taken}
      aria-describedby="account-name-hint"
    />
    <small id="account-name-hint" class={{ taken }} aria-live="polite">
      {taken ? 'Another account already has this label.' : 'Only shown in Chess Desktop. It doesn’t need to match your username.'}
    </small>
  </form>
  {#if prompt.kind === 'add'}
    <p class="rules">{rules[siteId]}</p>
    {#if settings.current.discordRpcEnabled}
      <p>Discord Rich Presence is on and will also show what you do on this account.</p>
    {/if}
  {/if}
{/snippet}

<style>
  form {
    display: grid;
    gap: 6px;
    margin-top: var(--cd-space-5);
  }

  label {
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-medium);
  }

  input {
    min-height: 36px;
    padding: 0 12px;
    border: 1px solid var(--cd-border-strong);
    border-radius: var(--cd-radius-md);
    outline: none;
    background: var(--cd-background);
    color: var(--cd-text);
    font: inherit;
  }

  input:focus {
    border-color: var(--cd-focus-ring);
  }

  input::placeholder {
    color: var(--cd-text-subtle);
  }

  small,
  p {
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
    line-height: 1.5;
  }

  .taken {
    color: var(--cd-danger);
  }

  p {
    margin: var(--cd-space-4) 0 0;
  }

  .rules {
    color: var(--cd-text);
  }
</style>

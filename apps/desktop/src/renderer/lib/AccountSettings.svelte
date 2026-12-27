<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus'
  import { SITES } from '$shared/sites'
  import { accounts } from './accounts.svelte'
  import ChessComMark from './marks/ChessComMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'
  import { settings } from './settings.svelte'

  const marks = { chesscom: ChessComMark, lichess: LichessMark }
</script>

{#each settings.enabledSites as siteId (siteId)}
  {const { active, list } = $derived(settings.current.accounts[siteId])}
  {const Mark = $derived(marks[siteId])}
  <fieldset class="site" aria-label="{SITES[siteId].name} accounts">
    {#each list as account (account.id)}
      <div class="account">
        <Mark size={20} />
        <span class="name">{account.name}</span>
        {#if account.id === active}<span class="current">Current</span>{/if}
        <div class="actions">
          <button
            type="button"
            class="button"
            aria-label="Rename {account.name}"
            disabled={accounts.removing !== null}
            onclick={() => (accounts.prompt = { kind: 'rename', siteId, account })}
          >Rename</button>
          {#if list.length > 1}
            <button
              type="button"
              class="button"
              aria-label="Remove {account.name}"
              disabled={accounts.removing !== null}
              onclick={() => (accounts.prompt = { kind: 'remove', siteId, account })}
            >{accounts.removing === account.id ? 'Removing…' : 'Remove'}</button>
          {/if}
        </div>
      </div>
    {/each}
    <button
      type="button"
      class="add"
      disabled={accounts.removing !== null}
      onclick={() => accounts.choose({ siteId, action: 'add' })}
    ><Plus size={16} strokeWidth={1.8} /> Add {SITES[siteId].name} account</button>
  </fieldset>
{/each}

<style>
  .site {
    min-width: 0;
    margin: 0;
    padding: 8px 0;
    border: 0;
  }

  .site + .site {
    border-top: 1px solid var(--cd-border);
  }

  .account {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 48px;
  }

  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--cd-font-weight-medium);
  }

  .current {
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
  }

  .actions {
    display: flex;
    flex: none;
    gap: var(--cd-space-2);
    margin-left: auto;
  }

  .actions .button {
    min-height: 32px;
  }

  .add {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 40px;
    padding: 0 2px;
    border: 0;
    background: transparent;
    color: var(--cd-text-muted);
    font: inherit;
    font-weight: var(--cd-font-weight-medium);
    cursor: pointer;
    transition: color var(--cd-transition);
  }

  .add:hover:where(:enabled) {
    color: var(--cd-brand);
  }

  .add:focus-visible {
    border-radius: var(--cd-radius-sm);
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 2px;
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
</style>

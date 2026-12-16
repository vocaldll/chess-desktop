<script lang="ts">
  import Blocks from '@lucide/svelte/icons/blocks'
  import ChessKnight from '@lucide/svelte/icons/chess-knight'
  import Clock3 from '@lucide/svelte/icons/clock-3'
  import ExternalLink from '@lucide/svelte/icons/external-link'
  import Globe from '@lucide/svelte/icons/globe'
  import Info from '@lucide/svelte/icons/info'
  import Keyboard from '@lucide/svelte/icons/keyboard'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import ShieldCheck from '@lucide/svelte/icons/shield-check'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import X from '@lucide/svelte/icons/x'
  import type { Settings } from '$shared/settings'
  import { SITE_ORDER, SITES, type SiteId } from '$shared/sites'
  import icon from '../../../resources/icon.png'
  import { browser } from './browser.svelte'
  import ConfirmationDialog from './ConfirmationDialog.svelte'
  import ChessComMark from './marks/ChessComMark.svelte'
  import GitHubMark from './marks/GitHubMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'
  import { notices } from './notices.svelte'
  import { onboarding } from './onboarding.svelte'
  import { overlays, trapFocus } from './overlays.svelte'
  import ShortcutSettings from './ShortcutSettings.svelte'
  import { settings } from './settings.svelte'
  import Toggle from './Toggle.svelte'
  import UpdateButton from './UpdateButton.svelte'
  import { updates } from './updates.svelte'

  type SwitchKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]

  interface Props {
    open: boolean
    onClose: () => void
  }

  let { open, onClose }: Props = $props()

  const categories = [
    { name: 'General', icon: SlidersHorizontal },
    { name: 'Sites', icon: Globe },
    { name: 'Gameplay', icon: ChessKnight },
    { name: 'Integrations', icon: Blocks },
    { name: 'Privacy', icon: ShieldCheck },
    { name: 'Keyboard shortcuts', icon: Keyboard },
    { name: 'About', icon: Info }
  ] as const

  let selected = $state(0)
  const category = $derived(categories[selected].name)
  const tabs: HTMLButtonElement[] = []
  let panel = $state<HTMLElement>()

  $effect(() => {
    if (panel) tabs[selected]?.focus()
  })

  $effect(() => {
    if (open && !updates.info) void updates.loadInfo()
  })

  function navigate(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        selected = (selected + 1) % categories.length
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        selected = (selected + categories.length - 1) % categories.length
        break
      case 'Home':
        selected = 0
        break
      case 'End':
        selected = categories.length - 1
        break
      default:
        return
    }
    event.preventDefault()
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!panel) return
    if (event.key === 'Escape') {
      onClose()
    } else if (event.key === 'Tab') {
      trapFocus(event, panel)
    }
  }

  let restartDialog = $state<ConfirmationDialog>()

  async function setHardwareAcceleration(value: boolean): Promise<void> {
    await settings.set('hardwareAcceleration', value)
    if (open && settings.current.hardwareAcceleration !== settings.initialAcceleration) {
      restartDialog?.show()
    }
  }

  function restart(confirmed: boolean): void {
    if (!confirmed) return
    onClose()
    window.api.window.restart()
  }

  const marks = { chesscom: ChessComMark, lichess: LichessMark }

  let disableDialog = $state<ConfirmationDialog>()
  let siteToDisable = $state<SiteId>('chesscom')
  let changingSite = $state(false)
  const singleSite = $derived(settings.current.singleSite)

  async function toggleSite(site: SiteId, enabled: boolean): Promise<void> {
    changingSite = true
    try {
      if (enabled) {
        await settings.set('singleSite', null)
      } else if (await window.api.webview.isPlaying(site)) {
        siteToDisable = site
        disableDialog?.show()
      } else {
        await disableSite(site)
      }
    } finally {
      changingSite = false
    }
  }

  function disableSite(site: SiteId): Promise<void> {
    return settings.set('singleSite', site === 'chesscom' ? 'lichess' : 'chesscom')
  }

  let clearDialog = $state<ConfirmationDialog>()
  let siteToClear = $state<SiteId>('chesscom')
  let playingOnSite = $state(false)
  const siteName = $derived(SITES[siteToClear].name)

  async function askToClear(site: SiteId): Promise<void> {
    playingOnSite = await window.api.webview.isPlaying(site)
    siteToClear = site
    clearDialog?.show()
  }

  async function clearSiteData(confirmed: boolean): Promise<void> {
    if (!confirmed) return
    const name = siteName
    try {
      await browser.clearData(siteToClear)
      notices.report('ready', `${name} data cleared`)
    } catch {
      notices.report('error', `Couldn't clear ${name} data. Try again.`)
    }
  }

  const discordBetaNotice =
    'Discord status detection is still being tested and may sometimes be inaccurate.'

  const opponentBetaNotice =
    'Opponent detection is still being tested and some screens may still show their name.'
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet siteLabel(site: SiteId)}
  {@const Mark = marks[site]}
  <div class="identity">
    <Mark size={24} />
    <div class="label">{SITES[site].name}</div>
  </div>
{/snippet}

{#snippet preference(key: SwitchKey, label: string, description: string, beta?: string)}
  <div class="row">
    <div>
      <div class="label">
        {label}
        {#if beta}
          <span class="beta" role="note" title={beta} aria-label={`Beta: ${beta}`}>BETA</span>
        {/if}
      </div>
      <div class="description">{description}</div>
    </div>
    <Toggle
      {label}
      checked={settings.current[key]}
      onchange={(value) => key === 'hardwareAcceleration' ? setHardwareAcceleration(value) : settings.set(key, value)}
    />
  </div>
{/snippet}

{#if open}
  <div
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-label="Settings"
    inert={overlays.dialogs.length > 0}
  >
    <button type="button" class="backdrop" tabindex="-1" aria-label="Close settings" onclick={onClose}></button>

    <div class="panel" bind:this={panel}>
      <div class="sidebar">
        <h2>Settings</h2>
        <div role="tablist" aria-label="Settings categories" aria-orientation="vertical">
          {#each categories as item, index (item.name)}
            {@const Icon = item.icon}
            <button
              type="button"
              role="tab"
              id="settings-tab-{index}"
              aria-controls="settings-pane"
              aria-selected={selected === index}
              tabindex={selected === index ? 0 : -1}
              bind:this={tabs[index]}
              onclick={() => (selected = index)}
              onkeydown={navigate}
            >
              <Icon size={17} strokeWidth={1.8} />
              {item.name}
              {#if item.name === 'About' && updates.info}
                <span class="version" aria-hidden="true">v{updates.info.version}</span>
              {/if}
            </button>
          {/each}
        </div>
      </div>

      <div class="pane" role="tabpanel" id="settings-pane" aria-labelledby="settings-tab-{selected}">
        <header>
          <h2>{category}</h2>
          <button type="button" class="close" title="Close" aria-label="Close" onclick={onClose}>
            <X size={18} strokeWidth={1.8} />
          </button>
        </header>

        {#key category}
          <div class="body">
            {#if category === 'General'}
              <section>
                <h3>Window</h3>
                <div class="card">
                  {@render preference('alwaysOnTop', 'Always on top', 'Keep Chess Desktop above other windows.')}
                  {@render preference('hardwareAcceleration', 'Hardware acceleration', 'Use the GPU for graphics. Requires a restart.')}
                </div>
              </section>
              <section>
                <h3>Notifications</h3>
                <div class="card">
                  {@render preference('notificationsEnabled', 'Game start notifications', 'Get notified when a game starts in the background.')}
                  {@render preference('moveNotifications', 'Move notifications', 'Get notified when it’s your turn.')}
                </div>
              </section>
            {:else if category === 'Sites'}
              <section>
                <h3>Enabled sites</h3>
                <div class="card">
                  {#each SITE_ORDER as site (site)}
                    <div class="row">
                      {@render siteLabel(site)}
                      <Toggle
                        label={SITES[site].name}
                        checked={!singleSite || singleSite === site}
                        disabled={changingSite || singleSite === site}
                        onchange={(enabled) => toggleSite(site, enabled)}
                      />
                    </div>
                  {/each}
                </div>
                <p>Turning off a site closes it without signing you out. Keep at least one site enabled.</p>
              </section>
              {#if !singleSite}
                <section>
                  <h3>Performance</h3>
                  <div class="card">
                    {@render preference('keepSitesLoaded', 'Keep both sites loaded', 'Switch instantly. When off, the site you leave closes.')}
                  </div>
                </section>
              {/if}
            {:else if category === 'Gameplay'}
              <section>
                <h3>Players and chat</h3>
                <div class="card">
                  {@render preference('hideOpponent', 'Hide opponent', "Hide your opponent’s name, avatar and rating.", opponentBetaNotice)}
                  {@render preference('hideRatings', 'Hide ratings', "Hide both players’ ratings.")}
                  {@render preference('hideChat', 'Hide chat', 'Hide the chat during games.')}
                </div>
              </section>
              <section>
                <h3>Board</h3>
                <div class="card">
                  {@render preference('numberedArrows', 'Number drawn arrows', 'Number right-click arrows in the order you draw them.')}
                </div>
              </section>
            {:else if category === 'Integrations'}
              <div class="card">
                {#if !singleSite}
                  {@render preference('reviewOnLichess', 'Review on Lichess', 'Offer to import finished Chess.com games publicly on Lichess for computer analysis.')}
                {/if}
                {@render preference('discordRpcEnabled', 'Discord Rich Presence', 'Show your active site and activity on your Discord profile.', discordBetaNotice)}
              </div>
            {:else if category === 'Privacy'}
              <section>
                <h3>Crash reports</h3>
                <div class="card">
                  {@render preference('anonymousErrorReporting', 'Send anonymous crash reports', 'Share technical errors without account, game or page data.')}
                </div>
              </section>
              <section>
                <h3>Clear site data</h3>
                <div class="card">
                  {#each SITE_ORDER as site (site)}
                    <div class="row">
                      {@render siteLabel(site)}
                      <button
                        type="button"
                        class="button"
                        aria-label={`Clear ${SITES[site].name} data`}
                        disabled={browser.clearing !== null}
                        onclick={() => askToClear(site)}
                      >{browser.clearing === site ? 'Clearing…' : 'Clear data'}</button>
                    </div>
                  {/each}
                </div>
                <p>This signs you out on this device. Your account and game history stay on the site.</p>
              </section>
            {:else if category === 'Keyboard shortcuts'}
              <ShortcutSettings />
            {:else if category === 'About'}
              <div class="card">
                <div class="row">
                  <div class="identity">
                    <img src={icon} width="42" height="42" alt="" />
                    <div>
                      <div class="label">Chess Desktop</div>
                      {#if updates.info}
                        <div class="description">Version {updates.info.version}</div>
                      {/if}
                    </div>
                  </div>
                  <UpdateButton />
                </div>
                {@render preference('automaticUpdates', 'Automatic updates', 'Download and install new versions in the background.')}
                <button type="button" class="action" onclick={() => window.api.links.openRepository()}>
                  <GitHubMark size={16} /> View on GitHub
                  <ExternalLink size={14} />
                </button>
              </div>
              {#if updates.info?.development}
                <section>
                  <h3>Developer</h3>
                  <div class="card">
                    <div class="row">
                      <div>
                        <div class="label">Simulate update</div>
                        <div class="description">Preview an update without installing it.</div>
                      </div>
                      <Toggle label="Simulate update" checked={updates.simulating} onchange={(enabled) => updates.simulate(enabled)} />
                    </div>
                    <button type="button" class="action" disabled={updates.loadingNotes}
                      onclick={async () => {
                        await updates.showNotes()
                        onClose()
                      }}>
                      <Info size={16} />{updates.loadingNotes ? 'Loading…' : "Show what's new"}
                    </button>
                    <button type="button" class="action" onclick={() => onboarding.start(true)}>
                      <RotateCw size={16} />Replay introduction
                    </button>
                  </div>
                </section>
              {/if}
            {/if}
          </div>
        {/key}
      </div>
    </div>
  </div>

  <ConfirmationDialog
    bind:this={restartDialog}
    id="restart"
    title="Restart Chess Desktop?"
    description="Restart now to apply the change, or keep playing and restart later."
    confirmLabel="Restart now"
    cancelLabel="Later"
    onRespond={restart}
  >
    {#snippet status()}<RotateCw size={15} strokeWidth={1.8} /> Hardware acceleration{/snippet}
  </ConfirmationDialog>

  <ConfirmationDialog
    bind:this={disableDialog}
    id="disable-site"
    title={`Disable ${SITES[siteToDisable].name}?`}
    description="This closes the site while you’re playing. The clock won’t stop, so you could lose on time. Your sign-in and saved data will be kept."
    confirmLabel="Disable site"
    cancelLabel="Cancel"
    emphasizeCancel
    danger
    onRespond={(confirmed) => { if (confirmed) void disableSite(siteToDisable) }}
  >
    {#snippet status()}<Clock3 size={15} strokeWidth={1.8} /> Game in progress{/snippet}
  </ConfirmationDialog>

  <ConfirmationDialog
    bind:this={clearDialog}
    id="clear-site-data"
    title={`Clear ${siteName} data?`}
    description={playingOnSite
      ? `This signs you out in the middle of your game. The clock won’t stop, so you could lose on time. Everything ${siteName} saved in this app will be deleted.`
      : `You’ll be signed out, and everything ${siteName} saved in this app will be deleted. Your account and games aren’t affected.`}
    confirmLabel="Clear data"
    cancelLabel="Cancel"
    emphasizeCancel={playingOnSite}
    danger
    onRespond={clearSiteData}
  >
    {#snippet status()}
      {#if playingOnSite}
        <Clock3 size={15} strokeWidth={1.8} /> Game in progress
      {:else}
        <Trash2 size={15} strokeWidth={1.8} /> Site data
      {/if}
    {/snippet}
  </ConfirmationDialog>
{/if}

<style>
  .modal {
    position: fixed;
    inset: var(--cd-overlay-top) 0 0;
    z-index: 2000;
    display: grid;
    place-items: center;
    grid-template-rows: minmax(0, 1fr);
    padding: 16px 24px;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    border: 0;
    padding: 0;
    background: var(--cd-scrim);
    cursor: default;
    animation: fade 140ms ease;
  }

  .panel {
    position: relative;
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    width: min(800px, 100%);
    height: min(510px, 100%);
    background: var(--cd-surface);
    border: 1px solid var(--cd-border-strong);
    border-radius: var(--cd-radius-xl);
    box-shadow: var(--cd-shadow-modal);
    overflow: hidden;
    animation: rise 160ms ease;
  }

  .sidebar,
  .pane,
  [role="tablist"] {
    display: flex;
    flex-direction: column;
  }

  .sidebar {
    background: var(--cd-surface-raised);
    border-right: 1px solid var(--cd-border);
    padding: 0 12px 12px;
    overflow-y: auto;
  }

  h2 {
    margin: 0;
    font-size: var(--cd-font-size-2xl);
    font-weight: var(--cd-font-weight-semibold);
  }

  .sidebar h2,
  header {
    display: flex;
    align-items: center;
    min-height: 72px;
  }

  .sidebar h2 {
    padding-left: 12px;
  }

  [role="tablist"] {
    flex: 1;
    gap: var(--cd-space-1);
  }

  [role="tab"],
  .close,
  .action {
    display: flex;
    align-items: center;
    gap: var(--cd-space-3);
    padding: 0 12px;
    border: 0;
    border-radius: var(--cd-radius-md);
    background: transparent;
    color: var(--cd-text-muted);
    font: inherit;
    font-weight: var(--cd-font-weight-medium);
    cursor: pointer;
    transition: background var(--cd-transition), color var(--cd-transition);
  }

  [role="tab"] {
    min-height: 40px;
    transition: none;
  }

  [role="tab"]:last-child {
    margin-top: auto;
  }

  .version {
    margin-left: auto;
    font-size: var(--cd-font-size-sm);
    color: var(--cd-text-subtle);
  }

  .close {
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
  }

  [role="tab"]:hover,
  .close:hover {
    color: var(--cd-text);
    background: var(--cd-surface-hover);
  }

  [role="tab"][aria-selected="true"] {
    color: var(--cd-brand);
    background: color-mix(in srgb, var(--cd-brand) 12%, transparent);
  }

  button:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 2px;
  }

  header {
    justify-content: space-between;
    padding: 0 20px 0 28px;
  }

  .body {
    overflow-y: auto;
    padding: 0 28px 24px;
    scrollbar-color: var(--cd-text-subtle) transparent;
    scrollbar-width: thin;
  }

  section + section,
  .card + section {
    margin-top: var(--cd-space-5);
  }

  h3 {
    margin: 0 0 10px;
    font-size: var(--cd-font-size-md);
    font-weight: var(--cd-font-weight-semibold);
    color: var(--cd-text-muted);
  }

  .card {
    padding: 0 var(--cd-space-4);
    background: var(--cd-surface-raised);
    border-radius: var(--cd-radius-lg);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--cd-space-5);
    min-height: 76px;
    padding: 14px 0;
  }

  .row + .row,
  .action {
    border-top: 1px solid var(--cd-border);
  }

  .identity {
    display: flex;
    align-items: center;
    gap: var(--cd-space-3);
  }

  .row .button {
    flex: none;
    min-height: 32px;
  }

  .action {
    width: 100%;
    padding: 10px 0;
    border-radius: 0;
    color: var(--cd-text);
  }

  .action:hover:where(:enabled) {
    color: var(--cd-brand);
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .label {
    display: flex;
    align-items: center;
    gap: var(--cd-space-2);
    font-weight: var(--cd-font-weight-medium);
  }

  .beta {
    display: inline-flex;
    align-items: center;
    height: 16px;
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--cd-brand) 45%, transparent);
    border-radius: var(--cd-radius-pill);
    background: color-mix(in srgb, var(--cd-brand) 12%, transparent);
    color: var(--cd-brand-hover);
    font-size: var(--cd-font-size-2xs);
    font-weight: var(--cd-font-weight-bold);
    letter-spacing: 0.06em;
    line-height: 1;
    cursor: help;
  }

  p,
  .description {
    margin: 4px 0 0;
    font-size: var(--cd-font-size-md);
    color: var(--cd-text-muted);
    line-height: 1.45;
  }

  p {
    margin-top: var(--cd-space-3);
  }

  @keyframes fade {
    from {
      opacity: 0;
    }
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .panel,
    .backdrop {
      animation: none;
    }
  }

  @media (max-width: 720px) {
    .panel {
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }

    .sidebar {
      padding: 8px;
      border: 0;
    }

    .sidebar h2,
    .version {
      display: none;
    }

    [role="tablist"] {
      flex-flow: row wrap;
    }

    [role="tab"] {
      min-height: 34px;
      font-size: var(--cd-font-size-md);
    }

    .row {
      flex-wrap: wrap;
      gap: var(--cd-space-2);
    }
  }
</style>

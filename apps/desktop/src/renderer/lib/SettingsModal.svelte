<script lang="ts">
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import Clock3 from '@lucide/svelte/icons/clock-3'
  import Info from '@lucide/svelte/icons/info'
  import Keyboard from '@lucide/svelte/icons/keyboard'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import X from '@lucide/svelte/icons/x'
  import type { Settings } from '$shared/settings'
  import {
    normalizeShortcutKey,
    resolveShortcutChord,
    SHORTCUTS,
    type Shortcut,
    type ShortcutAction,
    type ShortcutBinding,
    SINGLE_SITE_SHORTCUTS,
    shortcutChordMatchesBinding
  } from '$shared/shortcuts'
  import { SITE_ORDER, SITES, type SiteId } from '$shared/sites'
  import { browser } from './browser.svelte'
  import ConfirmationDialog from './ConfirmationDialog.svelte'
  import Key from './Key.svelte'
  import ChessComMark from './marks/ChessComMark.svelte'
  import GitHubMark from './marks/GitHubMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'
  import { notices } from './notices.svelte'
  import { onboarding } from './onboarding.svelte'
  import { overlays, trapFocus } from './overlays.svelte'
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

  let restartDialog = $state<ConfirmationDialog>()
  let panel = $state<HTMLElement>()

  $effect(() => panel?.focus())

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

  interface EditingShortcut {
    command: ShortcutAction
    index: number
  }

  const shortcuts = $derived(singleSite ? SINGLE_SITE_SHORTCUTS : SHORTCUTS)
  const split = $derived(Math.ceil(shortcuts.length / 2))
  const shortcutColumns = $derived([shortcuts.slice(0, split), shortcuts.slice(split)])

  let showShortcuts = $state(false)
  let editingShortcut = $state<EditingShortcut | null>(null)
  let recordingError = $state('')

  const discordBetaNotice =
    'Discord status detection is still being tested and may sometimes be inaccurate.'

  const opponentBetaNotice =
    'Opponent detection is still being tested and some screens may still show their name.'

  const title = $derived(showShortcuts ? 'Keyboard shortcuts' : 'Settings')
  const hasShortcutOverrides = $derived(
    Object.keys(settings.current.shortcutOverrides).length > 0
  )

  $effect(() => {
    if (open) {
      showShortcuts = false
      editingShortcut = null
      recordingError = ''
      if (!updates.info) {
        void updates.loadInfo()
      }
    }
  })

  $effect(() => {
    const recording = open && showShortcuts && editingShortcut !== null
    window.api.shortcuts.setRecording(recording)

    return () => {
      if (recording) {
        window.api.shortcuts.setRecording(false)
      }
    }
  })

  function chordFor(shortcut: Shortcut, index: number) {
    return resolveShortcutChord(shortcut, index, settings.current.shortcutOverrides)
  }

  function isEditing(command: ShortcutAction, index: number): boolean {
    return editingShortcut?.command === command && editingShortcut.index === index
  }

  function beginEditing(command: ShortcutAction, index: number): void {
    editingShortcut = { command, index }
    recordingError = ''
  }

  function stopEditing(): void {
    editingShortcut = null
    recordingError = ''
  }

  function showSettings(): void {
    stopEditing()
    showShortcuts = false
  }

  async function setShortcutOverride(
    command: ShortcutAction,
    index: number,
    binding: ShortcutBinding | null
  ): Promise<void> {
    const shortcutOverrides = $state.snapshot(settings.current.shortcutOverrides)
    await settings.set('shortcutOverrides', {
      ...shortcutOverrides,
      [command]: {
        ...shortcutOverrides[command],
        [index]: binding
      }
    })
  }

  async function removeShortcut(command: ShortcutAction, index: number): Promise<void> {
    stopEditing()
    await setShortcutOverride(command, index, null)
  }

  async function resetAllShortcuts(): Promise<void> {
    stopEditing()
    await settings.set('shortcutOverrides', {})
  }

  function findConflict(
    command: ShortcutAction,
    index: number,
    binding: ShortcutBinding
  ): Shortcut | undefined {
    return SHORTCUTS.find((shortcut) =>
      shortcut.chords.some((_, candidateIndex) => {
        if (shortcut.command === command && candidateIndex === index) {
          return false
        }

        const chord = chordFor(shortcut, candidateIndex)
        return chord !== null && shortcutChordMatchesBinding(chord, binding)
      })
    )
  }

  async function recordShortcut(event: KeyboardEvent): Promise<void> {
    const editing = editingShortcut
    if (!editing || event.repeat) {
      return
    }

    if (event.key === 'Escape') {
      stopEditing()
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      await removeShortcut(editing.command, editing.index)
      return
    }

    if (['Alt', 'AltGraph', 'Control', 'Meta', 'Shift'].includes(event.key)) {
      return
    }

    if (event.metaKey) {
      recordingError = 'System key unsupported'
      return
    }

    const binding: ShortcutBinding = {
      key: normalizeShortcutKey(event.key),
      control: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey
    }
    const hasModifier = binding.control || binding.alt || binding.shift
    const isFunctionKey = /^F(?:[1-9]|1[0-2])$/.test(binding.key)

    if (!hasModifier && !isFunctionKey) {
      recordingError = 'Modifier required'
      return
    }

    const conflict = findConflict(editing.command, editing.index, binding)
    if (conflict) {
      recordingError = 'Not available'
      return
    }

    stopEditing()
    await setShortcutOverride(editing.command, editing.index, binding)
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!open) {
      return
    }

    if (editingShortcut) {
      event.preventDefault()
      event.stopPropagation()
      void recordShortcut(event)
      return
    }

    if (event.key === 'Escape') {
      onClose()
    } else if (event.key === 'Tab' && panel) {
      trapFocus(event, panel)
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet preference(key: SwitchKey, label: string, description: string, beta?: string)}
  <div class="row">
    <div class="info">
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
    aria-label={title}
    inert={overlays.dialogs.length > 0}
  >
    <button type="button" class="backdrop" aria-label="Close settings" onclick={onClose}></button>

    <div class="panel" tabindex="-1" bind:this={panel}>
      <header>
        <div class="heading">
          <h2>{title}</h2>
          {#if !showShortcuts && updates.info}
            <span class="version">v{updates.info.version}</span>
          {/if}
        </div>

        <div class="actions">
          {#if showShortcuts}
            <div class="messages" title="Show a brief message for shortcuts like mute and full screen">
              Shortcut messages
              <Toggle
                label="Shortcut messages"
                checked={settings.current.shortcutMessages}
                onchange={(value) => settings.set('shortcutMessages', value)}
              />
            </div>

            {#if hasShortcutOverrides}
              <button
                type="button"
                class="reset-all"
                title="Reset all shortcuts to their defaults"
                onclick={() => void resetAllShortcuts()}
              >
                Reset all
              </button>
            {/if}

            <button
              type="button"
              class="icon"
              title="Back to settings"
              aria-label="Back to settings"
              onclick={showSettings}
            >
              <ArrowLeft size={16} strokeWidth={1.8} />
            </button>
          {:else}
            <UpdateButton />

            <button
              type="button"
              class="icon"
              title="View on GitHub"
              aria-label="View Chess Desktop on GitHub"
              onclick={() => window.api.links.openRepository()}
            >
              <GitHubMark size={16} />
            </button>

            <button
              type="button"
              class="icon"
              title="Keyboard shortcuts"
              aria-label="Keyboard shortcuts"
              onclick={() => (showShortcuts = true)}
            >
              <Keyboard size={16} strokeWidth={1.8} />
            </button>
          {/if}

          <button type="button" class="icon" title="Close" aria-label="Close" onclick={onClose}>
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>
      </header>

      {#if showShortcuts}
        <div class="body settings-body">
          {#each shortcutColumns as column}
            <div class="card">
              {#each column as shortcut (shortcut.command)}
                <div
                  class="row shortcut-row"
                  class:editing={editingShortcut?.command === shortcut.command}
                >
                  <div class="info">
                    <div class="label">{shortcut.description}</div>
                    {#if editingShortcut?.command === shortcut.command}
                      <div class="recording-hint">Esc cancel · Del remove</div>
                    {/if}
                  </div>

                  <div class="shortcut-controls">
                    <div class="keys">
                      {#each shortcut.chords as _, index}
                        {@const chord = chordFor(shortcut, index)}
                        {#if index > 0}<span class="or">or</span>{/if}

                        {#if shortcut.customizable === false}
                          <span title="This shortcut is fixed">
                            <Key label={chord?.label ?? 'None'} />
                          </span>
                        {:else}
                          <button
                            type="button"
                            class="shortcut-key"
                            class:editing-slot={isEditing(shortcut.command, index)}
                            title={`Edit ${shortcut.description.toLowerCase()} shortcut`}
                            aria-label={`Edit ${shortcut.description.toLowerCase()} shortcut ${index + 1}`}
                            onclick={() => beginEditing(shortcut.command, index)}
                          >
                            {#if isEditing(shortcut.command, index)}
                              <span class="recorder" aria-live="polite">
                                {#if recordingError}
                                  <span class="error">{recordingError}</span>
                                {:else}
                                  <span>
                                    Press keys<span class="waiting-dots" aria-hidden="true">
                                      <span>.</span><span>.</span><span>.</span>
                                    </span>
                                  </span>
                                {/if}
                              </span>
                            {:else}
                              <Key label={chord?.label ?? 'None'} />
                            {/if}
                          </button>
                        {/if}
                      {/each}
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {/each}
        </div>
      {:else}
        <div class="body settings-body">
          <div class="column">
            <section>
              <h3>General</h3>
              <div class="card">
                {@render preference('alwaysOnTop', 'Always on top', 'Keep the window above other apps.')}
                {@render preference('notificationsEnabled', 'Game start notifications', 'Get notified when a game starts.')}
                {@render preference('moveNotifications', 'Move notifications', 'Get notified when it’s your move.')}
                {@render preference('automaticUpdates', 'Automatic updates', 'Download and install new versions in the background.')}
              </div>
            </section>
            <section>
              <h3>Performance</h3>
              <div class="card">
                {#if !singleSite}
                  {@render preference('keepSitesLoaded', 'Keep both sites loaded', 'Switch instantly. When off, the site you leave closes.')}
                {/if}
                {@render preference('hardwareAcceleration', 'Hardware acceleration', 'Use the GPU for graphics. Requires a restart.')}
              </div>
            </section>
            <section>
              <h3>Privacy</h3>
              <div class="card">
                {@render preference('anonymousErrorReporting', 'Send anonymous crash reports', 'Share technical errors without account, game or page data.')}
                <div class="row">
                  <div class="info">
                    <div class="label">Clear site data</div>
                    <div class="description">Sign out and delete saved data.</div>
                  </div>
                  <div class="sites">
                    {#each SITE_ORDER as site (site)}
                      {@const Mark = marks[site]}
                      <button
                        type="button"
                        class="site"
                        aria-label={`Clear ${SITES[site].name} data`}
                        disabled={browser.clearing !== null}
                        onclick={() => askToClear(site)}
                      ><Mark size={14} />{SITES[site].name}</button>
                    {/each}
                  </div>
                </div>
              </div>
            </section>
          </div>
          <div class="column">
            <section>
              <h3>Sites</h3>
              <div class="card">
                <div class="row">
                  {#each SITE_ORDER as site (site)}
                    {@const Mark = marks[site]}
                    <div class="site-option">
                      <div class="label"><Mark size={16} />{SITES[site].name}</div>
                      <Toggle
                        label={SITES[site].name}
                        checked={!singleSite || singleSite === site}
                        disabled={changingSite || singleSite === site}
                        onchange={(enabled) => toggleSite(site, enabled)}
                      />
                    </div>
                  {/each}
                </div>
                {#if singleSite}
                  <div class="description site-hint">At least one site must stay enabled.</div>
                {/if}
              </div>
            </section>
            <section>
              <h3>Gameplay</h3>
              <div class="card">
                {@render preference('hideOpponent', 'Hide opponent', "Hide your opponent’s name, avatar and rating.", opponentBetaNotice)}
                {@render preference('hideRatings', 'Hide ratings', "Hide both players’ ratings.")}
                {@render preference('hideChat', 'Hide chat', 'Hide game chat.')}
                {@render preference('numberedArrows', 'Number drawn arrows', 'Show the order of right-click arrows on the board.')}
              </div>
            </section>
            <section>
              <h3>Integrations</h3>
              <div class="card">
                {#if !singleSite}
                  {@render preference('reviewOnLichess', 'Review on Lichess', 'Offer a public import on finished Chess.com games.')}
                {/if}
                {@render preference('discordRpcEnabled', 'Discord Rich Presence', 'Share your activity and site on Discord.', discordBetaNotice)}
              </div>
            </section>
            {#if updates.info?.development}
              <section>
                <h3>Developer</h3>
                <div class="card">
                  <div class="row">
                    <div class="info">
                      <div class="label">Simulate update</div>
                      <div class="description">Preview an update without installing it.</div>
                    </div>
                    <Toggle label="Simulate update" checked={updates.simulating} onchange={(enabled) => updates.simulate(enabled)} />
                  </div>
                  <button type="button" class="developer" disabled={updates.loadingNotes}
                    onclick={async () => {
                      await updates.showNotes()
                      onClose()
                    }}>
                    <Info size={15} />{updates.loadingNotes ? 'Loading…' : "Show what's new"}
                  </button>
                  <button type="button" class="developer" onclick={() => onboarding.start(true)}>
                    <RotateCw size={15} />Replay introduction
                  </button>
                </div>
              </section>
            {/if}
          </div>
        </div>
      {/if}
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
    width: min(860px, 100%);
    max-height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--cd-surface);
    border: 1px solid var(--cd-border);
    border-radius: var(--cd-radius-xl);
    box-shadow: var(--cd-shadow-modal);
    overflow: hidden;
    outline: none;
    animation: rise 160ms ease;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px 6px 16px;
  }

  h2 {
    margin: 0;
    font-size: var(--cd-font-size-xl);
    font-weight: var(--cd-font-weight-semibold);
  }

  .heading {
    display: flex;
    align-items: baseline;
    gap: var(--cd-space-2);
  }

  .version {
    color: var(--cd-text-subtle);
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-medium);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--cd-space-1);
  }

  .icon {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: var(--cd-text-muted);
    cursor: pointer;
    transition: background var(--cd-transition), color var(--cd-transition);
  }

  .icon:hover {
    background: var(--cd-surface-hover);
    color: var(--cd-text);
  }

  .messages {
    display: flex;
    align-items: center;
    gap: var(--cd-space-2);
    margin-right: var(--cd-space-2);
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
  }

  .reset-all {
    height: 28px;
    padding: 0 9px;
    border: 0;
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: var(--cd-text-muted);
    font-family: inherit;
    font-size: var(--cd-font-size-sm);
    cursor: pointer;
    transition: background var(--cd-transition), color var(--cd-transition);
  }

  .reset-all:hover {
    background: var(--cd-surface-hover);
    color: var(--cd-text);
  }

  .reset-all:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 2px;
  }

  .body {
    padding: 0 16px 16px;
    overflow-y: auto;
    scrollbar-color: var(--cd-text-subtle) transparent;
    scrollbar-width: thin;
  }

  .body::-webkit-scrollbar {
    width: 8px;
  }

  .body::-webkit-scrollbar-track {
    background: transparent;
  }

  .body::-webkit-scrollbar-thumb {
    border: 2px solid transparent;
    border-radius: var(--cd-radius-pill);
    background: var(--cd-border);
    background-clip: content-box;
  }

  .body::-webkit-scrollbar-thumb:hover {
    background: var(--cd-text-subtle);
    background-clip: content-box;
  }

  .settings-body {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  section + section {
    margin-top: 14px;
  }

  h3 {
    margin: 0 0 6px 4px;
    font-size: var(--cd-font-size-md);
    font-weight: var(--cd-font-weight-medium);
    color: var(--cd-text-muted);
  }

  .card {
    padding: 2px 12px;
    background: var(--cd-surface-raised);
    border-radius: var(--cd-radius-lg);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 54px;
    padding: 7px 0;
  }

  .card .row + .row {
    border-top: 1px solid var(--cd-border);
  }

  @media (max-height: 800px) {
    .row {
      min-height: 45px;
      padding-block: 4px;
    }

    section + section {
      margin-top: 8px;
    }
  }

  .site-option {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: space-between;
  }

  .site-option + .site-option {
    border-left: 1px solid var(--cd-border);
    padding-left: 12px;
  }

  .site-hint {
    padding-bottom: 10px;
  }

  .sites {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
  }

  .site {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--cd-border);
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-medium);
    cursor: pointer;
    transition: background var(--cd-transition), color var(--cd-transition);
  }

  .site:hover:where(:enabled) {
    background: var(--cd-surface-hover);
    color: var(--cd-text);
  }

  .site:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .site:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 2px;
  }

  .developer {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 8px;
    background: transparent;
    border: 0;
    border-top: 1px solid var(--cd-border);
    color: var(--cd-text);
    cursor: pointer;
    padding: 10px 0;
    font: inherit;
  }

  .developer:hover {
    color: var(--cd-brand);
  }

  .info {
    min-width: 0;
  }

  .shortcut-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    width: 100%;
    min-height: 49px;
    background: transparent;
    color: var(--cd-text);
    transition: background var(--cd-transition);
  }

  .shortcut-row.editing {
    background: var(--cd-surface-raised);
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

  .keys {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--cd-space-1);
  }

  .shortcut-controls {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    max-width: 220px;
  }

  .shortcut-key {
    display: flex;
    padding: 2px;
    border: 0;
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .shortcut-key:hover,
  .shortcut-key:focus-visible {
    background: var(--cd-accent-soft);
  }

  .shortcut-key:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 1px;
  }

  .shortcut-key.editing-slot {
    padding: 0;
  }

  .recorder {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-height: 26px;
    max-width: 112px;
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid var(--cd-accent);
    border-radius: var(--cd-radius-sm);
    background: var(--cd-surface-raised);
    box-shadow: 0 0 0 2px var(--cd-accent-soft);
    color: var(--cd-accent);
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-semibold);
    overflow-wrap: anywhere;
    text-align: center;
  }

  .recorder > span {
    display: block;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    white-space: normal;
    word-break: break-word;
  }

  .recorder .error {
    color: var(--cd-danger);
  }

  .waiting-dots {
    display: inline-flex;
  }

  .waiting-dots span {
    opacity: 0.25;
    animation: waiting-dot 1.2s ease-in-out infinite;
  }

  .waiting-dots span:nth-child(2) {
    animation-delay: 150ms;
  }

  .waiting-dots span:nth-child(3) {
    animation-delay: 300ms;
  }

  .recording-hint {
    margin-top: 2px;
    color: var(--cd-text-subtle);
    font-size: var(--cd-font-size-xs);
    font-weight: var(--cd-font-weight-regular);
    line-height: 16px;
  }

  .or {
    font-size: var(--cd-font-size-sm);
    color: var(--cd-text-subtle);
  }

  .description {
    margin-top: 2px;
    font-size: var(--cd-font-size-sm);
    color: var(--cd-text-muted);
    line-height: 16px;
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

  @keyframes waiting-dot {
    40% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .panel,
    .backdrop {
      animation: none;
    }

    .waiting-dots span {
      opacity: 1;
      animation: none;
    }
  }

  @media (max-width: 700px) {
    .panel {
      width: min(520px, 100%);
    }

    .settings-body {
      grid-template-columns: 1fr;
    }
  }

</style>

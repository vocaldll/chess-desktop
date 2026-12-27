<script lang="ts">
  import Blocks from '@lucide/svelte/icons/blocks'
  import ChessKnight from '@lucide/svelte/icons/chess-knight'
  import Clock3 from '@lucide/svelte/icons/clock-3'
  import ExternalLink from '@lucide/svelte/icons/external-link'
  import Gauge from '@lucide/svelte/icons/gauge'
  import Globe from '@lucide/svelte/icons/globe'
  import Info from '@lucide/svelte/icons/info'
  import Keyboard from '@lucide/svelte/icons/keyboard'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import Search from '@lucide/svelte/icons/search'
  import ShieldCheck from '@lucide/svelte/icons/shield-check'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import Users from '@lucide/svelte/icons/users'
  import Volume2 from '@lucide/svelte/icons/volume-2'
  import VolumeX from '@lucide/svelte/icons/volume-x'
  import X from '@lucide/svelte/icons/x'
  import type { Component, Snippet } from 'svelte'
  import type { GameAlert } from '$shared/ipc-channels'
  import type { DiscordTimer, Settings } from '$shared/settings'
  import { resolveShortcutChords, SHORTCUTS } from '$shared/shortcuts'
  import { SITE_ORDER, SITES, type SiteId } from '$shared/sites'
  import icon from '../../../resources/icon.png'
  import AccountSettings from './AccountSettings.svelte'
  import { accounts } from './accounts.svelte'
  import { activeGame } from './active-game.svelte'
  import ConfirmationDialog from './ConfirmationDialog.svelte'
  import DiscordPreview from './DiscordPreview.svelte'
  import Key from './Key.svelte'
  import ChessComMark from './marks/ChessComMark.svelte'
  import GitHubMark from './marks/GitHubMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'
  import { notices } from './notices.svelte'
  import { onboarding } from './onboarding.svelte'
  import { overlays, trapFocus } from './overlays.svelte'
  import Segmented from './Segmented.svelte'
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
    { name: 'Accounts', icon: Users },
    { name: 'Gameplay', icon: ChessKnight },
    { name: 'Integrations', icon: Blocks },
    { name: 'Performance', icon: Gauge },
    { name: 'Privacy', icon: ShieldCheck },
    { name: 'Keyboard shortcuts', icon: Keyboard },
    { name: 'About', icon: Info }
  ] as const

  let selected = $state(0)
  const category = $derived(categories[selected].name)
  let search = $state<HTMLInputElement>()
  let query = $state('')
  const terms = $derived(query.trim().toLowerCase().split(/\s+/).filter(Boolean))
  const searching = $derived(terms.length > 0)
  const findShortcut = SHORTCUTS.find(({ command }) => command === 'find')
  const searchKey = $derived(
    findShortcut && resolveShortcutChords(findShortcut, settings.current.shortcutOverrides)[0]?.label
  )

  function matches(...fields: string[]): boolean {
    const text = fields.join(' ').toLowerCase()
    return terms.every((term) => text.includes(term))
  }

  export function showCategory(name: Category): void {
    query = ''
    selected = categories.findIndex((item) => item.name === name)
  }

  function clearSearch(): void {
    query = ''
    search?.focus()
  }

  $effect(() => {
    if (!open) return
    return window.api.shortcuts.onCommand((command) => {
      if (command !== 'find') return
      search?.focus()
      search?.select()
    })
  })

  let tabs = $state<HTMLButtonElement[]>([])
  let panel = $state<HTMLElement>()

  $effect(() => {
    if (panel) tabs[selected]?.focus()
  })

  $effect(() => {
    if (!open) query = ''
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
    query = ''
    event.preventDefault()
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!panel) return
    if (event.key === 'Escape') {
      if (query) {
        event.preventDefault()
        clearSearch()
      } else {
        onClose()
      }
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

  async function setKeepSitesLoaded(value: boolean): Promise<void> {
    const background = settings.enabledSites.find((site) => site !== settings.current.activeSite)
    if (!value && background && (await window.api.webview.isPlaying(background))) {
      activeGame.reportGame(background)
      return
    }
    await settings.set('keepSitesLoaded', value)
  }

  function setPreference(key: SwitchKey, value: boolean): Promise<void> {
    if (key === 'hardwareAcceleration') return setHardwareAcceleration(value)
    if (key === 'keepSitesLoaded') return setKeepSitesLoaded(value)
    return settings.set(key, value)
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
  const accountsToClear = $derived(settings.current.accounts[siteToClear].list.length)

  async function askToClear(site: SiteId): Promise<void> {
    playingOnSite = await window.api.webview.isPlaying(site)
    siteToClear = site
    clearDialog?.show()
  }

  async function clearSiteData(confirmed: boolean): Promise<void> {
    if (!confirmed) return
    const name = siteName
    try {
      await accounts.clearData(siteToClear)
      notices.report('ready', `${name} data cleared`)
    } catch {
      notices.report('error', `Couldn't clear ${name} data. Try again.`)
    }
  }

  const soundLabel = 'Play system sound'

  const discordBetaNotice =
    'Discord status detection is still being tested and may sometimes be inaccurate.'

  const opponentBetaNotice =
    'Opponent detection is still being tested and some screens may still show their name.'

  const PRIVACY_SWITCHES = { hideOpponent: 'Hide opponent', hideRatings: 'Hide ratings' } as const

  const discordTimers: { value: DiscordTimer; label: string }[] = [
    { value: 'app', label: 'App' },
    { value: 'game', label: 'Game' },
    { value: 'off', label: 'Off' }
  ]

  type Category = (typeof categories)[number]['name']

  interface Preference {
    key: SwitchKey
    label: string
    description: string
    beta?: string
    requiresBothSites?: boolean
    requires?: SwitchKey[]
    overriddenBy?: (keyof typeof PRIVACY_SWITCHES)[]
    notification?: { alert: GameAlert; sound: SwitchKey }
  }

  type Item =
    | Preference
    | { label: string; description?: string; content: Snippet<[string]> }
    | { label: string; site: SiteId }

  interface Group {
    category: Category
    title?: string
    items: Item[]
    note?: string
    aside?: Component
    development?: boolean
  }

  const sites = SITE_ORDER.map((site) => ({ site, label: SITES[site].name }))

  const groups: Group[] = [
    {
      category: 'General',
      title: 'Window',
      items: [
        {
          key: 'alwaysOnTop',
          label: 'Always on top',
          description: 'Keep Chess Desktop above other windows.'
        }
      ]
    },
    {
      category: 'General',
      title: 'Notifications',
      items: [
        {
          key: 'notificationsEnabled',
          label: 'Game start notifications',
          description: 'Get notified when a game starts in the background.',
          notification: { alert: 'start', sound: 'notificationSound' }
        },
        {
          key: 'moveNotifications',
          label: 'Move notifications',
          description: 'Get notified when it’s your turn.',
          notification: { alert: 'move', sound: 'moveNotificationSound' }
        }
      ],
      note: 'If a test doesn’t appear, check Do Not Disturb and your system’s notification settings.'
    },
    {
      category: 'Sites',
      title: 'Enabled sites',
      items: sites,
      note: 'Turning off a site closes it without signing you out. Keep at least one site enabled.'
    },
    {
      category: 'Sites',
      title: 'Game review',
      items: [
        {
          key: 'reviewOnLichess',
          label: 'Review on Lichess',
          description: 'Offer to import finished Chess.com games publicly on Lichess for computer analysis.',
          requiresBothSites: true
        }
      ]
    },
    {
      category: 'Accounts',
      items: [
        {
          label: 'Accounts',
          description: 'Add, rename, remove or switch',
          content: accountList
        }
      ],
      note: 'Click the current site’s icon in the title bar to switch accounts. Accounts don’t share sign-ins or site data, but a site can still see that they use the same device and internet connection.'
    },
    {
      category: 'Gameplay',
      title: 'Players and chat',
      items: [
        {
          key: 'hideOpponent',
          label: PRIVACY_SWITCHES.hideOpponent,
          description: "Hide your opponent’s name, avatar and rating.",
          beta: opponentBetaNotice
        },
        {
          key: 'hideRatings',
          label: PRIVACY_SWITCHES.hideRatings,
          description: "Hide both players’ ratings."
        },
        {
          key: 'hideChat',
          label: 'Hide chat',
          description: 'Hide the chat during games.'
        }
      ]
    },
    {
      category: 'Gameplay',
      title: 'Board',
      items: [
        {
          key: 'numberedArrows',
          label: 'Number drawn arrows',
          description: 'Number right-click arrows in the order you draw them.'
        }
      ]
    },
    {
      category: 'Integrations',
      title: 'Discord',
      items: [
        {
          key: 'discordRpcEnabled',
          label: 'Discord Rich Presence',
          description: 'Show your activity on your Discord profile.',
          beta: discordBetaNotice
        },
        {
          key: 'discordActivity',
          label: 'Activity',
          description: 'For example, Puzzles.',
          requires: ['discordRpcEnabled']
        },
        {
          key: 'discordGameMode',
          label: 'Game mode',
          description: 'For example, Rapid 10+5.',
          requires: ['discordRpcEnabled', 'discordActivity']
        },
        {
          key: 'discordOwnRating',
          label: 'Your rating',
          description: 'In games and rated puzzles.',
          requires: ['discordRpcEnabled', 'discordActivity'],
          overriddenBy: ['hideRatings']
        },
        {
          key: 'discordOpponentName',
          label: 'Opponent’s name',
          description: 'Show who you’re playing.',
          requires: ['discordRpcEnabled', 'discordActivity'],
          overriddenBy: ['hideOpponent']
        },
        {
          key: 'discordOpponentRating',
          label: 'Opponent’s rating',
          description: 'Show their rating.',
          requires: ['discordRpcEnabled', 'discordActivity'],
          overriddenBy: ['hideOpponent', 'hideRatings']
        },
        {
          label: 'Timer',
          content: discordTimer
        }
      ],
      aside: DiscordPreview
    },
    {
      category: 'Performance',
      items: [
        {
          key: 'hardwareAcceleration',
          label: 'Hardware acceleration',
          description: 'Use the GPU for graphics. Requires a restart.'
        },
        {
          key: 'keepSitesLoaded',
          label: 'Keep both sites loaded',
          description: 'Switch instantly and keep your page. When off, the site you leave closes, so you can’t switch during a game.',
          requiresBothSites: true
        }
      ]
    },
    {
      category: 'Privacy',
      title: 'Crash reports',
      items: [
        {
          key: 'anonymousErrorReporting',
          label: 'Send anonymous crash reports',
          description: 'Share technical errors without account, game or page data.'
        }
      ]
    },
    {
      category: 'Privacy',
      title: 'Clear site data',
      items: sites,
      note: 'This signs you out of all accounts on the site on this device. Your accounts and game history stay on the site.'
    },
    {
      category: 'Keyboard shortcuts',
      title: 'Messages',
      items: [
        {
          key: 'shortcutMessages',
          label: 'Shortcut messages',
          description: 'Show a brief message for shortcuts like mute and full screen.'
        }
      ]
    },
    {
      category: 'About',
      items: [
        { label: 'Chess Desktop', description: 'Version, check for updates', content: version },
        {
          key: 'automaticUpdates',
          label: 'Automatic updates',
          description: 'Download and install new versions in the background.'
        },
        { label: "What's new", content: whatsNew },
        { label: 'View on GitHub', content: repository }
      ]
    },
    {
      category: 'About',
      title: 'Developer',
      development: true,
      items: [
        { label: 'Simulate update', content: simulateUpdate },
        { label: 'Replay introduction', content: replay }
      ]
    }
  ]

  const visibleGroups = $derived.by(() => {
    const visible: Group[] = []
    for (const group of groups) {
      if (!searching && category !== group.category) continue
      if (group.development && !updates.info?.development) continue

      const items = group.items.filter((item) => {
        if ('key' in item && item.requiresBothSites && singleSite) return false
        const description = 'description' in item ? item.description : ''
        const sound = 'notification' in item ? soundLabel : ''
        return matches(group.category, group.title ?? '', item.label, description ?? '', sound)
      })
      if (items.length) visible.push({ ...group, items })
    }
    return visible
  })
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet siteRow(site: SiteId, category: Category)}
  {const Mark = $derived(marks[site])}
  <div class="row">
    <div class="identity">
      <Mark size={24} />
      <div class="label">{SITES[site].name}</div>
    </div>
    {#if category === 'Sites'}
      <Toggle
        label={SITES[site].name}
        checked={!singleSite || singleSite === site}
        disabled={changingSite || singleSite === site}
        onchange={(enabled) => toggleSite(site, enabled)}
      />
    {:else}
      <button
        type="button"
        class="button"
        aria-label={`Clear ${SITES[site].name} data`}
        disabled={accounts.clearing !== null}
        onclick={() => askToClear(site)}
      >{accounts.clearing === site ? 'Clearing…' : 'Clear data'}</button>
    {/if}
  </div>
{/snippet}

{#snippet discordTimer(label: string)}
  <div class="row compact timer">
    <div class="label">{label}</div>
    <Segmented
      {label}
      options={discordTimers}
      value={settings.current.discordTimer}
      disabled={!settings.current.discordRpcEnabled}
      onchange={(value) => settings.set('discordTimer', value)}
    />
  </div>
{/snippet}

{#snippet preference({key, label, description, beta, notification, requires, overriddenBy}: Preference)}
  {const override = $derived(overriddenBy?.find((other) => settings.current[other]))}
  <div class={['row', { compact: requires }]}>
    <div>
      <div class="label">
        {label}
        {#if beta}
          <span class="beta" role="note" title={beta} aria-label={`Beta: ${beta}`}>BETA</span>
        {/if}
      </div>
      <div class="description">
        {override ? `Off while ${PRIVACY_SWITCHES[override]} is on.` : description}
      </div>
    </div>
    <div class="controls">
      {#if notification}
        {const { alert, sound } = $derived(notification)}
        {const audible = $derived(settings.current[sound])}
        <button
          type="button"
          class="button"
          aria-label={`Test ${label.toLowerCase()}`}
          onclick={() => window.api.notifications.test(alert)}
        >Test</button>
        <button
          type="button"
          class="sound"
          title={soundLabel}
          aria-label={`${soundLabel} for ${label.toLowerCase()}`}
          aria-pressed={audible}
          disabled={!settings.current[key]}
          onclick={() => settings.set(sound, !audible)}
        >
          {#if audible}<Volume2 size={16} strokeWidth={1.8} />{:else}<VolumeX size={16} strokeWidth={1.8} />{/if}
        </button>
      {/if}
      <Toggle
        {label}
        checked={settings.current[key] && !override}
        disabled={Boolean(override) || requires?.some((other) => !settings.current[other])}
        onchange={(value) => setPreference(key, value)}
      />
    </div>
  </div>
{/snippet}

{#snippet accountList(_label: string)}
  <AccountSettings />
{/snippet}

{#snippet version(label: string)}
  <div class="row">
    <div class="identity">
      <img src={icon} width="48" height="48" alt="" />
      <div>
        <div class="label">{label}</div>
        {#if updates.info}
          <div class="description">Version {updates.info.version}</div>
        {/if}
      </div>
    </div>
    <UpdateButton />
  </div>
{/snippet}

{#snippet repository(label: string)}
  <button type="button" class="action" onclick={() => window.api.links.openRepository()}>
    <GitHubMark size={16} /> {label}
    <ExternalLink size={14} />
  </button>
{/snippet}

{#snippet simulateUpdate(label: string)}
  <div class="row">
    <div>
      <div class="label">{label}</div>
      <div class="description">Preview an update without installing it.</div>
    </div>
    <Toggle {label} checked={updates.simulating} onchange={(enabled) => updates.simulate(enabled)} />
  </div>
{/snippet}

{#snippet whatsNew(label: string)}
  <button type="button" class="action" disabled={updates.loadingNotes}
    onclick={async () => {
      await updates.reopenNotes()
      if (updates.notesRequested) onClose()
    }}>
    <Info size={16} />{updates.loadingNotes ? 'Loading…' : label}
  </button>
{/snippet}

{#snippet replay(label: string)}
  <button type="button" class="action" onclick={() => onboarding.start(true)}>
    <RotateCw size={16} />{label}
  </button>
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
        <div class="search">
          <Search size={16} strokeWidth={1.8} />
          <input
            type="search"
            aria-label="Search settings"
            placeholder="Search settings"
            bind:this={search}
            bind:value={query}
          />
          {#if query}
            <button type="button" class="close" aria-label="Clear search" onclick={clearSearch}>
              <X size={14} />
            </button>
          {:else if searchKey}
            <Key label={searchKey} />
          {/if}
        </div>
        <div role="tablist" aria-label="Settings categories" aria-orientation="vertical">
          {#each categories as item, index (item.name)}
            {const Icon = $derived(item.icon)}
            <button
              type="button"
              role="tab"
              id="settings-tab-{index}"
              aria-controls="settings-pane"
              aria-selected={!searching && selected === index}
              tabindex={selected === index ? 0 : -1}
              bind:this={tabs[index]}
              onclick={() => {
                query = ''
                selected = index
              }}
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

      <div
        class="pane"
        role="tabpanel"
        id="settings-pane"
        aria-labelledby={searching ? 'settings-heading' : `settings-tab-${selected}`}
      >
        <header>
          <h2 id="settings-heading">{searching ? 'Search results' : category}</h2>
          <button type="button" class="close" title="Close" aria-label="Close" onclick={onClose}>
            <X size={18} strokeWidth={1.8} />
          </button>
        </header>

        {#key searching ? `search:${query}` : category}
          <div class="body">
            {#each visibleGroups as group}
              <section>
                {#if searching || group.title}
                  <h3>{searching ? [group.category, group.title].filter(Boolean).join(' / ') : group.title}</h3>
                {/if}
                <div class="columns">
                  <div class="card">
                    {#each group.items as item (item.label)}
                      {#if 'site' in item}
                        {@render siteRow(item.site, group.category)}
                      {:else if 'key' in item}
                        {@render preference(item)}
                      {:else}
                        {@render item.content(item.label)}
                      {/if}
                    {/each}
                  </div>
                  {#if group.aside && !searching}
                    <div class="aside"><group.aside /></div>
                  {/if}
                </div>
                {#if group.note}<p>{group.note}</p>{/if}
              </section>
            {/each}
            {#if searching || category === 'Keyboard shortcuts'}
              <ShortcutSettings {matches} {searching} />
            {/if}
            {#if searching}
              <p class="empty" role="status">No settings found. Try a different search.</p>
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
      : `You’ll be signed out${accountsToClear > 1 ? ` of all ${accountsToClear} accounts` : ''}, and everything ${siteName} saved in this app will be deleted. Your account and games aren’t affected.`}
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
    grid-template: min(92%, 800px) / min(92%, 1180px);
    place-content: center;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    border: 0;
    padding: 0;
    background: var(--cd-spotlight);
    cursor: default;
    animation: fade 140ms ease;
  }

  .panel {
    position: relative;
    display: grid;
    grid-template-columns: 260px minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    background: var(--cd-backdrop);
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
    border-right: 1px solid var(--cd-border);
    padding: 0 14px 14px;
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
    padding-left: 14px;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 36px;
    margin-bottom: 16px;
    padding: 0 7px 0 13px;
    border: 1px solid var(--cd-border-strong);
    border-radius: var(--cd-radius-md);
    background: var(--cd-surface);
    color: var(--cd-text-muted);
  }

  .search:focus-within {
    border-color: var(--cd-focus-ring);
  }

  .search input {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--cd-text);
    font: inherit;
    font-size: var(--cd-font-size-md);
  }

  .search input::placeholder {
    color: var(--cd-text-muted);
  }

  .search input::-webkit-search-cancel-button {
    display: none;
  }

  [role="tablist"] {
    flex: 1;
    gap: var(--cd-space-1);
  }

  [role="tab"],
  .close,
  .sound,
  .action {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0 14px;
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

  .close,
  .sound {
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
  }

  .search .close {
    width: 24px;
    height: 24px;
  }

  [role="tab"]:hover,
  .close:hover,
  .sound:hover:where(:enabled),
  .sound[aria-pressed="true"] {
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

  .pane {
    --content-inset: max(32px, (100% - 820px) / 2);
  }

  header {
    justify-content: space-between;
    padding: 0 24px 0 var(--content-inset);
  }

  .body {
    overflow-y: auto;
    padding: 0 var(--content-inset) 28px;
  }

  .body > :global(section + section) {
    margin-top: 28px;
  }

  .empty:not(:only-child) {
    display: none;
  }

  .body :global(h3) {
    margin: 0 0 12px;
    font-size: var(--cd-font-size-md);
    font-weight: var(--cd-font-weight-semibold);
    color: var(--cd-text-muted);
  }

  .columns {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 20px;
  }

  .aside {
    position: sticky;
    top: 0;
    flex: 1 0 280px;
    min-width: 0;
  }

  .card {
    flex: 999 1 300px;
    min-width: 0;
    padding: 0 18px;
    background: var(--cd-surface-raised);
    border-radius: var(--cd-radius-lg);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 28px;
    min-height: 76px;
    padding: 14px 0;
  }

  .row.compact {
    min-height: 0;
    padding: 8px 0;
  }

  .timer {
    flex-wrap: wrap;
    gap: 8px;
  }

  .row + .row,
  .action:where(:not(:first-child)) {
    border-top: 1px solid var(--cd-border);
  }

  .identity,
  .controls {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .row .button {
    flex: none;
    min-height: 32px;
  }

  .row :global(.update-check) {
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
    margin-top: 14px;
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

  @media (max-width: 800px) {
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

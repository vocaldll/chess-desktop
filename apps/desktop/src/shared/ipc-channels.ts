export const IPC = {
  window: {
    minimize: 'window:minimize',
    toggleMaximize: 'window:toggle-maximize',
    close: 'window:close',
    restart: 'window:restart',
    closeRequested: 'window:close-requested',
    respondToClose: 'window:respond-to-close',
    isMaximized: 'window:is-maximized',
    maximizeChanged: 'window:maximize-changed',
    fullscreenChanged: 'window:fullscreen-changed',
  },
  shortcuts: {
    triggered: 'shortcuts:triggered',
    recording: 'shortcuts:recording',
  },
  settings: {
    getAll: 'settings:get-all',
    startupAcceleration: 'settings:startup-acceleration',
    set: 'settings:set',
  },
  accounts: {
    showMenu: 'accounts:show-menu',
    chosen: 'accounts:chosen',
  },
  audio: {
    setVolume: 'audio:set-volume',
  },
  links: {
    signInGuide: 'links:sign-in-guide',
    accountSettings: 'links:account-settings',
    openRepository: 'links:open-repository',
  },
  webview: {
    signInHelp: 'webview:sign-in-help',
    canUnload: 'webview:can-unload',
    gameBlockingSwitch: 'webview:game-blocking-switch',
    openLink: 'webview:open-link',
    isPlaying: 'webview:is-playing',
    clearData: 'webview:clear-data',
    loadStart: 'webview:load-start',
    loadStop: 'webview:load-stop',
  },
  activeGame: {
    isPlaying: 'active-game:is-playing',
    playingChanged: 'active-game:playing-changed',
  },
  notifications: {
    test: 'notifications:test',
  },
  downloads: {
    showInFolder: 'downloads:show-in-folder',
  },
  notices: {
    show: 'notices:show',
  },
  reviewOnLichess: {
    start: 'review-on-lichess:start',
  },
  updates: {
    info: 'updates:info',
    notes: 'updates:notes',
    openLink: 'updates:open-link',
    check: 'updates:check',
    available: 'updates:available',
    download: 'updates:download',
    failed: 'updates:failed',
    downloaded: 'updates:downloaded',
    install: 'updates:install',
    installFailed: 'updates:install-failed',
  },
} as const

export type GameAlert = 'start' | 'move'

export interface AppNotice {
  icon: 'error' | 'copied' | 'saved'
  title: string
}

export interface ReleaseNotes {
  version: string
  html: string
}

export interface AppUpdateInfo {
  development: boolean
  version: string
  canCheck: boolean
  pendingUpdate: PendingUpdate | null
  downloadedVersion: string | null
}

export type PendingUpdate = { status: 'available' | 'downloading'; version: string }

export type AppUpdateCheckResult =
  { status: 'current' } | PendingUpdate | { status: 'unsupported' } | { status: 'error' }

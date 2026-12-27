import { hookupIpc as hookupSentryIpc } from '@sentry/electron/preload-namespaced'
import { contextBridge, ipcRenderer } from 'electron'
import type { AccountChoice } from '../shared/accounts'
import {
  type AppNotice,
  type AppUpdateCheckResult,
  type AppUpdateInfo,
  type GameAlert,
  IPC,
  type ReleaseNotes,
} from '../shared/ipc-channels'
import type { SettingKey, Settings } from '../shared/settings'
import type { ShortcutCommand } from '../shared/shortcuts'
import type { SignInProvider, SiteId, SiteLink } from '../shared/sites'

type Unsubscribe = () => void

hookupSentryIpc()

function subscribe<T>(channel: string, listener: (payload: T) => void): Unsubscribe {
  const handler = (_event: Electron.IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api = {
  window: {
    minimize: (): void => ipcRenderer.send(IPC.window.minimize),
    toggleMaximize: (): void => ipcRenderer.send(IPC.window.toggleMaximize),
    restart: (): void => ipcRenderer.send(IPC.window.restart),
    close: (): void => ipcRenderer.send(IPC.window.close),
    onCloseRequested: (listener: () => void): Unsubscribe =>
      subscribe(IPC.window.closeRequested, listener),
    respondToClose: (confirmed: boolean): void =>
      ipcRenderer.send(IPC.window.respondToClose, confirmed),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke(IPC.window.isMaximized),
    onMaximizeChange: (listener: (isMaximized: boolean) => void): Unsubscribe =>
      subscribe(IPC.window.maximizeChanged, listener),
    onFullscreenChange: (listener: (isFullscreen: boolean) => void): Unsubscribe =>
      subscribe(IPC.window.fullscreenChanged, listener),
  },
  activeGame: {
    isPlaying: (): Promise<boolean> => ipcRenderer.invoke(IPC.activeGame.isPlaying),
    onPlayingChange: (listener: (playing: boolean) => void): Unsubscribe =>
      subscribe(IPC.activeGame.playingChanged, listener),
  },
  shortcuts: {
    onCommand: (listener: (command: ShortcutCommand) => void): Unsubscribe =>
      subscribe(IPC.shortcuts.triggered, listener),
    setRecording: (recording: boolean): void =>
      ipcRenderer.send(IPC.shortcuts.recording, recording),
  },
  settings: {
    startupAcceleration: (): Promise<boolean> =>
      ipcRenderer.invoke(IPC.settings.startupAcceleration),
    getAll: (): Promise<Settings> => ipcRenderer.invoke(IPC.settings.getAll),
    set: <K extends SettingKey>(key: K, value: Settings[K]): Promise<Settings> =>
      ipcRenderer.invoke(IPC.settings.set, key, value),
  },
  accounts: {
    showMenu: (site: SiteId, x: number, y: number): void =>
      ipcRenderer.send(IPC.accounts.showMenu, site, x, y),
    onChosen: (listener: (choice: AccountChoice) => void): Unsubscribe =>
      subscribe(IPC.accounts.chosen, listener),
  },
  audio: {
    setVolume: (percent: number): void => ipcRenderer.send(IPC.audio.setVolume, percent),
  },
  links: {
    signInGuide: (): void => ipcRenderer.send(IPC.links.signInGuide),
    accountSettings: (): void => ipcRenderer.send(IPC.links.accountSettings),
    openRepository: (): void => ipcRenderer.send(IPC.links.openRepository),
  },
  webview: {
    canUnload: (site: SiteId): Promise<boolean> => ipcRenderer.invoke(IPC.webview.canUnload, site),
    gameBlockingSwitch: (site: SiteId): Promise<SiteId | null> =>
      ipcRenderer.invoke(IPC.webview.gameBlockingSwitch, site),
    isPlaying: (site: SiteId): Promise<boolean> => ipcRenderer.invoke(IPC.webview.isPlaying, site),
    clearData: (site: SiteId, accountId?: string): Promise<void> =>
      ipcRenderer.invoke(IPC.webview.clearData, site, accountId),
    onSignInHelp: (listener: (provider: SignInProvider) => void): Unsubscribe =>
      subscribe(IPC.webview.signInHelp, listener),
    onOpenLink: (listener: (link: SiteLink) => void): Unsubscribe =>
      subscribe(IPC.webview.openLink, listener),
    onLoadStart: (listener: () => void): Unsubscribe => subscribe(IPC.webview.loadStart, listener),
    onLoadStop: (listener: () => void): Unsubscribe => subscribe(IPC.webview.loadStop, listener),
  },
  notifications: {
    test: (alert: GameAlert): void => ipcRenderer.send(IPC.notifications.test, alert),
  },
  downloads: {
    showInFolder: (): void => ipcRenderer.send(IPC.downloads.showInFolder),
  },
  notices: {
    onShow: (listener: (notice: AppNotice) => void): Unsubscribe =>
      subscribe(IPC.notices.show, listener),
  },
  reviewOnLichess: {
    start: (source: string): Promise<string> =>
      ipcRenderer.invoke(IPC.reviewOnLichess.start, source),
  },
  updates: {
    notes: (reopen: boolean): Promise<ReleaseNotes | null> =>
      ipcRenderer.invoke(IPC.updates.notes, reopen),
    openLink: (url: string): void => ipcRenderer.send(IPC.updates.openLink, url),
    getInfo: (): Promise<AppUpdateInfo> => ipcRenderer.invoke(IPC.updates.info),
    check: (): Promise<AppUpdateCheckResult> => ipcRenderer.invoke(IPC.updates.check),
    download: (): void => ipcRenderer.send(IPC.updates.download),
    install: (): Promise<boolean> => ipcRenderer.invoke(IPC.updates.install),
    onAvailable: (listener: (version: string) => void): Unsubscribe =>
      subscribe(IPC.updates.available, listener),
    onFailed: (listener: () => void): Unsubscribe => subscribe(IPC.updates.failed, listener),
    onDownloaded: (listener: (version: string) => void): Unsubscribe =>
      subscribe(IPC.updates.downloaded, listener),
    onInstallFailed: (listener: () => void): Unsubscribe =>
      subscribe(IPC.updates.installFailed, listener),
  },
}

export type DesktopApi = typeof api

contextBridge.exposeInMainWorld('api', api)

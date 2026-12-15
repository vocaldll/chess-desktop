import { app, type BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import {
  type AppUpdateCheckResult,
  type AppUpdateInfo,
  IPC,
  type ReleaseNotes,
} from '../shared/ipc-channels'
import { openExternalUrl } from './external-links'
import { rendererIpc } from './ipc/renderer'
import { getSettings, lastVersion, recordVersion } from './store'

const CHECK_INTERVAL = 1000 * 60 * 60
let downloadedVersion: string | null = null

function canCheckForUpdates(): boolean {
  return app.isPackaged && (process.platform !== 'linux' || Boolean(process.env.APPIMAGE))
}

function updateInfo(): AppUpdateInfo {
  return {
    development: !app.isPackaged,
    version: app.getVersion(),
    canCheck: canCheckForUpdates(),
    downloadedVersion,
  }
}

async function checkForUpdates(): Promise<AppUpdateCheckResult> {
  if (!canCheckForUpdates()) {
    return { status: 'unsupported' }
  }

  try {
    const result = await autoUpdater.checkForUpdates()

    if (!result) {
      return { status: 'error' }
    }

    return result.isUpdateAvailable
      ? { status: 'available', version: result.updateInfo.version }
      : { status: 'current' }
  } catch {
    return { status: 'error' }
  }
}

async function releaseNotes(): Promise<ReleaseNotes | null> {
  const version = app.getVersion()
  if (app.isPackaged) {
    if (lastVersion() === version) return null
    if (!getSettings().onboardingCompleted) {
      recordVersion(version)
      return null
    }
  }

  const path = app.isPackaged ? `tags/v${version}` : 'latest'
  const response = await fetch(
    `https://api.github.com/repos/vocaldll/chess-desktop/releases/${path}`,
    {
      signal: AbortSignal.timeout(15_000),
    },
  )
  if (!response.ok && response.status !== 404) throw new Error('Release notes unavailable')
  const release: unknown = response.ok ? await response.json() : null
  if (app.isPackaged) recordVersion(version)
  if (
    !release ||
    typeof release !== 'object' ||
    !('body' in release) ||
    typeof release.body !== 'string' ||
    !release.body.trim() ||
    !('tag_name' in release) ||
    typeof release.tag_name !== 'string'
  )
    return null

  return { version: release.tag_name.replace(/^v/, ''), body: release.body.trim() }
}

export function startAutoUpdates(getWindow: () => BrowserWindow | null): void {
  const ipc = rendererIpc(getWindow)
  ipc.handle(IPC.updates.info, updateInfo)
  ipc.handle(IPC.updates.notes, releaseNotes)
  ipc.on(IPC.updates.openRelease, (_event, range?: unknown) => {
    if (range !== undefined) {
      if (typeof range === 'string' && /^v?[\w.-]+\.\.\.v?[\w.-]+$/.test(range)) {
        openExternalUrl(`https://github.com/vocaldll/chess-desktop/compare/${range}`)
      }
      return
    }
    const path = app.isPackaged ? `tag/v${app.getVersion()}` : 'latest'
    openExternalUrl(`https://github.com/vocaldll/chess-desktop/releases/${path}`)
  })
  ipc.handle(IPC.updates.check, checkForUpdates)

  if (!canCheckForUpdates()) {
    return
  }

  autoUpdater.logger = null

  let installing = false

  ipc.on(IPC.updates.install, () => {
    if (!downloadedVersion || installing) {
      return
    }

    installing = true
    autoUpdater.quitAndInstall(true, true)
  })

  autoUpdater.on('error', () => {
    if (installing) {
      installing = false
      getWindow()?.webContents.send(IPC.updates.installFailed)
    } else {
      getWindow()?.webContents.send(IPC.updates.failed)
    }
  })

  const check = (): void => {
    if (getSettings().automaticUpdates) void checkForUpdates()
  }

  const initialCheck = setTimeout(check, 10_000)
  const timer = setInterval(check, CHECK_INTERVAL)
  const stop = (): void => {
    clearTimeout(initialCheck)
    clearInterval(timer)
  }

  autoUpdater.on('update-available', (info) => {
    getWindow()?.webContents.send(IPC.updates.available, info.version)
  })

  autoUpdater.on('update-downloaded', (info) => {
    downloadedVersion = info.version
    stop()
    getWindow()?.webContents.send(IPC.updates.downloaded, info.version)
  })

  app.on('before-quit', stop)
}

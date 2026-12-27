import { app, type BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import {
  type AppUpdateCheckResult,
  type AppUpdateInfo,
  IPC,
  type PendingUpdate,
  type ReleaseNotes,
} from '../shared/ipc-channels'
import { confirmLeavingGame } from './close-confirmation'
import { openExternalUrl } from './external-links'
import { scanInstaller } from './installer-scan'
import { rendererIpc } from './ipc/renderer'
import { getSettings, lastVersion, recordVersion } from './store'
import { simulateInstall } from './update-simulation'
import { passSplashPosition } from './update-splash'

const CHECK_INTERVAL = 1000 * 60 * 60
const SPLASH_TIMEOUT = 5000
let pendingUpdate: PendingUpdate | null = null
let downloadedVersion: string | null = null
let installerPath = ''

function canCheckForUpdates(): boolean {
  return app.isPackaged && (process.platform !== 'linux' || Boolean(process.env.APPIMAGE))
}

function updateInfo(): AppUpdateInfo {
  return {
    development: !app.isPackaged,
    version: app.getVersion(),
    canCheck: canCheckForUpdates(),
    pendingUpdate,
    downloadedVersion,
  }
}

async function checkForUpdates(): Promise<AppUpdateCheckResult> {
  if (!canCheckForUpdates()) {
    return { status: 'unsupported' }
  }

  if (pendingUpdate) return pendingUpdate

  try {
    const result = await autoUpdater.checkForUpdates()

    if (!result) {
      return { status: 'error' }
    }

    if (!result.isUpdateAvailable) return { status: 'current' }
    pendingUpdate ??= { status: 'available', version: result.updateInfo.version }
    return pendingUpdate
  } catch {
    return { status: 'error' }
  }
}

// The offer can be days old, and the updater downloads the version found by its last check.
async function downloadLatest(): Promise<void> {
  const result = await autoUpdater.checkForUpdates()
  if (!result?.isUpdateAvailable) throw new Error('The update is no longer available')
  pendingUpdate = { status: 'downloading', version: result.updateInfo.version }
  await autoUpdater.downloadUpdate()
}

async function releaseNotes(_event: unknown, reopen: unknown): Promise<ReleaseNotes | null> {
  const version = app.getVersion()
  if (app.isPackaged && reopen !== true) {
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
      headers: { accept: 'application/vnd.github.html+json' },
      signal: AbortSignal.timeout(15_000),
    },
  )
  if (!response.ok && response.status !== 404) throw new Error('Release notes unavailable')
  const release: unknown = response.ok ? await response.json() : null
  if (app.isPackaged) recordVersion(version)
  if (
    !release ||
    typeof release !== 'object' ||
    !('body_html' in release) ||
    typeof release.body_html !== 'string' ||
    !release.body_html.trim() ||
    !('tag_name' in release) ||
    typeof release.tag_name !== 'string'
  )
    return null

  return { version: release.tag_name.replace(/^v/, ''), html: release.body_html }
}

export function startAutoUpdates(getWindow: () => BrowserWindow | null): void {
  const ipc = rendererIpc(getWindow)
  ipc.handle(IPC.updates.info, updateInfo)
  ipc.handle(IPC.updates.notes, releaseNotes)
  ipc.on(IPC.updates.openLink, (_event, url: unknown) => {
    if (typeof url === 'string') openExternalUrl(url)
  })
  ipc.handle(IPC.updates.check, checkForUpdates)

  if (!app.isPackaged) {
    ipc.handle(IPC.updates.install, async (): Promise<boolean> => {
      const window = getWindow()
      return window ? simulateInstall(window) : false
    })
  }

  if (!canCheckForUpdates()) {
    return
  }

  autoUpdater.logger = null
  autoUpdater.autoDownload = false

  ipc.on(IPC.updates.download, () => {
    if (pendingUpdate?.status !== 'available' || downloadedVersion) return
    pendingUpdate = { status: 'downloading', version: pendingUpdate.version }
    void downloadLatest().catch(() => {
      if (pendingUpdate?.status !== 'downloading') return
      pendingUpdate = null
      getWindow()?.webContents.send(IPC.updates.failed)
    })
  })

  let installing = false

  ipc.handle(IPC.updates.install, async (): Promise<boolean> => {
    const window = getWindow()
    if (!window || !downloadedVersion || installing) {
      return false
    }

    installing = true
    try {
      installing = await confirmLeavingGame(window)
    } catch {
      installing = false
    }

    if (installing) {
      // Antivirus software may scan the installer again if its definitions changed since the download.
      await scanInstaller(installerPath)
      const current = getWindow()
      if (current) passSplashPosition(current)
      autoUpdater.quitAndInstall(true, true)
    }
    return installing
  })

  autoUpdater.on('error', () => {
    if (installing) {
      installing = false
      getWindow()?.webContents.send(IPC.updates.installFailed)
    } else {
      pendingUpdate = null
      getWindow()?.webContents.send(IPC.updates.failed)
    }
  })

  const check = async (): Promise<void> => {
    if (pendingUpdate || downloadedVersion) return
    const result = await checkForUpdates()
    if (result.status === 'available') {
      getWindow()?.webContents.send(IPC.updates.available, result.version)
    }
  }

  const initialCheck = setTimeout(check, 10_000)
  const timer = setInterval(check, CHECK_INTERVAL)
  const stop = (): void => {
    clearTimeout(initialCheck)
    clearInterval(timer)
  }

  autoUpdater.on('update-downloaded', async (info) => {
    installerPath = info.downloadedFile
    await scanInstaller(installerPath)
    pendingUpdate = null
    downloadedVersion = info.version
    stop()
    getWindow()?.webContents.send(IPC.updates.downloaded, info.version)
  })

  app.on('before-quit', () => {
    stop()
    // Set here because the updater ignores the setting if it was off when the download finished.
    autoUpdater.autoInstallOnAppQuit = getSettings().automaticUpdates
  })

  // The installer closes the window once its splash is showing, so the update never leaves an empty screen.
  let waitedForSplash = false
  app.on('before-quit', (event) => {
    if (process.platform !== 'win32' || !installing || waitedForSplash || !getWindow()) return
    waitedForSplash = true
    event.preventDefault()
    setTimeout(() => app.quit(), SPLASH_TIMEOUT)
  })
}

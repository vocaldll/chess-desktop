import { app, type BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { type AppUpdateCheckResult, type AppUpdateInfo, IPC } from '../shared/ipc-channels'
import { rendererIpc } from './ipc/renderer'
import { getSettings } from './store'

const CHECK_INTERVAL = 1000 * 60 * 60
let downloadedVersion: string | null = null

function canCheckForUpdates(): boolean {
  return app.isPackaged && (process.platform !== 'linux' || Boolean(process.env.APPIMAGE))
}

function updateInfo(): AppUpdateInfo {
  return {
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

export function startAutoUpdates(getWindow: () => BrowserWindow | null): void {
  const ipc = rendererIpc(getWindow)
  ipc.handle(IPC.updates.info, updateInfo)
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

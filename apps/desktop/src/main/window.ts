import { join } from 'node:path'
import {
  app,
  autoUpdater,
  BrowserWindow,
  type IpcMainEvent,
  ipcMain,
  nativeTheme,
  type Rectangle,
  screen,
} from 'electron'
import { IPC } from '../shared/ipc-channels'
import { slateTheme } from '../shared/theme'
import { confirmLeavingGame } from './close-confirmation'
import { isAppRenderer } from './ipc/renderer'
import { getSettings, getWindowBounds, minimumWindowSize, setWindowBounds } from './store'

function developmentIcon(): string | undefined {
  return app.isPackaged ? undefined : join(__dirname, '../../resources/icon.ico')
}

function resolveBounds(): Rectangle {
  const saved = getWindowBounds()
  const hasPosition = saved.x !== undefined && saved.y !== undefined

  const area = hasPosition
    ? screen.getDisplayMatching({
        x: saved.x as number,
        y: saved.y as number,
        width: saved.width,
        height: saved.height,
      }).workArea
    : screen.getPrimaryDisplay().workArea

  const width = Math.min(saved.width, area.width)
  const height = Math.min(saved.height, area.height)

  const fitsHorizontally =
    saved.x !== undefined && saved.x >= area.x && saved.x + width <= area.x + area.width
  const fitsVertically =
    saved.y !== undefined && saved.y >= area.y && saved.y + height <= area.y + area.height

  return {
    width,
    height,
    x: fitsHorizontally ? (saved.x as number) : area.x + Math.floor((area.width - width) / 2),
    y: fitsVertically ? (saved.y as number) : area.y + Math.floor((area.height - height) / 2),
  }
}

export function createMainWindow(): BrowserWindow {
  const bounds = resolveBounds()
  const wasMaximized = getWindowBounds().isMaximized
  nativeTheme.themeSource = slateTheme.colorScheme

  const window = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(minimumWindowSize.width, bounds.width),
    minHeight: Math.min(minimumWindowSize.height, bounds.height),
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: slateTheme.colors.background,
    accentColor: slateTheme.colors.border,
    icon: developmentIcon(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  window.setAlwaysOnTop(getSettings().alwaysOnTop)

  window.once('ready-to-show', () => {
    // Maximizing also shows the window, so it has to wait until there is something to show.
    if (wasMaximized) window.maximize()
    window.show()
  })

  window.on('maximize', () => {
    window.webContents.send(IPC.window.maximizeChanged, true)
  })

  window.on('unmaximize', () => {
    window.webContents.send(IPC.window.maximizeChanged, false)
  })

  window.on('enter-full-screen', () => {
    window.webContents.send(IPC.window.fullscreenChanged, true)
  })

  window.on('leave-full-screen', () => {
    window.webContents.send(IPC.window.fullscreenChanged, false)
  })

  let closeConfirmed = false
  let restarting = false

  const restart = (event: IpcMainEvent): void => {
    if (!isAppRenderer(event, window) || closeConfirmed) {
      return
    }

    restarting = true
    window.close()
  }

  // The installer is already running by now and would close the app during a second confirmation.
  const closeForUpdate = (): void => {
    closeConfirmed = true
  }

  ipcMain.on(IPC.window.restart, restart)
  autoUpdater.on('before-quit-for-update', closeForUpdate)
  window.once('closed', () => {
    ipcMain.removeListener(IPC.window.restart, restart)
    autoUpdater.removeListener('before-quit-for-update', closeForUpdate)
    if (restarting) {
      app.relaunch()
    }
  })

  window.on('close', async (event) => {
    if (!closeConfirmed) {
      event.preventDefault()

      try {
        closeConfirmed = await confirmLeavingGame(window)
      } catch (error) {
        console.error('Failed to confirm window close:', error)
      }

      if (window.isDestroyed()) {
        return
      }

      if (closeConfirmed) {
        window.close()
      } else {
        restarting = false
      }
      return
    }

    const isMaximized = window.isMaximized()
    const isRestorable = isMaximized || window.isFullScreen()
    const current = isRestorable ? window.getNormalBounds() : window.getBounds()

    setWindowBounds({
      width: current.width,
      height: current.height,
      x: current.x,
      y: current.y,
      isMaximized,
    })
  })

  const devServerURL = process.env.ELECTRON_RENDERER_URL
  if (devServerURL) {
    window.loadURL(devServerURL)
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

import { app, BrowserWindow, Menu } from 'electron'
import { registerClientHints } from './client-hints'
import { registerContextMenus } from './context-menu'
import { applyPresenceSettings, shutdownPresence } from './discord'
import { registerDownloads } from './downloads'
import { initializeErrorReporting } from './error-reporting'
import { registerIpc } from './ipc'
import { shutdownKeepAwake } from './keep-awake'
import { registerNotices } from './notices'
import { registerPermissions } from './permissions'
import { registerShortcuts } from './shortcuts'
import { flushState, getSettings } from './store'
import { startAutoUpdates } from './updates'
import {
  browserUserAgent,
  hardenWebviewAttachment,
  registerAppCommands,
  registerGameAlerts,
  registerWebviewHandling,
} from './webview'
import { createMainWindow } from './window'

let mainWindow: BrowserWindow | null = null
let stateFlushed = false

const getWindow = (): BrowserWindow | null =>
  mainWindow && !mainWindow.isDestroyed() ? mainWindow : null

// Output may be piped to a launcher that exits first; logging to the closed pipe must not crash the app.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') {
      throw error
    }
  })
}

app.setName(app.isPackaged ? 'Chess Desktop' : 'Chess Desktop Dev')
const startupSettings = getSettings()
if (!startupSettings.hardwareAcceleration) {
  app.disableHardwareAcceleration()
}
initializeErrorReporting(startupSettings.anonymousErrorReporting)

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.setAppUserModelId('app.chessdesktop.client')
  app.userAgentFallback = browserUserAgent()
  app.commandLine.appendSwitch('enable-features', 'GlobalPrivacyControlForce')

  app.on('second-instance', () => {
    const window = getWindow()
    if (!window) {
      return
    }

    if (window.isMinimized()) {
      window.restore()
    }
    window.focus()
  })

  // The context menu offers no corrections, and on Linux the dictionaries are downloaded from Google.
  app.on('session-created', (session) => session.setSpellCheckerEnabled(false))

  registerNotices(getWindow)
  registerWebviewHandling(getWindow)
  registerShortcuts(getWindow)
  registerContextMenus(getWindow)
  registerIpc(getWindow)

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    registerPermissions()
    registerClientHints(getWindow)
    registerDownloads()
    createWindow()
    startAutoUpdates(getWindow)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow()
      }
    })
  })

  app.on('before-quit', () => {
    shutdownKeepAwake()
    shutdownPresence()
  })

  app.on('will-quit', (event) => {
    if (stateFlushed) {
      return
    }

    event.preventDefault()

    void flushState()
      .catch((error) => console.error('Failed to persist state before quitting:', error))
      .finally(() => {
        stateFlushed = true
        app.quit()
      })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}

function createWindow(): void {
  mainWindow = createMainWindow()
  hardenWebviewAttachment(mainWindow.webContents)
  registerAppCommands(mainWindow)
  registerGameAlerts(mainWindow)
  applyPresenceSettings(getSettings())

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

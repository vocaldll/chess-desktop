import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc-channels'
import { defaultSettings } from '../shared/settings'

const mocks = vi.hoisted(() => ({
  constructWindow: vi.fn(),
  app: {
    isPackaged: false,
    relaunch: vi.fn(),
  },
  getDisplayMatching: vi.fn(),
  getPrimaryDisplay: vi.fn(),
  getSettings: vi.fn(),
  getWindowBounds: vi.fn(),
  setWindowBounds: vi.fn(),
  confirmLeavingGame: vi.fn(),
  updaterOn: vi.fn(),
  ipcOn: vi.fn(),
  ipcRemoveListener: vi.fn(),
}))

vi.mock('electron', () => ({
  app: mocks.app,
  autoUpdater: { on: mocks.updaterOn, removeListener: vi.fn() },
  nativeTheme: { themeSource: 'system' },
  ipcMain: { on: mocks.ipcOn, removeListener: mocks.ipcRemoveListener },
  BrowserWindow: class {
    readonly handlers = new Map<string, (...args: unknown[]) => void>()
    readonly webContents = { send: vi.fn(), on: vi.fn(), setWindowOpenHandler: vi.fn() }
    readonly maximize = vi.fn()
    readonly show = vi.fn()
    readonly close = vi.fn(() => this.handlers.get('close')?.({ preventDefault: vi.fn() }))
    readonly isDestroyed = vi.fn().mockReturnValue(false)
    readonly setAlwaysOnTop = vi.fn()
    readonly isMaximized = vi.fn().mockReturnValue(false)
    readonly isFullScreen = vi.fn().mockReturnValue(false)
    readonly getNormalBounds = vi.fn().mockReturnValue({ width: 900, height: 700, x: 10, y: 20 })
    readonly getBounds = vi.fn().mockReturnValue({ width: 1000, height: 800, x: 30, y: 40 })
    readonly loadURL = vi.fn()
    readonly loadFile = vi.fn()
    readonly once = vi.fn((event: string, handler: (...args: unknown[]) => void) =>
      this.handlers.set(event, handler),
    )
    readonly on = vi.fn((event: string, handler: (...args: unknown[]) => void) =>
      this.handlers.set(event, handler),
    )

    constructor(options: unknown) {
      mocks.constructWindow(options)
    }
  },
  screen: {
    getDisplayMatching: mocks.getDisplayMatching,
    getPrimaryDisplay: mocks.getPrimaryDisplay,
  },
}))
vi.mock('./store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./store')>()),
  getSettings: mocks.getSettings,
  getWindowBounds: mocks.getWindowBounds,
  setWindowBounds: mocks.setWindowBounds,
}))
vi.mock('./close-confirmation', () => ({ confirmLeavingGame: mocks.confirmLeavingGame }))

import { createMainWindow } from './window'

type Handler = (...args: unknown[]) => void

function fakeWindow() {
  const handlers = new Map<string, Handler>()
  return {
    handlers,
    webContents: { send: vi.fn() },
    maximize: vi.fn(),
    show: vi.fn(),
    close: vi.fn(),
    isDestroyed: vi.fn(),
    setAlwaysOnTop: vi.fn(),
    isMaximized: vi.fn().mockReturnValue(false),
    isFullScreen: vi.fn().mockReturnValue(false),
    getNormalBounds: vi.fn().mockReturnValue({ width: 900, height: 700, x: 10, y: 20 }),
    getBounds: vi.fn().mockReturnValue({ width: 1000, height: 800, x: 30, y: 40 }),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    once: vi.fn((event: string, handler: Handler) => handlers.set(event, handler)),
    on: vi.fn((event: string, handler: Handler) => handlers.set(event, handler)),
  }
}

describe('main window', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    mocks.app.isPackaged = false
    mocks.confirmLeavingGame.mockResolvedValue(true)
    mocks.getSettings.mockReturnValue(defaultSettings)
    mocks.getWindowBounds.mockReturnValue({
      width: 1200,
      height: 900,
      x: undefined,
      y: undefined,
      isMaximized: false,
    })
    mocks.getPrimaryDisplay.mockReturnValue({
      workArea: { width: 1000, height: 700, x: 0, y: 0 },
    })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('clamps and centers bounds while preserving secure web preferences', () => {
    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>

    expect(mocks.constructWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 1000,
        height: 700,
        minWidth: 1000,
        minHeight: 700,
        x: 0,
        y: 0,
        frame: false,
        backgroundColor: '#141619',
        icon: join(__dirname, '../../resources/icon.ico'),
        webPreferences: expect.objectContaining({
          webviewTag: true,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        }),
      }),
    )
    expect(window.setAlwaysOnTop).toHaveBeenCalledWith(false)
    expect(window.loadFile).toHaveBeenCalledOnce()
  })

  it('restores a fitting saved position and maximized state', () => {
    mocks.getWindowBounds.mockReturnValue({
      width: 1100,
      height: 760,
      x: 100,
      y: 50,
      isMaximized: true,
    })
    mocks.getDisplayMatching.mockReturnValue({
      workArea: { width: 1600, height: 900, x: 0, y: 0 },
    })

    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>

    expect(mocks.constructWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 1100,
        height: 760,
        minWidth: 1024,
        minHeight: 720,
        x: 100,
        y: 50,
      }),
    )
    expect(window.maximize).not.toHaveBeenCalled()

    window.handlers.get('ready-to-show')?.()
    expect(window.maximize).toHaveBeenCalledOnce()
  })

  it('forwards window state events and saves restorable bounds', async () => {
    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>

    window.handlers.get('ready-to-show')?.()
    window.handlers.get('maximize')?.()
    window.handlers.get('unmaximize')?.()
    window.handlers.get('enter-full-screen')?.()
    window.handlers.get('leave-full-screen')?.()
    expect(window.show).toHaveBeenCalledOnce()
    expect(window.webContents.send.mock.calls).toEqual([
      [IPC.window.maximizeChanged, true],
      [IPC.window.maximizeChanged, false],
      [IPC.window.fullscreenChanged, true],
      [IPC.window.fullscreenChanged, false],
    ])

    window.isMaximized.mockReturnValue(true)
    await window.handlers.get('close')?.({ preventDefault: vi.fn() })
    expect(mocks.setWindowBounds).toHaveBeenCalledWith({
      width: 900,
      height: 700,
      x: 10,
      y: 20,
      isMaximized: true,
    })
  })

  it('loads the development server when configured', () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')

    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>

    expect(window.loadURL).toHaveBeenCalledWith('http://localhost:5173')
    expect(window.loadFile).not.toHaveBeenCalled()
  })

  it('closes and saves bounds once leaving is confirmed', async () => {
    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>
    const event = { preventDefault: vi.fn() }

    await window.handlers.get('close')?.(event)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(window.close).toHaveBeenCalledOnce()
    expect(mocks.setWindowBounds).toHaveBeenCalledOnce()
  })

  it('stays open when the player keeps playing', async () => {
    mocks.confirmLeavingGame.mockResolvedValue(false)
    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>
    const event = { preventDefault: vi.fn() }

    await window.handlers.get('close')?.(event)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(window.close).not.toHaveBeenCalled()
    expect(mocks.setWindowBounds).not.toHaveBeenCalled()
  })

  it.each([true, false])('only relaunches after a confirmed restart (%s)', async (confirmed) => {
    mocks.confirmLeavingGame.mockResolvedValue(confirmed)
    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>
    const restart = mocks.ipcOn.mock.calls.find(([channel]) => channel === IPC.window.restart)?.[1]

    restart({ sender: window.webContents })
    await vi.waitFor(() => expect(window.close).toHaveBeenCalledTimes(confirmed ? 2 : 1))
    window.handlers.get('closed')?.()

    expect(mocks.app.relaunch).toHaveBeenCalledTimes(confirmed ? 1 : 0)
  })

  it('closes for an update without asking again', () => {
    const window = createMainWindow() as unknown as ReturnType<typeof fakeWindow>
    const event = { preventDefault: vi.fn() }
    const [name, closeForUpdate] = mocks.updaterOn.mock.calls[0]
    expect(name).toBe('before-quit-for-update')

    closeForUpdate()
    window.handlers.get('close')?.(event)

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(mocks.confirmLeavingGame).not.toHaveBeenCalled()
    expect(mocks.setWindowBounds).toHaveBeenCalledOnce()
  })

  it('lets the packaged executable provide its application icon', () => {
    mocks.app.isPackaged = true

    createMainWindow()

    expect(mocks.constructWindow).toHaveBeenCalledWith(expect.objectContaining({ icon: undefined }))
  })
})

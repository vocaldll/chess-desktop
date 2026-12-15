import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc-channels'

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  openExternal: vi.fn(),
  lastVersion: vi.fn(),
  recordVersion: vi.fn(),
  app: {
    isPackaged: false,
    getVersion: vi.fn(),
    on: vi.fn(),
  },
  ipcHandle: vi.fn(),
  ipcOn: vi.fn(),
  updaterOn: vi.fn(),
  checkForUpdates: vi.fn(),
  quitAndInstall: vi.fn(),
}))

vi.mock('./store', () => ({
  getSettings: mocks.getSettings,
  lastVersion: mocks.lastVersion,
  recordVersion: mocks.recordVersion,
}))
vi.mock('electron', () => ({
  app: mocks.app,
  shell: { openExternal: mocks.openExternal },
  ipcMain: { handle: mocks.ipcHandle, on: mocks.ipcOn },
}))
vi.mock('./ipc/renderer', () => ({
  rendererIpc: () => ({ handle: mocks.ipcHandle, on: mocks.ipcOn }),
}))
vi.mock('electron-updater', () => ({
  autoUpdater: {
    logger: console,
    on: mocks.updaterOn,
    checkForUpdates: mocks.checkForUpdates,
    quitAndInstall: mocks.quitAndInstall,
  },
}))

type Handler = (...args: unknown[]) => unknown

function registration(mock: ReturnType<typeof vi.fn>, name: string): Handler {
  const match = mock.mock.calls.find(([registered]) => registered === name)
  if (!match) {
    throw new Error(`Missing registration for ${name}`)
  }
  return match[1]
}

async function start(packaged: boolean) {
  mocks.app.isPackaged = packaged
  const updates = await import('./updates')
  const send = vi.fn()
  updates.startAutoUpdates(() => ({ webContents: { send } }) as never)
  return { send }
}

describe('automatic updates', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    vi.clearAllMocks()
    vi.stubEnv('APPIMAGE', '/tmp/Chess-Desktop.AppImage')
    mocks.getSettings.mockReturnValue({ automaticUpdates: true })
    mocks.app.isPackaged = false
    mocks.app.getVersion.mockReturnValue('1.2.3')
    mocks.checkForUpdates.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('reports unsupported update checks for development builds', async () => {
    await start(false)

    expect(registration(mocks.ipcHandle, IPC.updates.info)()).toEqual({
      development: true,
      version: '1.2.3',
      canCheck: false,
      downloadedVersion: null,
    })
    await expect(registration(mocks.ipcHandle, IPC.updates.check)()).resolves.toEqual({
      status: 'unsupported',
    })
    expect(mocks.updaterOn).not.toHaveBeenCalled()
  })

  it('skips release notes during onboarding and for the current version', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await start(true)
    const notes = registration(mocks.ipcHandle, IPC.updates.notes)
    expect(await notes()).toBeNull()
    expect(mocks.recordVersion).toHaveBeenCalledWith('1.2.3')
    mocks.getSettings.mockReturnValue({ onboardingCompleted: true })
    mocks.lastVersion.mockReturnValue('1.2.3')
    expect(await notes()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('loads the installed release after an upgrade and retries after a network failure', async () => {
    mocks.getSettings.mockReturnValue({ onboardingCompleted: true })
    mocks.lastVersion.mockReturnValue('1.2.2')
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(Response.json({ tag_name: 'v1.2.3', body: '## Changes' }))
    vi.stubGlobal('fetch', fetch)
    await start(true)
    const notes = registration(mocks.ipcHandle, IPC.updates.notes)
    await expect(notes()).rejects.toThrow('offline')
    expect(mocks.recordVersion).not.toHaveBeenCalled()
    expect(await notes()).toEqual({ version: '1.2.3', body: '## Changes' })
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/releases/tags/v1.2.3'),
      expect.anything(),
    )
    expect(mocks.recordVersion).toHaveBeenCalledWith('1.2.3')
  })

  it('only opens comparison links for this repository', async () => {
    await start(false)
    mocks.openExternal.mockResolvedValue(undefined)
    const open = registration(mocks.ipcOn, IPC.updates.openRelease)
    open({}, 'https://example.com')
    open({}, '../settings')
    expect(mocks.openExternal).not.toHaveBeenCalled()
    open({}, 'v0.8.2...v0.8.3')
    expect(mocks.openExternal).toHaveBeenCalledWith(
      'https://github.com/vocaldll/chess-desktop/compare/v0.8.2...v0.8.3',
    )
  })

  it('reports current, available, and failed update checks without console logging', async () => {
    await start(true)
    const { autoUpdater } = await import('electron-updater')
    expect(autoUpdater.logger).toBeNull()
    const check = registration(mocks.ipcHandle, IPC.updates.check)

    mocks.checkForUpdates.mockResolvedValue({ isUpdateAvailable: false })
    await expect(check()).resolves.toEqual({ status: 'current' })

    mocks.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: true,
      updateInfo: { version: '2.0.0' },
    })
    await expect(check()).resolves.toEqual({ status: 'available', version: '2.0.0' })

    mocks.checkForUpdates.mockRejectedValue(new Error('offline'))
    await expect(check()).resolves.toEqual({ status: 'error' })
  })

  it('forwards updater events and installs a downloaded version once', async () => {
    const { send } = await start(true)
    const downloaded = registration(mocks.updaterOn, 'update-downloaded')
    const available = registration(mocks.updaterOn, 'update-available')
    const error = registration(mocks.updaterOn, 'error')
    const install = registration(mocks.ipcOn, IPC.updates.install)

    available({ version: '1.5.0' })
    downloaded({ version: '2.0.0' })
    expect(send.mock.calls).toEqual([
      [IPC.updates.available, '1.5.0'],
      [IPC.updates.downloaded, '2.0.0'],
    ])
    expect(registration(mocks.ipcHandle, IPC.updates.info)()).toMatchObject({
      downloadedVersion: '2.0.0',
    })

    install()
    install()
    expect(mocks.quitAndInstall).toHaveBeenCalledOnce()
    expect(mocks.quitAndInstall).toHaveBeenCalledWith(true, true)

    error()
    expect(send).toHaveBeenLastCalledWith(IPC.updates.installFailed)
  })

  it('defers startup checks and respects the preference without blocking manual checks', async () => {
    await start(true)
    expect(mocks.checkForUpdates).not.toHaveBeenCalled()
    mocks.getSettings.mockReturnValue({ automaticUpdates: false })
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(mocks.checkForUpdates).not.toHaveBeenCalled()
    await registration(mocks.ipcHandle, IPC.updates.check)()
    expect(mocks.checkForUpdates).toHaveBeenCalledOnce()
    mocks.getSettings.mockReturnValue({ automaticUpdates: true })
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(mocks.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('reports background updater failures', async () => {
    const { send } = await start(true)

    registration(mocks.updaterOn, 'error')()

    expect(send).toHaveBeenCalledWith(IPC.updates.failed)
  })
})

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
    quit: vi.fn(),
  },
  ipcHandle: vi.fn(),
  ipcOn: vi.fn(),
  updaterOn: vi.fn(),
  checkForUpdates: vi.fn(),
  downloadUpdate: vi.fn(),
  quitAndInstall: vi.fn(),
  confirmLeavingGame: vi.fn(),
  scanInstaller: vi.fn(),
  simulateInstall: vi.fn(),
  passSplashPosition: vi.fn(),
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
vi.mock('./close-confirmation', () => ({ confirmLeavingGame: mocks.confirmLeavingGame }))
vi.mock('./installer-scan', () => ({ scanInstaller: mocks.scanInstaller }))
vi.mock('./update-simulation', () => ({ simulateInstall: mocks.simulateInstall }))
vi.mock('./update-splash', () => ({ passSplashPosition: mocks.passSplashPosition }))
vi.mock('./ipc/renderer', () => ({
  rendererIpc: () => ({ handle: mocks.ipcHandle, on: mocks.ipcOn }),
}))
vi.mock('electron-updater', () => ({
  autoUpdater: {
    logger: console,
    autoInstallOnAppQuit: true,
    on: mocks.updaterOn,
    checkForUpdates: mocks.checkForUpdates,
    downloadUpdate: mocks.downloadUpdate,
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
    mocks.downloadUpdate.mockResolvedValue([])
    mocks.confirmLeavingGame.mockResolvedValue(true)
    mocks.scanInstaller.mockResolvedValue(undefined)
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
      pendingUpdate: null,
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
      .mockResolvedValue(Response.json({ tag_name: 'v1.2.3', body_html: '<h2>Changes</h2>' }))
    vi.stubGlobal('fetch', fetch)
    await start(true)
    const notes = registration(mocks.ipcHandle, IPC.updates.notes)
    await expect(notes()).rejects.toThrow('offline')
    expect(mocks.recordVersion).not.toHaveBeenCalled()
    expect(await notes()).toEqual({ version: '1.2.3', html: '<h2>Changes</h2>' })
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/releases/tags/v1.2.3'),
      expect.anything(),
    )
    expect(mocks.recordVersion).toHaveBeenCalledWith('1.2.3')
  })

  it('loads the notes again when the player reopens them', async () => {
    mocks.getSettings.mockReturnValue({ onboardingCompleted: true })
    mocks.lastVersion.mockReturnValue('1.2.3')
    const fetch = vi
      .fn()
      .mockResolvedValue(Response.json({ tag_name: 'v1.2.3', body_html: '<h2>Changes</h2>' }))
    vi.stubGlobal('fetch', fetch)
    await start(true)

    expect(await registration(mocks.ipcHandle, IPC.updates.notes)({}, true)).toEqual({
      version: '1.2.3',
      html: '<h2>Changes</h2>',
    })
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/releases/tags/v1.2.3'),
      expect.anything(),
    )
  })

  it('opens web links from the release notes in the browser', async () => {
    await start(false)
    mocks.openExternal.mockResolvedValue(undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const open = registration(mocks.ipcOn, IPC.updates.openLink)
    open({}, 'file:///C:/Windows/System32/calc.exe')
    open({}, undefined)
    expect(mocks.openExternal).not.toHaveBeenCalled()

    open({}, 'https://github.com/vocaldll/chess-desktop/compare/v0.8.2...v0.8.3')
    expect(mocks.openExternal).toHaveBeenCalledWith(
      'https://github.com/vocaldll/chess-desktop/compare/v0.8.2...v0.8.3',
    )
  })

  it('reports current, available, and failed update checks without console logging', async () => {
    await start(true)
    const { autoUpdater } = await import('electron-updater')
    expect(autoUpdater.logger).toBeNull()
    const check = registration(mocks.ipcHandle, IPC.updates.check)

    mocks.checkForUpdates.mockRejectedValueOnce(new Error('offline'))
    await expect(check()).resolves.toEqual({ status: 'error' })

    mocks.checkForUpdates.mockResolvedValue({ isUpdateAvailable: false })
    await expect(check()).resolves.toEqual({ status: 'current' })

    mocks.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: true,
      updateInfo: { version: '2.0.0' },
    })
    await expect(check()).resolves.toEqual({ status: 'available', version: '2.0.0' })
  })

  it('forwards updater events and installs a downloaded version once', async () => {
    const { send } = await start(true)
    const downloaded = registration(mocks.updaterOn, 'update-downloaded')
    const error = registration(mocks.updaterOn, 'error')
    const install = registration(mocks.ipcHandle, IPC.updates.install)

    await downloaded({ version: '2.0.0', downloadedFile: 'setup.exe' })
    expect(mocks.scanInstaller.mock.calls).toEqual([['setup.exe']])
    expect(send.mock.calls).toEqual([[IPC.updates.downloaded, '2.0.0']])
    expect(registration(mocks.ipcHandle, IPC.updates.info)()).toMatchObject({
      downloadedVersion: '2.0.0',
    })

    expect(await Promise.all([install(), install()])).toEqual([true, false])
    expect(mocks.quitAndInstall).toHaveBeenCalledOnce()
    expect(mocks.quitAndInstall).toHaveBeenCalledWith(true, true)

    error()
    expect(send).toHaveBeenLastCalledWith(IPC.updates.installFailed)
  })

  it('does not start the installer until the player agrees to leave the game', async () => {
    await start(true)
    const install = registration(mocks.ipcHandle, IPC.updates.install)
    await registration(mocks.updaterOn, 'update-downloaded')({ version: '2.0.0' })

    mocks.confirmLeavingGame.mockResolvedValue(false)
    expect(await install()).toBe(false)
    expect(mocks.quitAndInstall).not.toHaveBeenCalled()

    mocks.confirmLeavingGame.mockResolvedValue(true)
    expect(await install()).toBe(true)
    expect(mocks.quitAndInstall).toHaveBeenCalledOnce()
  })

  it('offers the update once antivirus software has scanned the installer', async () => {
    const { send } = await start(true)
    let finishScan = (): void => undefined
    mocks.scanInstaller.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishScan = resolve
      }),
    )

    const downloaded = registration(mocks.updaterOn, 'update-downloaded')({ version: '2.0.0' })
    await vi.advanceTimersByTimeAsync(0)
    expect(send).not.toHaveBeenCalled()
    expect(await registration(mocks.ipcHandle, IPC.updates.install)()).toBe(false)

    finishScan()
    await downloaded
    expect(send).toHaveBeenCalledWith(IPC.updates.downloaded, '2.0.0')
  })

  it('keeps the window open until the installer closes it', async () => {
    vi.stubGlobal('process', { ...process, platform: 'win32' })
    await start(true)
    const event = { preventDefault: vi.fn() }
    const quit = (): void => {
      for (const [name, listener] of mocks.app.on.mock.calls) {
        if (name === 'before-quit') listener(event)
      }
    }
    quit()
    expect(event.preventDefault).not.toHaveBeenCalled()

    await registration(mocks.updaterOn, 'update-downloaded')({ version: '2.0.0' })
    await registration(mocks.ipcHandle, IPC.updates.install)()

    quit()
    expect(event.preventDefault).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5000)
    expect(mocks.app.quit).toHaveBeenCalledOnce()
    quit()
    expect(event.preventDefault).toHaveBeenCalledOnce()
  })

  it('simulates installs in development only', async () => {
    mocks.simulateInstall.mockResolvedValue(true)
    await start(false)
    expect(await registration(mocks.ipcHandle, IPC.updates.install)()).toBe(true)
    expect(mocks.simulateInstall).toHaveBeenCalledOnce()
    expect(mocks.quitAndInstall).not.toHaveBeenCalled()
  })

  it('offers background updates without downloading until requested', async () => {
    mocks.getSettings.mockReturnValue({ automaticUpdates: false })
    const { send } = await start(true)
    const { autoUpdater } = await import('electron-updater')
    const download = registration(mocks.ipcOn, IPC.updates.download)
    const info = registration(mocks.ipcHandle, IPC.updates.info)
    mocks.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: true,
      updateInfo: { version: '1.5.0' },
    })
    expect(autoUpdater.autoDownload).toBe(false)
    expect(mocks.checkForUpdates).not.toHaveBeenCalled()
    download()
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(send).toHaveBeenCalledWith(IPC.updates.available, '1.5.0')
    expect(mocks.checkForUpdates).toHaveBeenCalledOnce()
    expect(mocks.downloadUpdate).not.toHaveBeenCalled()
    expect(info()).toMatchObject({ pendingUpdate: { status: 'available', version: '1.5.0' } })

    download()
    download()
    expect(info()).toMatchObject({ pendingUpdate: { status: 'downloading', version: '1.5.0' } })
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.downloadUpdate).toHaveBeenCalledOnce()
  })

  it('downloads the newest version when the offer is outdated', async () => {
    await start(true)
    const info = registration(mocks.ipcHandle, IPC.updates.info)
    const release = (version: string) => ({ isUpdateAvailable: true, updateInfo: { version } })
    mocks.checkForUpdates.mockResolvedValue(release('1.5.0'))
    await registration(mocks.ipcHandle, IPC.updates.check)()

    mocks.checkForUpdates.mockResolvedValue(release('1.6.0'))
    mocks.downloadUpdate.mockImplementation(async () => {
      expect(mocks.checkForUpdates).toHaveBeenCalledTimes(2)
      return []
    })
    registration(mocks.ipcOn, IPC.updates.download)()
    await vi.advanceTimersByTimeAsync(0)

    expect(mocks.downloadUpdate).toHaveBeenCalledOnce()
    expect(info()).toMatchObject({ pendingUpdate: { status: 'downloading', version: '1.6.0' } })
  })

  it('does not download an offered version that was withdrawn', async () => {
    const { send } = await start(true)
    mocks.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: true,
      updateInfo: { version: '1.5.0' },
    })
    await registration(mocks.ipcHandle, IPC.updates.check)()

    mocks.checkForUpdates.mockResolvedValue({ isUpdateAvailable: false })
    registration(mocks.ipcOn, IPC.updates.download)()
    await vi.advanceTimersByTimeAsync(0)

    expect(mocks.downloadUpdate).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledWith(IPC.updates.failed)
    expect(registration(mocks.ipcHandle, IPC.updates.info)()).toMatchObject({ pendingUpdate: null })
  })

  it.each([true, false])(
    'follows the setting at quit when automatic updates change after a download (%s)',
    async (automaticUpdates) => {
      mocks.getSettings.mockReturnValue({ automaticUpdates: !automaticUpdates })
      await start(true)
      const { autoUpdater } = await import('electron-updater')
      mocks.checkForUpdates.mockResolvedValue({
        isUpdateAvailable: true,
        updateInfo: { version: '1.5.0' },
      })
      await registration(mocks.ipcHandle, IPC.updates.check)()
      registration(mocks.ipcOn, IPC.updates.download)()
      expect(autoUpdater.autoInstallOnAppQuit).toBe(true)
      await registration(mocks.updaterOn, 'update-downloaded')({ version: '1.5.0' })

      mocks.getSettings.mockReturnValue({ automaticUpdates })
      for (const [name, listener] of mocks.app.on.mock.calls) {
        if (name === 'before-quit') listener({ preventDefault: vi.fn() })
      }

      expect(autoUpdater.autoInstallOnAppQuit).toBe(automaticUpdates)
    },
  )

  it('lets a failed download be checked again', async () => {
    const { send } = await start(true)
    mocks.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: true,
      updateInfo: { version: '1.5.0' },
    })
    mocks.downloadUpdate.mockRejectedValueOnce(new Error('offline'))
    const check = registration(mocks.ipcHandle, IPC.updates.check)
    await check()
    registration(mocks.ipcOn, IPC.updates.download)()
    await vi.advanceTimersByTimeAsync(0)
    expect(send).toHaveBeenCalledWith(IPC.updates.failed)
    mocks.checkForUpdates.mockClear()
    await check()
    expect(mocks.checkForUpdates).toHaveBeenCalledOnce()
  })

  it('reports background updater failures', async () => {
    const { send } = await start(true)

    registration(mocks.updaterOn, 'error')()

    expect(send).toHaveBeenCalledWith(IPC.updates.failed)
  })
})

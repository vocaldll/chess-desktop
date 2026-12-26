import { afterAll, describe, expect, it, vi } from 'vitest'

const outputStreams = [process.stdout, process.stderr]
const existingErrorListeners = outputStreams.map((stream) => stream.listeners('error'))

const mocks = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void
  const handlers = new Map<string, Handler[]>()

  return {
    handlers,
    appOn: vi.fn((event: string, handler: Handler) => {
      const registered = handlers.get(event) ?? []
      registered.push(handler)
      handlers.set(event, registered)
    }),
    disableHardwareAcceleration: vi.fn(),
    quit: vi.fn(),
    flushState: vi.fn(),
    registerContextMenus: vi.fn(),
    registerIpc: vi.fn(),
    registerShortcuts: vi.fn(),
    registerWebviewHandling: vi.fn(),
  }
})

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    on: mocks.appOn,
    commandLine: { appendSwitch: vi.fn() },
    disableHardwareAcceleration: mocks.disableHardwareAcceleration,
    quit: mocks.quit,
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    setAppUserModelId: vi.fn(),
    setName: vi.fn(),
    whenReady: vi.fn(() => new Promise(() => undefined)),
    userAgentFallback: '',
  },
  BrowserWindow: { getAllWindows: vi.fn().mockReturnValue([]) },
  Menu: { setApplicationMenu: vi.fn() },
}))
vi.mock('./client-hints', () => ({ registerClientHints: vi.fn() }))
vi.mock('./context-menu', () => ({ registerContextMenus: mocks.registerContextMenus }))
vi.mock('./discord', () => ({
  applyPresenceSettings: vi.fn(),
  shutdownPresence: vi.fn(),
}))
vi.mock('./downloads', () => ({ registerDownloads: vi.fn() }))
vi.mock('./error-reporting', () => ({ initializeErrorReporting: vi.fn() }))
vi.mock('./ipc', () => ({ registerIpc: mocks.registerIpc }))
vi.mock('./keep-awake', () => ({ shutdownKeepAwake: vi.fn() }))
vi.mock('./permissions', () => ({ registerPermissions: vi.fn() }))
vi.mock('./shortcuts', () => ({ registerShortcuts: mocks.registerShortcuts }))
vi.mock('./store', () => ({
  flushState: mocks.flushState,
  getSettings: vi.fn(() => ({ anonymousErrorReporting: true, hardwareAcceleration: false })),
}))
vi.mock('./updates', () => ({ startAutoUpdates: vi.fn() }))
vi.mock('./webview', () => ({
  browserUserAgent: vi.fn().mockReturnValue('test-agent'),
  hardenWebviewAttachment: vi.fn(),
  registerAppCommands: vi.fn(),
  registerGameAlerts: vi.fn(),
  registerWebviewHandling: mocks.registerWebviewHandling,
}))
vi.mock('./window', () => ({ createMainWindow: vi.fn() }))

function handler(event: string): (...args: unknown[]) => void {
  const registered = mocks.handlers.get(event)?.[0]
  if (!registered) {
    throw new Error(`Missing app handler for ${event}`)
  }
  return registered
}

afterAll(() => {
  outputStreams.forEach((stream, index) => {
    for (const listener of stream.listeners('error')) {
      if (!existingErrorListeners[index]?.includes(listener)) {
        stream.off('error', listener as (...args: unknown[]) => void)
      }
    }
  })
})

describe('main process lifecycle', () => {
  it('disables acceleration at startup when opted out', async () => {
    await import('./index')
    expect(mocks.disableHardwareAcceleration).toHaveBeenCalledOnce()
  })

  it('turns off spellcheck in every session', async () => {
    await import('./index')
    const session = { setSpellCheckerEnabled: vi.fn() }

    handler('session-created')(session)

    expect(session.setSpellCheckerEnabled).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('keeps running when standard output pipes are closed', async () => {
    await import('./index')
    const brokenPipe = Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })
    const otherFailure = Object.assign(new Error('write EIO'), { code: 'EIO' })

    for (const stream of outputStreams) {
      expect(() => stream.emit('error', brokenPipe)).not.toThrow()
      expect(() => stream.emit('error', otherFailure)).toThrow(otherFailure)
    }
  })

  it('reports a final persistence failure and still completes shutdown', async () => {
    const failure = new Error('disk unavailable')
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.flushState.mockRejectedValue(failure)
    await import('./index')
    const event = { preventDefault: vi.fn() }

    handler('will-quit')(event)

    await vi.waitFor(() => expect(mocks.quit).toHaveBeenCalledOnce())
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(error).toHaveBeenCalledWith('Failed to persist state before quitting:', failure)

    error.mockRestore()
  })
})

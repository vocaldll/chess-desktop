import { describe, expect, it, vi } from 'vitest'

const ipcMain = vi.hoisted(() => ({ handle: vi.fn(), on: vi.fn() }))
vi.mock('electron', () => ({ ipcMain }))

import { rendererIpc } from './renderer'

describe('renderer IPC', () => {
  it('only accepts the current app window and its main frame', () => {
    const webContents = { mainFrame: {} }
    const getWindow = vi.fn().mockReturnValue({ webContents })
    const ipc = rendererIpc(getWindow)
    const listener = vi.fn()
    const handler = vi.fn().mockReturnValue('ok')
    ipc.on('send', listener)
    ipc.handle('invoke', handler)
    const send = ipcMain.on.mock.calls[0][1]
    const invoke = ipcMain.handle.mock.calls[0][1]
    const trusted = { sender: webContents, senderFrame: webContents.mainFrame }

    for (const event of [
      { ...trusted, sender: {} },
      { ...trusted, senderFrame: {} },
    ]) {
      send(event)
      expect(() => invoke(event)).toThrow('Untrusted IPC sender')
    }
    expect(listener).not.toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()

    send(trusted, 42)
    expect(listener).toHaveBeenCalledWith(trusted, 42)
    expect(invoke(trusted)).toBe('ok')
    getWindow.mockReturnValue(null)
    expect(() => invoke(trusted)).toThrow('Untrusted IPC sender')
  })
})

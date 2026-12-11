import { type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, ipcMain } from 'electron'

export function isAppRenderer(
  event: IpcMainEvent | IpcMainInvokeEvent,
  window: BrowserWindow | null,
): boolean {
  return (
    window !== null &&
    event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame
  )
}

export function rendererIpc(getWindow: () => BrowserWindow | null) {
  return {
    on(channel: string, listener: (event: IpcMainEvent, ...args: unknown[]) => void): void {
      ipcMain.on(channel, (event, ...args) => {
        if (isAppRenderer(event, getWindow())) {
          listener(event, ...args)
        }
      })
    },
    handle(
      channel: string,
      handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
    ): void {
      ipcMain.handle(channel, (event, ...args) => {
        if (!isAppRenderer(event, getWindow())) {
          throw new Error('Untrusted IPC sender')
        }
        return handler(event, ...args)
      })
    },
  }
}

export type RendererIpc = ReturnType<typeof rendererIpc>

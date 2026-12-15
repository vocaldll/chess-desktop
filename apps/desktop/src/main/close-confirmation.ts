import { type BrowserWindow, type IpcMainEvent, ipcMain } from 'electron'
import { IPC } from '../shared/ipc-channels'
import { isAppRenderer } from './ipc/renderer'
import { hasOngoingGame } from './webview'

let pending: Promise<boolean> | null = null

function askToLeave(window: BrowserWindow): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (confirmed: boolean): void => {
      ipcMain.removeListener(IPC.window.respondToClose, respond)
      window.removeListener('closed', cancel)
      resolve(confirmed)
    }
    const cancel = (): void => finish(false)
    const respond = (event: IpcMainEvent, confirmed: unknown): void => {
      if (isAppRenderer(event, window) && typeof confirmed === 'boolean') {
        finish(confirmed)
      }
    }

    ipcMain.on(IPC.window.respondToClose, respond)
    window.once('closed', cancel)
    window.webContents.send(IPC.window.closeRequested)
  })
}

async function canLeave(window: BrowserWindow): Promise<boolean> {
  if (!(await hasOngoingGame())) {
    return true
  }

  return !window.isDestroyed() && askToLeave(window)
}

export function confirmLeavingGame(window: BrowserWindow): Promise<boolean> {
  pending ??= canLeave(window).finally(() => {
    pending = null
  })
  return pending
}

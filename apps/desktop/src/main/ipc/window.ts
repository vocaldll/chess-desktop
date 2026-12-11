import type { BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipc-channels'
import { isActiveGame } from '../active-game'
import type { RendererIpc } from './renderer'

export function registerWindowIpc(ipc: RendererIpc, getWindow: () => BrowserWindow | null): void {
  ipc.on(IPC.window.minimize, () => {
    getWindow()?.minimize()
  })

  ipc.on(IPC.window.toggleMaximize, () => {
    const window = getWindow()
    if (!window) {
      return
    }

    if (window.isMaximized()) {
      window.unmaximize()
    } else {
      window.maximize()
    }
  })

  ipc.on(IPC.window.close, () => {
    getWindow()?.close()
  })

  ipc.handle(IPC.window.isMaximized, () => getWindow()?.isMaximized() ?? false)
  ipc.handle(IPC.activeGame.isPlaying, () => isActiveGame())
}

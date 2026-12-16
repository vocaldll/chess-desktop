import type { BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipc-channels'
import { showTestNotification } from '../game-alerts'
import { getSettings } from '../store'
import type { RendererIpc } from './renderer'

export function registerNotificationsIpc(
  ipc: RendererIpc,
  getWindow: () => BrowserWindow | null,
): void {
  ipc.on(IPC.notifications.test, (_event, alert: unknown) => {
    const window = getWindow()
    if (window && (alert === 'start' || alert === 'move')) {
      showTestNotification(window, getSettings().activeSite, alert)
    }
  })
}

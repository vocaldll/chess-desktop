import type { BrowserWindow } from 'electron'
import { type AppNotice, IPC } from '../shared/ipc-channels'

let getTarget: () => BrowserWindow | null = () => null

export function registerNotices(getWindow: () => BrowserWindow | null): void {
  getTarget = getWindow
}

export function showNotice(icon: AppNotice['icon'], title: string): void {
  getTarget()?.webContents.send(IPC.notices.show, { icon, title } satisfies AppNotice)
}

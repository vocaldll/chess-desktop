import { type BrowserWindow, Notification } from 'electron'
import { IPC } from '../shared/ipc-channels'
import { SITES, type SiteId } from '../shared/sites'

let gameStart: Notification | null = null

export function notifyGameStart(window: BrowserWindow, siteId: SiteId, mode: string | null): void {
  const { name } = SITES[siteId]

  gameStart?.close()
  gameStart = new Notification({
    title: 'Your game has started',
    body: mode ? `${mode} on ${name}` : name,
    // The site plays its own sound when a game starts.
    silent: true,
  })
  gameStart.on('click', () => {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.focus()
    window.webContents.send(IPC.shortcuts.triggered, `switch-${siteId}`)
  })
  gameStart.show()
}

export function clearGameAlerts(window: BrowserWindow): void {
  window.flashFrame(false)
  gameStart?.close()
  gameStart = null
}

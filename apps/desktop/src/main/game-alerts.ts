import { type BrowserWindow, Notification } from 'electron'
import { IPC } from '../shared/ipc-channels'
import { SITES, type SiteId } from '../shared/sites'

export type GameAlert = 'start' | 'move'

const TITLES: Record<GameAlert, string> = {
  start: 'Your game has started',
  move: "It's your move",
}

let current: Notification | null = null

export function showGameNotification(
  window: BrowserWindow,
  siteId: SiteId,
  alert: GameAlert,
  mode: string | null,
): void {
  const { name } = SITES[siteId]

  current?.close()
  current = new Notification({
    title: TITLES[alert],
    body: mode ? `${mode} on ${name}` : name,
    // The site plays its own sounds for game starts and moves.
    silent: true,
  })
  current.on('click', () => {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.focus()
    window.webContents.send(IPC.shortcuts.triggered, `switch-${siteId}`)
  })
  current.show()
}

export function clearGameAlerts(window: BrowserWindow): void {
  window.flashFrame(false)
  current?.close()
  current = null
}

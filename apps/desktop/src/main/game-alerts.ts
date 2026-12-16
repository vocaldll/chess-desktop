import { type BrowserWindow, Notification } from 'electron'
import { type GameAlert, IPC } from '../shared/ipc-channels'
import { SITES, type SiteId } from '../shared/sites'
import { getSettings } from './store'

const TITLES: Record<GameAlert, string> = {
  start: 'Your game has started',
  move: "It's your move",
}

let current: Notification | null = null

function notify(
  window: BrowserWindow,
  siteId: SiteId,
  alert: GameAlert,
  mode: string | null,
  onOpen?: () => void,
): void {
  const { name } = SITES[siteId]
  const { notificationSound, moveNotificationSound } = getSettings()

  current?.close()
  current = new Notification({
    title: TITLES[alert],
    body: mode ? `${mode} on ${name}` : name,
    silent: !(alert === 'start' ? notificationSound : moveNotificationSound),
  })
  current.on('click', () => {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.focus()
    onOpen?.()
  })
  current.show()
}

export function showGameNotification(
  window: BrowserWindow,
  siteId: SiteId,
  alert: GameAlert,
  mode: string | null,
): void {
  notify(window, siteId, alert, mode, () =>
    window.webContents.send(IPC.shortcuts.triggered, `switch-${siteId}`),
  )
}

export function showTestNotification(
  window: BrowserWindow,
  siteId: SiteId,
  alert: GameAlert,
): void {
  notify(window, siteId, alert, 'Blitz 5+3')
}

export function clearGameAlerts(window: BrowserWindow): void {
  window.flashFrame(false)
  current?.close()
  current = null
}

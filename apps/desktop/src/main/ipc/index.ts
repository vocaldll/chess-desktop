import type { BrowserWindow } from 'electron'
import { registerAudioIpc } from './audio'
import { registerDownloadsIpc } from './downloads'
import { registerLichessReviewIpc } from './lichess-review'
import { registerLinksIpc } from './links'
import { registerNotificationsIpc } from './notifications'
import { rendererIpc } from './renderer'
import { registerSettingsIpc } from './settings'
import { registerWebviewIpc } from './webview'
import { registerWindowIpc } from './window'

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  const ipc = rendererIpc(getWindow)
  registerWindowIpc(ipc, getWindow)
  registerSettingsIpc(ipc, getWindow)
  registerWebviewIpc(ipc)
  registerAudioIpc(ipc)
  registerLinksIpc(ipc)
  registerDownloadsIpc(ipc)
  registerLichessReviewIpc(ipc)
  registerNotificationsIpc(ipc, getWindow)
}

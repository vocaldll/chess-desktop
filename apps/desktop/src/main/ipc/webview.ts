import { session } from 'electron'
import { IPC } from '../../shared/ipc-channels'
import { isSiteId, SITES } from '../../shared/sites'
import { canUnloadSite, gameBlockingSwitch, isPlayingOnSite } from '../webview'
import type { RendererIpc } from './renderer'

export function registerWebviewIpc(ipc: RendererIpc): void {
  ipc.handle(
    IPC.webview.canUnload,
    (_event, site: unknown) => isSiteId(site) && canUnloadSite(site),
  )
  ipc.handle(IPC.webview.gameBlockingSwitch, (_event, site: unknown) => {
    if (!isSiteId(site)) throw new Error('Unknown site')
    return gameBlockingSwitch(site)
  })
  ipc.handle(
    IPC.webview.isPlaying,
    (_event, site: unknown) => isSiteId(site) && isPlayingOnSite(site),
  )
  ipc.handle(IPC.webview.clearData, async (_event, site: unknown) => {
    if (!isSiteId(site)) throw new Error('Unknown site')
    await session.fromPartition(SITES[site].partition).clearData()
  })
}

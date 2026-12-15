import { IPC } from '../../shared/ipc-channels'
import { isSiteId } from '../../shared/sites'
import { getLastSiteUrls } from '../store'
import { canUnloadSite } from '../webview'
import type { RendererIpc } from './renderer'

export function registerWebviewIpc(ipc: RendererIpc): void {
  ipc.handle(
    IPC.webview.canUnload,
    (_event, site: unknown) => isSiteId(site) && canUnloadSite(site),
  )
  ipc.handle(IPC.webview.getLastSiteUrls, () => getLastSiteUrls())
}

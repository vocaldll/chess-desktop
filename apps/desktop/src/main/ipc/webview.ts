import { IPC } from '../../shared/ipc-channels'
import { getLastSiteUrls } from '../store'
import type { RendererIpc } from './renderer'

export function registerWebviewIpc(ipc: RendererIpc): void {
  ipc.handle(IPC.webview.getLastSiteUrls, () => getLastSiteUrls())
}

import { IPC } from '../../shared/ipc-channels'
import { showLastDownload } from '../downloads'
import type { RendererIpc } from './renderer'

export function registerDownloadsIpc(ipc: RendererIpc): void {
  ipc.on(IPC.downloads.showInFolder, () => showLastDownload())
}

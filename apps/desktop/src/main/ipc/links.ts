import { shell } from 'electron'
import { IPC } from '../../shared/ipc-channels'
import type { RendererIpc } from './renderer'

const REPOSITORY_URL = 'https://github.com/vocaldll/chess-desktop'

export function registerLinksIpc(ipc: RendererIpc): void {
  ipc.on(IPC.links.openRepository, () => {
    shell.openExternal(REPOSITORY_URL).catch((error) => {
      console.error('Failed to open repository URL:', error)
    })
  })
}

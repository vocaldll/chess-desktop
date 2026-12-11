import { IPC } from '../../shared/ipc-channels'
import { applyVolume } from '../audio'
import { getSiteWebContents } from '../webview'
import type { RendererIpc } from './renderer'

export function registerAudioIpc(ipc: RendererIpc): void {
  ipc.on(IPC.audio.setVolume, (_event, percent: unknown) => {
    applyVolume(getSiteWebContents(), percent)
  })
}

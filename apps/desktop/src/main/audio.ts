import type { WebContents } from 'electron'
import { isVolumePercent, VOLUME_UPDATE_CHANNEL } from '../shared/volume'

export function applyVolume(contents: WebContents | null, percent: unknown): void {
  if (!contents || contents.isDestroyed() || !isVolumePercent(percent)) {
    return
  }

  contents.send(VOLUME_UPDATE_CHANNEL, percent)
}

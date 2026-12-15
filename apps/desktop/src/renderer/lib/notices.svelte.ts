import { settings } from './settings.svelte'

export type NoticeSource = 'review' | 'fullscreen' | 'mute' | 'always-on-top' | 'site-switch'

export type NoticeIcon =
  | 'review'
  | 'review-error'
  | 'fullscreen'
  | 'sound-on'
  | 'sound-off'
  | 'pin'
  | 'pin-off'
  | 'site-switch'

export interface Notice {
  source: NoticeSource
  icon: NoticeIcon
  title: string
  keys: readonly string[]
  action: string
}

class Notices {
  current = $state<Notice | null>(null)

  show(notice: Notice): void {
    if (notice.source !== 'review' && !settings.current.shortcutMessages) return
    this.current = { ...notice }
  }

  clear(source: NoticeSource): void {
    if (this.current?.source === source) {
      this.current = null
    }
  }
}

export const notices = new Notices()

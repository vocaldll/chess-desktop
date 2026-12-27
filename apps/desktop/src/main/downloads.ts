import { basename, dirname } from 'node:path'
import { type Session, shell } from 'electron'
import { showNotice } from './notices'

let lastDownload: string | null = null

export function showLastDownload(): void {
  if (lastDownload) shell.showItemInFolder(lastDownload)
}

export function trackDownloads(siteSession: Session): void {
  siteSession.on('will-download', (_event, item) => {
    item.on('updated', (_updatedEvent, state) => {
      if (state !== 'interrupted') return
      showNotice('error', `Couldn't download ${item.getFilename()}`)
      // Chromium does not allow changing the download while it is reporting this event.
      setImmediate(() => item.cancel())
    })
    item.once('done', (_doneEvent, state) => {
      if (state === 'completed') {
        const path = item.getSavePath()
        lastDownload = path
        showNotice(
          'saved',
          `Saved ${basename(path)} to ${basename(dirname(path)) || dirname(path)}`,
        )
      } else if (state === 'interrupted') {
        showNotice('error', `Couldn't download ${item.getFilename()}`)
      }
    })
  })
}

import { basename, dirname } from 'node:path'
import { session } from 'electron'
import { SITE_ORDER, SITES } from '../shared/sites'
import { showNotice } from './notices'

export function registerDownloads(): void {
  for (const id of SITE_ORDER) {
    session.fromPartition(SITES[id].partition).on('will-download', (_event, item) => {
      item.on('updated', (_updatedEvent, state) => {
        if (state !== 'interrupted') return
        showNotice('error', `Couldn't download ${item.getFilename()}`)
        // Chromium does not allow changing the download while it is reporting this event.
        setImmediate(() => item.cancel())
      })
      item.once('done', (_doneEvent, state) => {
        if (state === 'completed') {
          const path = item.getSavePath()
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
}

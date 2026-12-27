import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { app, type BrowserWindow, session, webContents } from 'electron'
import { accountPartition, activePartition } from '../shared/accounts'
import { SITE_ORDER } from '../shared/sites'
import { sendClientHints } from './client-hints'
import { trackDownloads } from './downloads'
import { restrictPermissions } from './permissions'
import { getRemovedPartitions, getSettings, setRemovedPartitions } from './store'

const prepared = new Set<string>()

function deletePartition(partition: string): boolean {
  const folder = join(app.getPath('userData'), 'Partitions', partition.replace('persist:', ''))
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
    return true
  } catch (error) {
    console.error('Failed to delete the files of a removed account:', error)
    return false
  }
}

// Clearing a session leaves traces in files that Chromium keeps open until the app closes.
export function deleteRemovedAccounts(): void {
  const removed = getRemovedPartitions()
  if (!removed.length) return

  const { accounts } = getSettings()
  const listed = new Set(
    SITE_ORDER.flatMap((site) => accounts[site].list.map(({ id }) => accountPartition(site, id))),
  )
  setRemovedPartitions(
    removed.filter((partition) => !listed.has(partition) && !deletePartition(partition)),
  )
}

// Electron grants pages every permission they ask for until a session has its own handlers.
export function prepareSiteSessions(getWindow: () => BrowserWindow | null): void {
  const { accounts } = getSettings()

  for (const site of SITE_ORDER) {
    const partition = activePartition(accounts, site)
    if (prepared.has(partition)) continue

    prepared.add(partition)
    const siteSession = session.fromPartition(partition)
    restrictPermissions(siteSession, site)
    sendClientHints(siteSession, getWindow)
    trackDownloads(siteSession)
  }
}

// A site's service worker can keep contacting it for about half a minute after the page closes.
export function stopWorkers(partition: string): void {
  const siteSession = session.fromPartition(partition)
  const stop = (): void => {
    const { accounts } = getSettings()
    if (SITE_ORDER.some((site) => activePartition(accounts, site) === partition)) return
    siteSession
      .clearStorageData({ storages: ['serviceworkers'] })
      .catch((error) => console.error('Failed to stop the workers of the previous account:', error))
  }

  // An open page could start its worker again.
  const page = webContents.getAllWebContents().find((contents) => contents.session === siteSession)
  if (page) page.once('destroyed', stop)
  else stop()
}

import { type BrowserWindow, session } from 'electron'
import { activePartition } from '../shared/accounts'
import { SITE_ORDER } from '../shared/sites'
import { sendClientHints } from './client-hints'
import { trackDownloads } from './downloads'
import { restrictPermissions } from './permissions'
import { getSettings } from './store'

const prepared = new Set<string>()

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

import { session } from 'electron'
import { accountPartition } from '../../shared/accounts'
import { IPC } from '../../shared/ipc-channels'
import { isSiteId } from '../../shared/sites'
import { getRemovedPartitions, getSettings, setRemovedPartitions } from '../store'
import { canUnloadSite, gameBlockingSwitch, isPlayingOnSite } from '../webview'
import type { RendererIpc } from './renderer'

export function registerWebviewIpc(ipc: RendererIpc): void {
  ipc.handle(
    IPC.webview.canUnload,
    (_event, site: unknown) => isSiteId(site) && canUnloadSite(site),
  )
  ipc.handle(IPC.webview.gameBlockingSwitch, (_event, site: unknown) => {
    if (!isSiteId(site)) throw new Error('Unknown site')
    return gameBlockingSwitch(site)
  })
  ipc.handle(
    IPC.webview.isPlaying,
    (_event, site: unknown) => isSiteId(site) && isPlayingOnSite(site),
  )
  ipc.handle(IPC.webview.clearData, async (_event, site: unknown, accountId: unknown) => {
    if (!isSiteId(site)) throw new Error('Unknown site')
    const { list } = getSettings().accounts[site]
    const accounts = accountId === undefined ? list : list.filter(({ id }) => id === accountId)
    if (!accounts.length) throw new Error('Unknown account')
    const partitions = accounts.map(({ id }) => accountPartition(site, id))
    await Promise.all(partitions.map((partition) => session.fromPartition(partition).clearData()))
    if (accountId !== undefined) setRemovedPartitions([...getRemovedPartitions(), ...partitions])
  })
}

import { type BrowserWindow, Menu } from 'electron'
import type { AccountChoice } from '../../shared/accounts'
import { IPC } from '../../shared/ipc-channels'
import { isSiteId } from '../../shared/sites'
import { getSettings } from '../store'
import type { RendererIpc } from './renderer'

export function registerAccountsIpc(ipc: RendererIpc, getWindow: () => BrowserWindow | null): void {
  ipc.on(IPC.accounts.showMenu, (_event, siteId: unknown, x: unknown, y: unknown) => {
    const window = getWindow()
    if (!window || !isSiteId(siteId) || !Number.isInteger(x) || !Number.isInteger(y)) return

    const choose = (choice: AccountChoice) => () => {
      window.webContents.send(IPC.accounts.chosen, choice)
    }
    const { active, list } = getSettings().accounts[siteId]

    // A native menu is a separate window, so recordings of the app window can leave it out.
    Menu.buildFromTemplate([
      ...list.map(({ id, name }) => ({
        label: name.replaceAll('&', '&&'),
        type: 'checkbox' as const,
        checked: id === active,
        click: choose({ siteId, action: 'switch', accountId: id }),
      })),
      { type: 'separator' },
      { label: 'Add account…', click: choose({ siteId, action: 'add' }) },
      { label: 'Manage accounts…', click: choose({ siteId, action: 'manage' }) },
    ]).popup({ window, x: x as number, y: y as number })
  })
}

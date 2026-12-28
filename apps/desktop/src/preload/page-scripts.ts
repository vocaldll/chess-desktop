import { ipcRenderer, webFrame } from 'electron'
import { PAGE_SCRIPT_CHANNEL } from '../shared/page-scripts'

const PAGE_SCRIPT_WORLD = 1

// Shares the page's DOM but not its globals, so the site cannot see the script.
export function installPageScripts(): void {
  ipcRenderer.on(PAGE_SCRIPT_CHANNEL, (_event, code: string) => {
    webFrame.executeJavaScriptInIsolatedWorld(PAGE_SCRIPT_WORLD, [{ code }]).catch(() => null)
  })
}

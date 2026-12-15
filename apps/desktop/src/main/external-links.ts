import { shell } from 'electron'
import { isOpenableExternally } from '../shared/sites'
import { showNotice } from './notices'

export function openExternalUrl(url: string): void {
  if (!isOpenableExternally(url)) {
    console.warn('Blocked external URL with unsupported protocol:', url)
    return
  }

  shell.openExternal(url).catch((error) => {
    console.error('Failed to open external URL:', error)
    showNotice('error', "Couldn't open the link")
  })
}

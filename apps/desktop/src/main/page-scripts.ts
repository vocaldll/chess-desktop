import type { WebContents } from 'electron'
import { PAGE_SCRIPT_CHANNEL } from '../shared/page-scripts'

// Electron holds back scripts run from here until a page has finished loading, so the preload runs them.
export function runPageScript(contents: WebContents, code: string): void {
  contents.send(PAGE_SCRIPT_CHANNEL, code)
}

import type { WebContents } from 'electron'

const PAGE_SCRIPT_WORLD = 1

// Shares the page's DOM but not its globals, so the site cannot see the script.
export function runPageScript(contents: WebContents, code: string): void {
  contents.executeJavaScriptInIsolatedWorld(PAGE_SCRIPT_WORLD, [{ code }]).catch(() => null)
}

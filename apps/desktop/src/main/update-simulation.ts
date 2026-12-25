import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { BrowserWindow, screen } from 'electron'
import { IPC } from '../shared/ipc-channels'
import { slateTheme } from '../shared/theme'
import { confirmLeavingGame } from './close-confirmation'

const SPLASH_SIZE = { width: 400, height: 132 }

function splashPage(image: string): string {
  const { brand, border } = slateTheme.colors
  return `<!doctype html>
<style>
  body { margin: 0; background: url(data:image/bmp;base64,${image}); overflow: hidden; }
  div { position: absolute; left: 24px; top: 100px; width: 352px; height: 6px; background: ${border}; }
  div::after { content: ''; display: block; height: 100%; background: ${brand}; animation: fill 5s linear both; }
  @keyframes fill { 0%, 5% { width: 10%; } 6%, 50% { width: 25%; } 51% { width: 75%; } 100% { width: 100%; } }
</style>
<div></div>`
}

// Imitates the splash window from resources/installer.nsh, which only exists in a packaged installer.
async function openSplash(): Promise<BrowserWindow> {
  const image = await readFile(join(__dirname, '../../resources/splash.bmp'), 'base64')
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const splash = new BrowserWindow({
    ...SPLASH_SIZE,
    x: workArea.x + Math.round((workArea.width - SPLASH_SIZE.width) / 2),
    y: workArea.y + Math.round((workArea.height - SPLASH_SIZE.height) / 2),
    frame: false,
    resizable: false,
    show: false,
    backgroundColor: slateTheme.colors.background,
    accentColor: slateTheme.colors.border,
  })
  await splash.loadURL(`data:text/html,${encodeURIComponent(splashPage(image))}`)
  return splash
}

export async function simulateInstall(window: BrowserWindow): Promise<boolean> {
  if (!(await confirmLeavingGame(window))) return false

  window.webContents.send(IPC.updates.installing)
  const [splash] = await Promise.all([openSplash(), wait(1000)])
  window.hide()
  await wait(300)
  splash.show()
  await wait(5000)
  if (!window.isDestroyed()) window.show()
  splash.destroy()
  return true
}

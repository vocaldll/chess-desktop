import { type BrowserWindow, type Point, screen } from 'electron'

export const SPLASH_SIZE = { width: 400, height: 132 }

// The card in InstallingUpdate.svelte is centered in the window, and the splash replaces it in place.
export function splashPosition(window: BrowserWindow): Point {
  const { x, y, width, height } = window.getContentBounds()
  return {
    x: x + Math.round((width - SPLASH_SIZE.width) / 2),
    y: y + Math.round((height - SPLASH_SIZE.height) / 2),
  }
}

// The updater does not accept extra installer arguments, but the installer inherits the environment.
export function passSplashPosition(window: BrowserWindow): void {
  if (process.platform !== 'win32' || window.isMinimized()) return

  const { x, y } = screen.dipToScreenPoint(splashPosition(window))
  process.env.CHESS_DESKTOP_SPLASH_X = String(x)
  process.env.CHESS_DESKTOP_SPLASH_Y = String(y)
}

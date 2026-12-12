import { nativeTheme } from 'electron'
import type { Theme } from '../shared/theme'

// themeSource drives prefers-color-scheme in every renderer, so the light palette applies before first paint.
export function applyTheme(theme: Theme): void {
  nativeTheme.themeSource = theme === 'light' ? 'light' : 'dark'
}

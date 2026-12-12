import { expect, it, vi } from 'vitest'

const nativeTheme = vi.hoisted(() => ({ themeSource: 'system' }))

vi.mock('electron', () => ({ nativeTheme }))

import { applyTheme } from './theme'

it.each([
  ['dark', 'dark'],
  ['light', 'light'],
  ['oled', 'dark'],
] as const)('sets the native theme source for %s to %s', (theme, source) => {
  applyTheme(theme)

  expect(nativeTheme.themeSource).toBe(source)
})

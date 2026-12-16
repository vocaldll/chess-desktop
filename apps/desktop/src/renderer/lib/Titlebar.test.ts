import { render } from '@testing-library/svelte'
import { afterEach, expect, it, vi } from 'vitest'
import type { ShortcutCommand } from '$shared/shortcuts'
import { browser } from './browser.svelte'
import { overlays } from './overlays.svelte'
import Titlebar from './Titlebar.svelte'

vi.mock('./updates.svelte', () => ({ updates: { downloadedVersion: null } }))

afterEach(() => {
  overlays.settings = false
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each(['reload', 'back', 'forward'] as const)(
  'ignores the %s shortcut while Settings covers the page',
  (command) => {
    const listeners: ((command: ShortcutCommand) => void)[] = []
    const send = () => {
      for (const listener of listeners) listener(command)
    }
    vi.stubGlobal('api', {
      window: { isMaximized: async () => false, onMaximizeChange: () => vi.fn() },
      shortcuts: {
        onCommand: (listener: (command: ShortcutCommand) => void) => {
          listeners.push(listener)
          return vi.fn()
        },
      },
    })
    const navigate = vi.spyOn(browser, command).mockImplementation(() => {})
    render(Titlebar)

    overlays.settings = true
    send()
    expect(navigate).not.toHaveBeenCalled()

    overlays.settings = false
    send()
    expect(navigate).toHaveBeenCalledOnce()
  },
)

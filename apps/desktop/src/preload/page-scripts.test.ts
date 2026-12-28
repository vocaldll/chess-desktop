import { expect, it, vi } from 'vitest'
import { PAGE_SCRIPT_CHANNEL } from '../shared/page-scripts'

const mocks = vi.hoisted(() => ({
  on: vi.fn(),
  run: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('electron', () => ({
  ipcRenderer: { on: mocks.on },
  webFrame: { executeJavaScriptInIsolatedWorld: mocks.run },
}))

import { installPageScripts } from './page-scripts'

it('runs scripts from the app where the site cannot see them', () => {
  installPageScripts()
  const [channel, run] = mocks.on.mock.calls[0]
  run({}, 'hide()')

  expect(channel).toBe(PAGE_SCRIPT_CHANNEL)
  expect(mocks.run).toHaveBeenCalledExactlyOnceWith(1, [{ code: 'hide()' }])
})

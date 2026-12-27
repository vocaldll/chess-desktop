import type { MenuItemConstructorOptions } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../shared/settings'

const mocks = vi.hoisted(() => ({
  buildFromTemplate: vi.fn(),
  popup: vi.fn(),
  getSettings: vi.fn(),
}))

vi.mock('electron', () => ({ Menu: { buildFromTemplate: mocks.buildFromTemplate } }))
vi.mock('../store', () => ({ getSettings: mocks.getSettings }))

import { registerAccountsIpc } from './accounts'

describe('account menu', () => {
  const send = vi.fn()
  const window = { webContents: { send } }
  let showMenu: (...args: unknown[]) => void

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.buildFromTemplate.mockReturnValue({ popup: mocks.popup })
    const list = [
      { id: 'main', name: 'Main' },
      { id: 'alt', name: 'Tips & tricks' },
    ]
    mocks.getSettings.mockReturnValue({
      ...defaultSettings,
      accounts: { ...defaultSettings.accounts, chesscom: { active: 'alt', list } },
    })
    const on = vi.fn()
    registerAccountsIpc({ on, handle: vi.fn() }, () => window as never)
    showMenu = on.mock.calls[0][1]
  })

  it('lists the accounts under the icon and reports what was chosen', () => {
    showMenu({}, 'chesscom', 380, 33)

    const items: MenuItemConstructorOptions[] = mocks.buildFromTemplate.mock.calls[0][0]
    expect(items.map(({ label, checked }) => [label, checked])).toEqual([
      ['Main', false],
      ['Tips && tricks', true],
      [undefined, undefined],
      ['Add account…', undefined],
      ['Manage accounts…', undefined],
    ])
    expect(mocks.popup).toHaveBeenCalledExactlyOnceWith({ window, x: 380, y: 33 })

    for (const { click } of items) (click as (() => void) | undefined)?.()
    expect(send.mock.calls.map(([, choice]) => choice)).toEqual([
      { siteId: 'chesscom', action: 'switch', accountId: 'main' },
      { siteId: 'chesscom', action: 'switch', accountId: 'alt' },
      { siteId: 'chesscom', action: 'add' },
      { siteId: 'chesscom', action: 'manage' },
    ])
  })

  it('ignores unknown sites and positions', () => {
    showMenu({}, 'example', 0, 0)
    showMenu({}, 'chesscom', 0.5, 0)
    showMenu({}, 'chesscom')

    expect(mocks.popup).not.toHaveBeenCalled()
  })
})

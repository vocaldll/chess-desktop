import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  ipc: { on: vi.fn(), handle: vi.fn() },
  registerAudioIpc: vi.fn(),
  registerLichessReviewIpc: vi.fn(),
  registerLinksIpc: vi.fn(),
  registerNotificationsIpc: vi.fn(),
  registerSettingsIpc: vi.fn(),
  registerWebviewIpc: vi.fn(),
  registerWindowIpc: vi.fn(),
}))

vi.mock('./renderer', () => ({ rendererIpc: () => mocks.ipc }))
vi.mock('./audio', () => ({ registerAudioIpc: mocks.registerAudioIpc }))
vi.mock('./lichess-review', () => ({ registerLichessReviewIpc: mocks.registerLichessReviewIpc }))
vi.mock('./links', () => ({ registerLinksIpc: mocks.registerLinksIpc }))
vi.mock('./notifications', () => ({ registerNotificationsIpc: mocks.registerNotificationsIpc }))
vi.mock('./settings', () => ({ registerSettingsIpc: mocks.registerSettingsIpc }))
vi.mock('./webview', () => ({ registerWebviewIpc: mocks.registerWebviewIpc }))
vi.mock('./window', () => ({ registerWindowIpc: mocks.registerWindowIpc }))

import { registerIpc } from './index'

describe('IPC registration', () => {
  it('registers every service with the window accessor where needed', () => {
    const getWindow = vi.fn()

    registerIpc(getWindow)

    expect(mocks.registerWindowIpc).toHaveBeenCalledWith(mocks.ipc, getWindow)
    expect(mocks.registerSettingsIpc).toHaveBeenCalledWith(mocks.ipc, getWindow)
    expect(mocks.registerWebviewIpc).toHaveBeenCalledWith(mocks.ipc)
    expect(mocks.registerAudioIpc).toHaveBeenCalledWith(mocks.ipc)
    expect(mocks.registerLinksIpc).toHaveBeenCalledWith(mocks.ipc)
    expect(mocks.registerLichessReviewIpc).toHaveBeenCalledWith(mocks.ipc)
    expect(mocks.registerNotificationsIpc).toHaveBeenCalledWith(mocks.ipc, getWindow)
  })
})

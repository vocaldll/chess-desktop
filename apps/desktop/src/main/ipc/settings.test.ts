import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../shared/settings'

const mocks = vi.hoisted(() => ({
  handle: vi.fn(),
  on: vi.fn(),
  applySetting: vi.fn(),
  setErrorReportingEnabled: vi.fn(),
  getSettings: vi.fn(),
  setSetting: vi.fn(),
}))

vi.mock('electron', () => ({ ipcMain: { handle: mocks.handle } }))
vi.mock('../settings-effects', () => ({ applySetting: mocks.applySetting }))
vi.mock('../error-reporting', () => ({
  setErrorReportingEnabled: mocks.setErrorReportingEnabled,
}))
vi.mock('../store', () => ({
  getSettings: mocks.getSettings,
  setSetting: mocks.setSetting,
}))

import { IPC } from '../../shared/ipc-channels'
import { registerSettingsIpc } from './settings'

type Handler = (...args: unknown[]) => unknown

function handler(channel: string): Handler {
  const registration = mocks.handle.mock.calls.find(([registered]) => registered === channel)
  if (!registration) {
    throw new Error(`Missing handler for ${channel}`)
  }
  return registration[1]
}

describe('settings IPC', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getSettings.mockReturnValue(defaultSettings)
    registerSettingsIpc(mocks, () => ({ id: 'window' }) as never)
  })

  it('returns all persisted settings', () => {
    expect(handler(IPC.settings.getAll)()).toBe(defaultSettings)
  })

  it('keeps the startup preference available after a renderer reload', () => {
    mocks.getSettings.mockReturnValue({ ...defaultSettings, hardwareAcceleration: false })
    expect(handler(IPC.settings.startupAcceleration)()).toBe(true)
    expect(handler(IPC.settings.getAll)()).toMatchObject({ hardwareAcceleration: false })
  })

  it('rejects unknown setting keys', () => {
    expect(() => handler(IPC.settings.set)({}, 'not-a-setting', true)).toThrow(
      'Unknown setting: not-a-setting',
    )
    expect(mocks.setSetting).not.toHaveBeenCalled()
  })

  it('rejects invalid values for known settings', () => {
    expect(() => handler(IPC.settings.set)({}, 'volume', { chesscom: 101, lichess: 50 })).toThrow(
      'Invalid value for setting: volume',
    )
    expect(mocks.setSetting).not.toHaveBeenCalled()
  })

  it('persists valid settings and applies the resulting state', () => {
    const volume = { chesscom: 40, lichess: 70 }
    const updated = { ...defaultSettings, volume }
    const window = { id: 'window' }
    mocks.setSetting.mockReturnValue(updated)
    mocks.handle.mockClear()
    registerSettingsIpc(mocks, () => window as never)

    expect(handler(IPC.settings.set)({}, 'volume', volume)).toBe(updated)
    expect(mocks.setSetting).toHaveBeenCalledWith('volume', volume)
    expect(mocks.applySetting).toHaveBeenCalledWith(window, updated, 'volume', defaultSettings)
    expect(mocks.setErrorReportingEnabled).not.toHaveBeenCalled()
  })

  it('applies error reporting changes immediately', () => {
    const updated = { ...defaultSettings, anonymousErrorReporting: false }
    mocks.setSetting.mockReturnValue(updated)

    expect(handler(IPC.settings.set)({}, 'anonymousErrorReporting', false)).toBe(updated)
    expect(mocks.setErrorReportingEnabled).toHaveBeenCalledWith(false)
  })
})

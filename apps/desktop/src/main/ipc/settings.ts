import type { BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipc-channels'
import { isSettingKey, isValidSettingValue } from '../../shared/settings'
import { setErrorReportingEnabled } from '../error-reporting'
import { applySetting } from '../settings-effects'
import { getSettings, setSetting } from '../store'
import type { RendererIpc } from './renderer'

export function registerSettingsIpc(ipc: RendererIpc, getWindow: () => BrowserWindow | null): void {
  const startupAcceleration = getSettings().hardwareAcceleration
  ipc.handle(IPC.settings.startupAcceleration, () => startupAcceleration)
  ipc.handle(IPC.settings.getAll, () => getSettings())

  ipc.handle(IPC.settings.set, (_event, key: unknown, value: unknown) => {
    if (!isSettingKey(key)) {
      throw new Error(`Unknown setting: ${String(key)}`)
    }

    if (!isValidSettingValue(key, value)) {
      throw new Error(`Invalid value for setting: ${key}`)
    }

    const previous = getSettings()
    const settings = setSetting(key, value as never)
    if (key === 'anonymousErrorReporting') {
      setErrorReportingEnabled(settings.anonymousErrorReporting)
    }
    applySetting(getWindow(), settings, key, previous)
    return settings
  })
}

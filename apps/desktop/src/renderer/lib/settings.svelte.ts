import { defaultSettings, type SettingKey, type Settings } from '$shared/settings'
import { SITE_ORDER, type SiteId } from '$shared/sites'
import {
  initializeRendererErrorReporting,
  setRendererErrorReportingEnabled,
} from './error-reporting'

class SettingsStore {
  current = $state<Settings>({ ...defaultSettings })
  initialAcceleration = $state(defaultSettings.hardwareAcceleration)
  loaded = $state(false)

  get enabledSites(): readonly SiteId[] {
    return this.current.singleSite ? [this.current.singleSite] : SITE_ORDER
  }

  async load(): Promise<void> {
    const [current, startupAcceleration] = await Promise.all([
      window.api.settings.getAll(),
      window.api.settings.startupAcceleration(),
    ])
    this.current = current
    this.initialAcceleration = startupAcceleration
    initializeRendererErrorReporting(this.current.anonymousErrorReporting)
    this.loaded = true
  }

  async set<K extends SettingKey>(key: K, value: Settings[K]): Promise<void> {
    this.current = await window.api.settings.set(key, value)
    if (key === 'anonymousErrorReporting') {
      setRendererErrorReportingEnabled(this.current.anonymousErrorReporting)
    }
  }

  async setVolume(site: SiteId, percent: number): Promise<void> {
    await this.set('volume', { ...this.current.volume, [site]: percent })
  }

  async setZoom(site: SiteId, percent: number): Promise<void> {
    await this.set('zoom', { ...this.current.zoom, [site]: percent })
  }
}

export const settings = new SettingsStore()

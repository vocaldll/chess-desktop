import { SITE_ORDER, type SiteId } from './sites'

export const VOLUME_UPDATE_CHANNEL = 'volume:update'

export const MIN_VOLUME = 0

export const MAX_VOLUME = 100

export const DEFAULT_VOLUME = 100

export type SiteVolume = Record<SiteId, number>

export function isVolumePercent(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_VOLUME &&
    value <= MAX_VOLUME
  )
}

export function isSiteVolume(value: unknown): value is SiteVolume {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const source = value as Record<string, unknown>
  return SITE_ORDER.every((id) => isVolumePercent(source[id]))
}

export function coerceSiteVolume(raw: unknown): SiteVolume {
  // Versions before 1.0.0 saved one volume shared by both sites.
  const shared = isVolumePercent(raw) ? raw : DEFAULT_VOLUME
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const result = {} as SiteVolume

  for (const id of SITE_ORDER) {
    const value = source[id]
    result[id] = isVolumePercent(value) ? value : shared
  }

  return result
}

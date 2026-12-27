import { coerceSiteAccounts, isSiteAccounts, type SiteAccounts } from './accounts'
import { coerceShortcutOverrides, isShortcutOverrides, type ShortcutOverrides } from './shortcuts'
import { DEFAULT_SITE, isSiteId, type SiteId } from './sites'
import { coerceSiteVolume, isSiteVolume, type SiteVolume } from './volume'
import { coerceSiteZoom, isSiteZoom, type SiteZoom } from './zoom'

const DISCORD_TIMERS = ['app', 'game', 'off'] as const

export type DiscordTimer = (typeof DISCORD_TIMERS)[number]

export interface Settings {
  activeSite: SiteId
  singleSite: SiteId | null
  accounts: SiteAccounts
  soundMuted: boolean
  volume: SiteVolume
  keepSitesLoaded: boolean
  hardwareAcceleration: boolean
  alwaysOnTop: boolean
  hideChat: boolean
  hideOpponent: boolean
  hideRatings: boolean
  numberedArrows: boolean
  reviewOnLichess: boolean
  shortcutMessages: boolean
  automaticUpdates: boolean
  notificationsEnabled: boolean
  notificationSound: boolean
  moveNotifications: boolean
  moveNotificationSound: boolean
  discordRpcEnabled: boolean
  discordActivity: boolean
  discordGameMode: boolean
  discordOwnRating: boolean
  discordOpponentName: boolean
  discordOpponentRating: boolean
  discordTimer: DiscordTimer
  anonymousErrorReporting: boolean
  onboardingCompleted: boolean
  shortcutOverrides: ShortcutOverrides
  zoom: SiteZoom
}

export const defaultSettings: Settings = {
  activeSite: DEFAULT_SITE,
  singleSite: null,
  accounts: coerceSiteAccounts(null),
  soundMuted: false,
  volume: coerceSiteVolume(null),
  keepSitesLoaded: true,
  hardwareAcceleration: true,
  alwaysOnTop: false,
  hideChat: false,
  hideOpponent: false,
  hideRatings: false,
  numberedArrows: false,
  reviewOnLichess: true,
  shortcutMessages: true,
  automaticUpdates: true,
  notificationsEnabled: true,
  // The sites already play their own sounds for game starts and moves.
  notificationSound: false,
  moveNotifications: false,
  moveNotificationSound: false,
  discordRpcEnabled: false,
  discordActivity: true,
  discordGameMode: true,
  discordOwnRating: false,
  discordOpponentName: false,
  discordOpponentRating: false,
  discordTimer: 'app',
  anonymousErrorReporting: true,
  onboardingCompleted: false,
  shortcutOverrides: {},
  zoom: coerceSiteZoom(null),
}

export type SettingKey = keyof Settings

export function canReviewOnLichess(settings: Settings): boolean {
  return !settings.singleSite && settings.reviewOnLichess
}

export function isSettingKey(key: unknown): key is SettingKey {
  return typeof key === 'string' && Object.hasOwn(defaultSettings, key)
}

export function isValidSettingValue<K extends SettingKey>(
  key: K,
  value: unknown,
): value is Settings[K] {
  if (key === 'activeSite') {
    return isSiteId(value)
  }

  if (key === 'singleSite') {
    return value === null || isSiteId(value)
  }

  if (key === 'accounts') {
    return isSiteAccounts(value)
  }

  if (key === 'discordTimer') {
    return DISCORD_TIMERS.includes(value as DiscordTimer)
  }

  if (key === 'zoom') {
    return isSiteZoom(value)
  }

  if (key === 'volume') {
    return isSiteVolume(value)
  }

  if (key === 'shortcutOverrides') {
    return isShortcutOverrides(value)
  }

  return typeof value === typeof defaultSettings[key]
}

export function coerceSettings(raw: unknown): Settings {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const result = { ...defaultSettings }

  for (const key of Object.keys(defaultSettings) as SettingKey[]) {
    const value = source[key]
    if (isValidSettingValue(key, value)) {
      result[key] = value as never
    }
  }

  result.activeSite = result.singleSite ?? result.activeSite
  result.accounts = coerceSiteAccounts(source.accounts)
  result.volume = coerceSiteVolume(source.volume)
  result.zoom = coerceSiteZoom(source.zoom)
  result.shortcutOverrides = coerceShortcutOverrides(source.shortcutOverrides)

  return result
}

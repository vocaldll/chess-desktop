import type { BrowserWindow } from 'electron'
import { activePartition } from '../shared/accounts'
import { canReviewOnLichess, type SettingKey, type Settings } from '../shared/settings'
import { SITE_ORDER } from '../shared/sites'
import { toZoomFactor } from '../shared/zoom'
import { applyVolume } from './audio'
import { applyChatVisibility } from './chat-visibility'
import { applyPresenceSettings } from './discord'
import { cancelReviews } from './lichess-import'
import { applyReviewOnLichess } from './lichess-review'
import { applyNumberedArrows } from './numbered-arrows'
import { applyPlayerAnonymity } from './player-anonymity'
import { prepareSiteSessions, stopWorkers } from './site-sessions'
import { activateSite, getSiteWebContents, releaseReplacedAccounts } from './webview'

export function applySetting(
  window: BrowserWindow | null,
  settings: Settings,
  key: SettingKey,
  previous: Settings,
): void {
  const contents = getSiteWebContents()

  switch (key) {
    case 'alwaysOnTop':
      window?.setAlwaysOnTop(settings.alwaysOnTop)
      return
    case 'soundMuted':
    case 'volume':
      for (const site of SITE_ORDER) {
        const page = getSiteWebContents(site)
        if (!page) continue
        if (key === 'soundMuted') page.setAudioMuted(settings.soundMuted)
        else applyVolume(page, settings.volume[site])
      }
      return
    case 'zoom':
      contents?.setZoomFactor(toZoomFactor(settings.zoom[settings.activeSite]))
      return
    case 'hideChat':
      applyChatVisibility(contents, settings.activeSite, settings.hideChat)
      return
    case 'hideOpponent':
    case 'hideRatings':
      applyPlayerAnonymity(
        contents,
        settings.activeSite,
        settings.hideOpponent,
        settings.hideRatings,
      )
      applyPresenceSettings(settings)
      return
    case 'numberedArrows':
      applyNumberedArrows(contents, settings.activeSite, settings.numberedArrows)
      return
    case 'reviewOnLichess':
      applyReviewOnLichess(contents, settings.activeSite, canReviewOnLichess(settings))
      return
    case 'activeSite':
    case 'singleSite':
      if (settings.singleSite) cancelReviews()
      activateSite(window)
      applyPresenceSettings(settings)
      return
    case 'accounts': {
      const current = SITE_ORDER.map((site) => activePartition(settings.accounts, site))
      const left = SITE_ORDER.map((site) => activePartition(previous.accounts, site)).filter(
        (partition) => !current.includes(partition),
      )
      if (left.length) cancelReviews()
      prepareSiteSessions(() => window)
      releaseReplacedAccounts(window)
      left.forEach(stopWorkers)
      return
    }
    case 'discordRpcEnabled':
    case 'discordActivity':
    case 'discordGameMode':
    case 'discordOwnRating':
    case 'discordOpponentName':
    case 'discordOpponentRating':
    case 'discordTimer':
      applyPresenceSettings(settings)
      return
    case 'keepSitesLoaded':
    case 'hardwareAcceleration':
    case 'shortcutMessages':
    case 'automaticUpdates':
    case 'notificationsEnabled':
    case 'notificationSound':
    case 'moveNotifications':
    case 'moveNotificationSound':
    case 'anonymousErrorReporting':
    case 'onboardingCompleted':
    case 'shortcutOverrides':
      return
    default: {
      const unhandled: never = key
      throw new Error(`Unhandled setting effect: ${unhandled}`)
    }
  }
}

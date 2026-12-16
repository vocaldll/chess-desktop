import { randomUUID } from 'node:crypto'
import {
  describePresence,
  isPlayingGame,
  type Presence,
  type PresenceLocation,
} from '../../shared/presence'
import { defaultSettings, type Settings } from '../../shared/settings'
import { SITES, type SiteId } from '../../shared/sites'
import { connect, type DiscordTransport } from './transport'

const CLIENT_ID = '1534631869575073923'
const RECONNECT_DELAY = 15_000
const APP_STARTED_AT = Date.now()
const MIN_UPDATE_INTERVAL = 4_000
const BUTTONS = [{ label: 'Chess Desktop', url: 'https://chessdesktop.app' }]

let transport: DiscordTransport | null = null
let reconnectTimer: NodeJS.Timeout | null = null
let flushTimer: NodeJS.Timeout | null = null

let enabled = false
let ready = false
let settings = defaultSettings
const locations = new Map<SiteId, PresenceLocation>()
let lastSent = ''
let lastSentAt = 0

function setActivity(presence: Presence | null): void {
  transport?.send({
    cmd: 'SET_ACTIVITY',
    nonce: randomUUID(),
    args: {
      pid: process.pid,
      activity: presence
        ? {
            details: presence.details,
            state: presence.state,
            assets: { large_image: presence.assetKey, large_text: presence.assetText },
            timestamps: presence.startedAt ? { start: presence.startedAt } : undefined,
            buttons: BUTTONS,
          }
        : undefined,
    },
  })
}

function currentLocation(): PresenceLocation {
  const { activeSite } = settings
  const visible = locations.get(activeSite) ?? {
    siteId: activeSite,
    url: SITES[activeSite].startUrl,
    role: 'unknown',
    game: null,
  }

  // A correspondence game can stay open for days, so it never outranks the visible site.
  return (
    [visible, ...locations.values()].find(
      ({ siteId, url, role, game }) => isPlayingGame(siteId, url, role) && !game?.correspondence,
    ) ?? visible
  )
}

function push(): void {
  if (!enabled || !ready) {
    return
  }

  const presence = describePresence(currentLocation(), settings, APP_STARTED_AT)
  const serialized = JSON.stringify(presence)

  if (serialized === lastSent) {
    return
  }

  const wait = MIN_UPDATE_INTERVAL - (Date.now() - lastSentAt)

  if (wait > 0) {
    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null
        push()
      }, wait)
      flushTimer.unref()
    }
    return
  }

  lastSent = serialized
  lastSentAt = Date.now()
  setActivity(presence)
}

function scheduleReconnect(): void {
  if (reconnectTimer) {
    return
  }

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    start()
  }, RECONNECT_DELAY)
  reconnectTimer.unref()
}

function start(): void {
  if (!enabled || transport || reconnectTimer) {
    return
  }

  transport = connect(CLIENT_ID, {
    onReady: () => {
      ready = true
      push()
    },
    onClose: () => {
      transport = null
      ready = false
      lastSent = ''

      if (enabled) {
        scheduleReconnect()
      }
    },
  })
}

function stop(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }

  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }

  if (ready) {
    setActivity(null)
  }

  transport?.close()
  transport = null
  ready = false
  lastSent = ''
  lastSentAt = 0
}

export function applyPresenceSettings(next: Settings): void {
  settings = next

  if (settings.discordRpcEnabled === enabled) {
    push()
    return
  }

  enabled = settings.discordRpcEnabled

  if (enabled) {
    start()
  } else {
    stop()
  }
}

export function updatePresenceLocation(location: PresenceLocation): void {
  locations.set(location.siteId, location)
  push()
}

export function clearPresenceLocation(siteId: SiteId): void {
  locations.delete(siteId)
  push()
}

export function shutdownPresence(): void {
  enabled = false
  stop()
}

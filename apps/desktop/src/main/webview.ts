import { join } from 'node:path'
import { app, type BrowserWindow, dialog, session, type WebContents } from 'electron'
import { activePartition } from '../shared/accounts'
import { type GameAlert, IPC } from '../shared/ipc-channels'
import {
  type CurrentGame,
  type GameInfo,
  type GameRole,
  isPlayingGame,
  isPuzzlePage,
  needsGameRole,
  sharesOwnRating,
} from '../shared/presence'
import { canReviewOnLichess } from '../shared/settings'
import type { ShortcutCommand } from '../shared/shortcuts'
import {
  isSiteURL,
  SITE_ORDER,
  SITES,
  type SiteId,
  type SiteLink,
  signInProvider,
  siteIdFromURL,
} from '../shared/sites'
import { toZoomFactor } from '../shared/zoom'
import { isActiveGame, updateActiveGameState } from './active-game'
import { applyVolume } from './audio'
import { applyChatVisibility } from './chat-visibility'
import { rejectCookieBanners } from './consent'
import { clearPresenceLocation, updatePresenceLocation } from './discord'
import { openExternalUrl } from './external-links'
import { clearGameAlerts, showGameNotification } from './game-alerts'
import { probeGame, probeGameMode, probeOwnTurn, probePuzzleRating } from './game-role'
import { updatePlayingState } from './keep-awake'
import { applyReviewOnLichess } from './lichess-review'
import { isLichessReview } from './lichess-review-state'
import { applyNumberedArrows } from './numbered-arrows'
import { applyPlayerAnonymity } from './player-anonymity'
import { getSettings } from './store'

const ROLE_POLL_INTERVAL = 3_000
const NON_PLAYER_CONFIRMATIONS = 2
const UNKNOWN_ATTEMPTS = 3
// Browsers let a page open windows for this long after a click or key press.
const USER_INPUT_LIFETIME = 5_000

const siteContents = new Map<SiteId, WebContents>()
const contentsSites = new WeakMap<WebContents, SiteId>()
const trackedGames = new Map<SiteId, TrackedGame>()
const trackedPuzzles = new Map<SiteId, TrackedPuzzles>()

interface TrackedGame {
  url: string
  role: GameRole
  playing: boolean
  ownTurn: boolean
  current: CurrentGame | null
  published: boolean
  probing: boolean
  nonPlayerStreak: number
  unknownStreak: number
  timer: NodeJS.Timeout
}

interface TrackedPuzzles {
  url: string
  rating: string | null
  timer: NodeJS.Timeout
}

type GetWindow = () => BrowserWindow | null

export function getSiteWebContents(siteId = getSettings().activeSite): WebContents | null {
  const contents = siteContents.get(siteId)

  if (!contents || contents.isDestroyed()) {
    siteContents.delete(siteId)
    return null
  }

  return contents
}

export async function canUnloadSite(site: SiteId): Promise<boolean> {
  const contents = getSiteWebContents(site)
  if (!contents) return true
  if (isCurrentSiteContents(contents) || contents.isLoadingMainFrame()) return false
  const url = contents.getURL()
  if (!needsGameRole(site, url)) return !isPlayingGame(site, url)
  const { role, info } = await probeGame(contents, site)
  return (
    role !== 'unknown' &&
    !isLiveGame(isPlayingGame(site, url, role), info) &&
    !contents.isDestroyed() &&
    contents.getURL() === url &&
    !isCurrentSiteContents(contents)
  )
}

export async function gameBlockingSwitch(target: SiteId): Promise<SiteId | null> {
  const { activeSite, keepSitesLoaded } = getSettings()
  if (!keepSitesLoaded && isPlayingOnSite(activeSite)) return activeSite
  return (await isInLiveGame(target)) ? target : null
}

// A correspondence game can stay open for days, so it never keeps the player in the app.
function isLiveGame(playing: boolean, game: GameInfo | null): boolean {
  return playing && !game?.correspondence
}

export function isPlayingOnSite(site: SiteId): boolean {
  const game = trackedGames.get(site)
  return game !== undefined && isLiveGame(game.playing, game.current)
}

async function isInLiveGame(site: SiteId): Promise<boolean> {
  const contents = getSiteWebContents(site)
  if (!contents || !needsGameRole(site, contents.getURL())) return false

  const { role, info } = await probeGame(contents, site)
  if (contents.isDestroyed()) return false
  // The probe waits for a loading page, which may have moved to another address by then.
  const playing = isPlayingGame(site, contents.getURL(), role)
  return isLiveGame(playing, info) || (role === 'unknown' && isPlayingOnSite(site))
}

export async function hasOngoingGame(): Promise<boolean> {
  if (isActiveGame()) {
    return true
  }

  const games = await Promise.all([...siteContents.keys()].map(isInLiveGame))
  return games.some(Boolean)
}

function isCurrentSiteContents(contents: WebContents): boolean {
  return getSiteWebContents() === contents
}

function siteIdForContents(contents: WebContents): SiteId | null {
  return contentsSites.get(contents) ?? siteIdFromURL(contents.getURL())
}

function claimSiteContents(contents: WebContents, url: string): SiteId | null {
  const siteId = siteIdFromURL(url)
  const existingSiteId = contentsSites.get(contents)

  if (!siteId || (existingSiteId && existingSiteId !== siteId)) {
    return null
  }

  if (!existingSiteId) {
    contentsSites.set(contents, siteId)
    siteContents.set(siteId, contents)
  }

  return siteId
}

function syncPlayingState(getWindow: GetWindow): void {
  const playing = [...trackedGames.keys()].some(isPlayingOnSite)
  updatePlayingState(playing)
  updateActiveGameState(getWindow(), playing)
}

async function alertPlayer(
  window: BrowserWindow | null,
  siteId: SiteId,
  contents: WebContents,
  alert: GameAlert,
): Promise<void> {
  const { activeSite, notificationsEnabled, moveNotifications } = getSettings()

  if (!window || (window.isFocused() && siteId === activeSite)) {
    return
  }

  if (!window.isFocused() && (notificationsEnabled || moveNotifications)) {
    window.flashFrame(true)
  }

  if (alert === 'start' ? notificationsEnabled : moveNotifications) {
    const mode = await probeGameMode(contents, siteId)
    if (!window.isDestroyed()) showGameNotification(window, siteId, alert, mode)
  }
}

function stopTracking(getWindow: GetWindow, siteId: SiteId): void {
  clearInterval(trackedGames.get(siteId)?.timer)
  trackedGames.delete(siteId)
  syncPlayingState(getWindow)
}

function publishPresence(siteId: SiteId, { url, role, playing, current }: TrackedGame): void {
  updatePresenceLocation({ siteId, url, role, game: playing ? current : null })
}

function publishRole(siteId: SiteId, game: TrackedGame, role: GameRole): void {
  game.role = role
  game.published = true
  game.playing = isPlayingGame(siteId, game.url, role)
  publishPresence(siteId, game)
}

async function refreshGame(getWindow: GetWindow, siteId: SiteId, game: TrackedGame): Promise<void> {
  // Page scripts wait for a slow page to load, so polls would otherwise pile up and all answer at once.
  if (game.probing) return

  const contents = getSiteWebContents(siteId)

  if (!contents || trackedGames.get(siteId) !== game || !isSiteURL(siteId, contents.getURL())) {
    return
  }

  game.probing = true
  const { role, ownTurn, info } = await probeGame(contents, siteId)
  game.probing = false

  if (trackedGames.get(siteId) !== game) {
    return
  }

  const wasPlaying = game.playing
  const wasOwnTurn = game.ownTurn

  if (role === 'playing' && info) {
    const startedAt = (wasPlaying && game.current?.startedAt) || Date.now()
    game.current = { ...info, startedAt }
  }

  updateRole(siteId, game, role)
  syncPlayingState(getWindow)

  if (role === 'playing') {
    game.ownTurn = ownTurn
  }

  if (game.playing && !wasPlaying) {
    void alertPlayer(getWindow(), siteId, contents, 'start')
  } else if (game.playing && game.ownTurn && !wasOwnTurn) {
    void alertPlayer(getWindow(), siteId, contents, 'move')
  }
}

function updateRole(siteId: SiteId, game: TrackedGame, role: GameRole): void {
  const nonPlayer = role === 'spectating' || role === 'finished' || role === 'aborted'

  game.nonPlayerStreak = nonPlayer ? game.nonPlayerStreak + 1 : 0
  game.unknownStreak = role === 'unknown' ? game.unknownStreak + 1 : 0

  if (role === 'unknown') {
    if (game.unknownStreak >= UNKNOWN_ATTEMPTS && !game.published) {
      publishRole(siteId, game, 'unknown')
    }
    return
  }

  if (nonPlayer && game.nonPlayerStreak < NON_PLAYER_CONFIRMATIONS) {
    return
  }

  const ownGameEnded =
    role === 'spectating' &&
    (game.role === 'playing' || game.role === 'finished' || game.role === 'aborted')
  const resolved = ownGameEnded ? (game.role === 'aborted' ? 'aborted' : 'finished') : role

  if (resolved !== game.role || !game.published) {
    publishRole(siteId, game, resolved)
  } else if (game.playing) {
    publishPresence(siteId, game)
  }
}

function stopTrackingPuzzles(siteId: SiteId): void {
  clearInterval(trackedPuzzles.get(siteId)?.timer)
  trackedPuzzles.delete(siteId)
}

function publishPuzzles(siteId: SiteId, { url, rating }: TrackedPuzzles): void {
  updatePresenceLocation({ siteId, url, role: 'unknown', game: null, puzzleRating: rating })
}

async function refreshPuzzles(siteId: SiteId, puzzles: TrackedPuzzles): Promise<void> {
  const settings = getSettings()
  const contents = getSiteWebContents(siteId)

  if (!contents || !settings.discordRpcEnabled || !sharesOwnRating(settings)) {
    return
  }

  const rating = await probePuzzleRating(contents, siteId)

  if (trackedPuzzles.get(siteId) === puzzles) {
    puzzles.rating = rating
    publishPuzzles(siteId, puzzles)
  }
}

function trackPuzzles(siteId: SiteId, url: string): void {
  const current = trackedPuzzles.get(siteId)

  // Lichess changes the URL after every puzzle, so the last rating stays until it is read again.
  if (current) {
    current.url = url
    publishPuzzles(siteId, current)
    return
  }

  const puzzles: TrackedPuzzles = {
    url,
    rating: null,
    timer: setInterval(() => {
      void refreshPuzzles(siteId, puzzles)
    }, ROLE_POLL_INTERVAL),
  }
  puzzles.timer.unref()
  trackedPuzzles.set(siteId, puzzles)
  publishPuzzles(siteId, puzzles)
}

function trackSite(getWindow: GetWindow, siteId: SiteId, url: string): void {
  if (!isPuzzlePage(siteId, url)) {
    stopTrackingPuzzles(siteId)
  }

  if (!isSiteURL(siteId, url)) {
    stopTracking(getWindow, siteId)
    return
  }

  if (isPuzzlePage(siteId, url)) {
    stopTracking(getWindow, siteId)
    trackPuzzles(siteId, url)
    return
  }

  const reviewing = siteId === 'lichess' && isLichessReview(url)

  if (reviewing || !needsGameRole(siteId, url)) {
    stopTracking(getWindow, siteId)
    updatePresenceLocation({
      siteId,
      url,
      role: reviewing ? 'reviewing' : 'unknown',
      game: null,
    })
    return
  }

  const current = trackedGames.get(siteId)

  if (current?.url === url) {
    return
  }

  stopTracking(getWindow, siteId)

  const game: TrackedGame = {
    url,
    role: 'unknown',
    playing: false,
    ownTurn: false,
    current: null,
    published: false,
    probing: false,
    nonPlayerStreak: 0,
    unknownStreak: 0,
    timer: setInterval(() => {
      void refreshGame(getWindow, siteId, game)
    }, ROLE_POLL_INTERVAL),
  }
  game.timer.unref()
  trackedGames.set(siteId, game)

  void refreshGame(getWindow, siteId, game)
}

function trackContents(getWindow: GetWindow, contents: WebContents, url: string): void {
  const siteId = contentsSites.get(contents)

  if (siteId && siteContents.get(siteId) === contents) {
    trackSite(getWindow, siteId, url)
  }
}

export function registerGameAlerts(window: BrowserWindow): void {
  window.on('focus', () => clearGameAlerts(window))

  // A move made just before leaving the window may not have been seen by the last poll.
  window.on('blur', () => {
    for (const [siteId, game] of trackedGames) {
      const contents = getSiteWebContents(siteId)
      if (!contents) continue
      void probeOwnTurn(contents, siteId).then((ownTurn) => {
        game.ownTurn = ownTurn
      })
    }
  })
}

export function registerAppCommands(window: BrowserWindow): void {
  window.on('app-command', (_event, command) => {
    const history = getSiteWebContents()?.navigationHistory

    if (!history) {
      return
    }

    if (command === 'browser-backward' && history.canGoBack()) {
      history.goBack()
    } else if (command === 'browser-forward' && history.canGoForward()) {
      history.goForward()
    }
  })
}

export function browserUserAgent(): string {
  const [majorVersion] = process.versions.chrome.split('.')
  const platform =
    process.platform === 'linux'
      ? 'X11; Linux x86_64'
      : process.platform === 'darwin'
        ? 'Macintosh; Intel Mac OS X 10_15_7'
        : 'Windows NT 10.0; Win64; x64'

  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${majorVersion}.0.0.0 Safari/537.36`
}

export function hardenWebviewAttachment(host: WebContents): void {
  host.on('will-attach-webview', (event, webPreferences, params) => {
    webPreferences.preload = join(__dirname, '../preload/webview.js')
    webPreferences.sandbox = true
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true

    const partition = webPreferences.partition ?? params.partition
    const { singleSite, accounts } = getSettings()
    const site = SITE_ORDER.find((id) => activePartition(accounts, id) === partition)
    if (!site || (singleSite && site !== singleSite)) {
      event.preventDefault()
      return
    }
    if (typeof params.src !== 'string' || !isSiteURL(site, params.src)) {
      params.src = SITES[site].startUrl
    }
  })
}

function hidePageContent(contents: WebContents, site: SiteId, refresh: boolean): void {
  const settings = getSettings()
  applyChatVisibility(contents, site, settings.hideChat, refresh)
  applyPlayerAnonymity(contents, site, settings.hideOpponent, settings.hideRatings, refresh)
}

function applyPageSettings(contents: WebContents, site: SiteId, refresh: boolean): void {
  const settings = getSettings()
  contents.setAudioMuted(settings.soundMuted)
  contents.setZoomFactor(toZoomFactor(settings.zoom[site]))
  applyVolume(contents, settings.volume[site])
  applyNumberedArrows(contents, site, settings.numberedArrows)
  applyReviewOnLichess(contents, site, canReviewOnLichess(settings), refresh)
}

function confirmLeavingPage(window: BrowserWindow, site: SiteId | null): boolean {
  const playing = site !== null && isPlayingOnSite(site)
  const choice = dialog.showMessageBoxSync(window, {
    type: 'warning',
    title: 'Chess Desktop',
    message: playing ? 'Leave your game?' : 'Leave this page?',
    detail: playing
      ? 'Leaving or reloading the page won’t stop the clock. You could lose on time.'
      : 'Changes you made may not be saved.',
    buttons: [playing ? 'Keep playing' : 'Stay', 'Leave'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  })
  return choice === 1
}

function configure(contents: WebContents, getWindow: () => BrowserWindow | null): void {
  claimSiteContents(contents, contents.getURL())
  contents.setUserAgent(browserUserAgent())
  contents.setAudioMuted(getSettings().soundMuted)

  function interceptSignIn(url: string): boolean {
    if (siteIdForContents(contents) !== 'chesscom') return false
    const provider = signInProvider(url)
    if (!provider) return false
    if (isCurrentSiteContents(contents)) {
      getWindow()?.webContents.send(IPC.webview.signInHelp, provider)
    }
    return true
  }

  let lastInput = -Infinity
  const noteInput = (): void => {
    lastInput = Date.now()
  }
  contents.on('before-mouse-event', (_event, { type }) => {
    if (type === 'mouseDown' || type === 'mouseUp') noteInput()
  })
  contents.on('before-input-event', (_event, { type }) => {
    if (type === 'keyDown') noteInput()
  })
  contents.on('input-event', (_event, { type }) => {
    if (type === 'gestureTap') noteInput()
  })

  async function openOffSite(url: string): Promise<void> {
    const requested = Date.now() - lastInput < USER_INPUT_LIFETIME
    const siteUrl = url.replace(/^http:/i, 'https:')
    const target = siteIdFromURL(siteUrl)
    const window = getWindow()

    if (
      window &&
      target &&
      target !== siteIdForContents(contents) &&
      !getSettings().singleSite &&
      isCurrentSiteContents(contents) &&
      !(await gameBlockingSwitch(target)) &&
      !window.isDestroyed()
    ) {
      window.webContents.send(IPC.webview.openLink, {
        siteId: target,
        url: siteUrl,
      } satisfies SiteLink)
    } else if (requested) {
      openExternalUrl(url)
    }
  }

  contents.setWindowOpenHandler(({ url }) => {
    if (interceptSignIn(url)) return { action: 'deny' }
    const siteId = siteIdForContents(contents)

    if (siteId && isSiteURL(siteId, url)) {
      contents.loadURL(url).catch(() => undefined)
    } else {
      void openOffSite(url)
    }
    return { action: 'deny' }
  })

  contents.on('will-navigate', (event, url) => {
    const siteId = siteIdForContents(contents) ?? claimSiteContents(contents, url)

    if (interceptSignIn(url)) {
      event.preventDefault()
    } else if (!siteId || !isSiteURL(siteId, url)) {
      event.preventDefault()
      void openOffSite(url)
    }
  })

  // Without an answer here, a page that asks before it is left could never be reloaded or left.
  contents.on('will-prevent-unload', (event) => {
    const window = getWindow()
    if (window && confirmLeavingPage(window, siteIdForContents(contents))) event.preventDefault()
  })

  contents.on('did-start-navigation', ({ url, isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) {
      claimSiteContents(contents, url)
    }
  })

  contents.on('will-redirect', (event) => {
    const { url, isMainFrame } = event

    if (!isMainFrame) {
      return
    }

    const siteId = siteIdForContents(contents)
    if (interceptSignIn(url)) {
      event.preventDefault()
    } else if (!siteId || !isSiteURL(siteId, url)) {
      event.preventDefault()
      void openOffSite(url)
    }
  })

  contents.on('dom-ready', () => {
    const siteId = claimSiteContents(contents, contents.getURL())

    if (!siteId || siteContents.get(siteId) !== contents) return
    applyPageSettings(contents, siteId, true)
    rejectCookieBanners(contents)
    trackContents(getWindow, contents, contents.getURL())
  })

  contents.on('did-navigate', (_event, url) => {
    const siteId = claimSiteContents(contents, url)
    // The page is painted while its scripts load, so waiting for dom-ready would show it unhidden.
    if (siteId && siteContents.get(siteId) === contents) hidePageContent(contents, siteId, true)
    trackContents(getWindow, contents, url)
  })

  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (isMainFrame) {
      claimSiteContents(contents, url)
      trackContents(getWindow, contents, url)
    }
  })

  contents.on('did-start-loading', () => {
    if (isCurrentSiteContents(contents)) {
      getWindow()?.webContents.send(IPC.webview.loadStart)
    }
  })

  contents.on('did-stop-loading', () => {
    if (isCurrentSiteContents(contents)) {
      getWindow()?.webContents.send(IPC.webview.loadStop)
    }
  })

  contents.on('zoom-changed', (_event, direction) => {
    if (isCurrentSiteContents(contents)) {
      const command: ShortcutCommand = direction === 'in' ? 'zoom-in' : 'zoom-out'
      getWindow()?.webContents.send(IPC.shortcuts.triggered, command)
    }
  })

  contents.on('destroyed', () => {
    const siteId = contentsSites.get(contents)

    if (siteId && siteContents.get(siteId) === contents) {
      releaseSite(getWindow, siteId)
    }
  })
}

function releaseSite(getWindow: GetWindow, siteId: SiteId): void {
  siteContents.delete(siteId)
  stopTracking(getWindow, siteId)
  stopTrackingPuzzles(siteId)
  clearPresenceLocation(siteId)
}

// The page of the account being left can outlive the switch for a moment.
export function releaseReplacedAccounts(window: BrowserWindow | null): void {
  const { accounts } = getSettings()

  for (const siteId of SITE_ORDER) {
    const contents = getSiteWebContents(siteId)
    if (contents && contents.session !== session.fromPartition(activePartition(accounts, siteId))) {
      releaseSite(() => window, siteId)
    }
  }
}

export function activateSite(window: BrowserWindow | null): void {
  const { activeSite } = getSettings()
  const contents = getSiteWebContents(activeSite)
  if (contents) {
    applyPageSettings(contents, activeSite, false)
    hidePageContent(contents, activeSite, false)
    trackSite(() => window, activeSite, contents.getURL())
  }
}

export function registerWebviewHandling(getWindow: () => BrowserWindow | null): void {
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'webview') {
      configure(contents, getWindow)
    }
  })
}

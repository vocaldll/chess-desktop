import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../shared/settings'

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  randomUUID: vi.fn(),
}))

vi.mock('node:crypto', () => ({ randomUUID: mocks.randomUUID }))
vi.mock('./transport', () => ({ connect: mocks.connect }))

interface Connection {
  handlers: {
    onReady: () => void
    onClose: () => void
  }
  send: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
}

const connections: Connection[] = []

const RAPID_GAME = {
  mode: 'Rapid 10+5',
  correspondence: false,
  untimed: false,
  ownRating: '1520',
  opponent: 'SomePlayer',
  opponentRating: '1480',
  startedAt: 5_000,
}

async function freshPresence() {
  vi.resetModules()
  return import('./index')
}

function enabledSettings() {
  return { ...defaultSettings, discordRpcEnabled: true }
}

describe('Discord Rich Presence lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    vi.clearAllMocks()
    connections.length = 0
    mocks.randomUUID.mockReturnValue('nonce-123')
    mocks.connect.mockImplementation((_clientId, handlers) => {
      const connection = { handlers, send: vi.fn(), close: vi.fn() }
      connections.push(connection)
      return connection
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('connects only when enabled and publishes after readiness', async () => {
    const presence = await freshPresence()

    presence.applyPresenceSettings(defaultSettings)
    expect(mocks.connect).not.toHaveBeenCalled()

    presence.applyPresenceSettings(enabledSettings())
    expect(mocks.connect).toHaveBeenCalledOnce()
    expect(connections[0].send).not.toHaveBeenCalled()

    connections[0].handlers.onReady()
    expect(connections[0].send).toHaveBeenCalledWith(
      expect.objectContaining({
        cmd: 'SET_ACTIVITY',
        nonce: 'nonce-123',
        args: expect.objectContaining({
          activity: expect.objectContaining({
            buttons: [{ label: 'Chess Desktop', url: 'https://chessdesktop.app' }],
          }),
        }),
      }),
    )

    presence.shutdownPresence()
  })

  it('rate-limits changed activity and skips duplicate updates', async () => {
    const presence = await freshPresence()
    presence.applyPresenceSettings(enabledSettings())
    connections[0].handlers.onReady()
    connections[0].send.mockClear()

    presence.updatePresenceLocation({
      siteId: 'chesscom',
      url: 'https://www.chess.com/game/123',
      role: 'playing',
      game: null,
    })
    presence.updatePresenceLocation({
      siteId: 'chesscom',
      url: 'https://www.chess.com/game/123',
      role: 'playing',
      game: null,
    })
    expect(connections[0].send).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(4_000)
    expect(connections[0].send).toHaveBeenCalledOnce()
    expect(connections[0].send.mock.calls[0][0]).toMatchObject({
      args: { activity: { details: 'In a game' } },
    })

    presence.updatePresenceLocation({
      siteId: 'chesscom',
      url: 'https://www.chess.com/game/123',
      role: 'playing',
      game: null,
    })
    await vi.advanceTimersByTimeAsync(4_000)
    expect(connections[0].send).toHaveBeenCalledOnce()

    presence.shutdownPresence()
  })

  it('publishes imported Lichess games directly as reviews', async () => {
    const presence = await freshPresence()
    presence.applyPresenceSettings(enabledSettings())
    connections[0].handlers.onReady()
    connections[0].send.mockClear()

    presence.updatePresenceLocation({
      siteId: 'lichess',
      url: 'https://lichess.org/Ab12Cd34',
      role: 'reviewing',
      game: null,
    })
    presence.applyPresenceSettings({
      ...enabledSettings(),
      activeSite: 'lichess',
    })

    await vi.advanceTimersByTimeAsync(4_000)
    expect(connections[0].send.mock.calls[0][0]).toMatchObject({
      args: { activity: { details: 'Game review' } },
    })

    presence.shutdownPresence()
  })

  it('keeps a game in progress on the status while another site is open', async () => {
    const presence = await freshPresence()
    const game = { siteId: 'chesscom', url: 'https://www.chess.com/game/123' } as const
    const published = async () => {
      await vi.advanceTimersByTimeAsync(4_000)
      return connections[0].send.mock.lastCall?.[0].args.activity
    }
    presence.applyPresenceSettings({ ...enabledSettings(), activeSite: 'lichess' })
    connections[0].handlers.onReady()

    presence.updatePresenceLocation({
      siteId: 'lichess',
      url: 'https://lichess.org/training',
      role: 'unknown',
      game: null,
    })
    presence.updatePresenceLocation({ ...game, role: 'playing', game: null })
    expect(await published()).toMatchObject({
      details: 'In a game',
      assets: { large_text: 'Chess.com' },
    })

    presence.updatePresenceLocation({ ...game, role: 'finished', game: null })
    expect(await published()).toMatchObject({
      details: 'Puzzles',
      assets: { large_text: 'Lichess' },
    })

    presence.updatePresenceLocation({ ...game, role: 'playing', game: null })
    expect(await published()).toMatchObject({ details: 'In a game' })
    presence.clearPresenceLocation('chesscom')
    expect(await published()).toMatchObject({
      details: 'Puzzles',
      assets: { large_text: 'Lichess' },
    })

    presence.shutdownPresence()
  })

  it('does not let a correspondence game replace the visible site', async () => {
    const presence = await freshPresence()
    presence.applyPresenceSettings({ ...enabledSettings(), activeSite: 'lichess' })
    presence.updatePresenceLocation({
      siteId: 'chesscom',
      url: 'https://www.chess.com/game/daily/123',
      role: 'playing',
      game: { ...RAPID_GAME, mode: 'Daily', correspondence: true },
    })
    connections[0].handlers.onReady()

    expect(connections[0].send.mock.lastCall?.[0].args.activity).toMatchObject({
      details: 'Browsing',
      assets: { large_text: 'Lichess' },
    })

    presence.shutdownPresence()
  })

  it('updates the status as soon as a game detail or the timer changes', async () => {
    const presence = await freshPresence()
    const activity = () => connections[0].send.mock.lastCall?.[0].args.activity
    presence.applyPresenceSettings(enabledSettings())
    presence.updatePresenceLocation({
      siteId: 'chesscom',
      url: 'https://www.chess.com/game/123',
      role: 'playing',
      game: RAPID_GAME,
    })
    connections[0].handlers.onReady()
    expect(activity()).toMatchObject({
      details: 'Rapid 10+5',
      state: undefined,
      timestamps: { start: 10_000 },
    })

    presence.applyPresenceSettings({
      ...enabledSettings(),
      discordOpponentName: true,
      discordTimer: 'game',
    })
    await vi.advanceTimersByTimeAsync(4_000)
    expect(activity()).toMatchObject({
      state: 'vs SomePlayer',
      timestamps: { start: RAPID_GAME.startedAt },
    })

    presence.applyPresenceSettings({ ...enabledSettings(), discordTimer: 'off' })
    await vi.advanceTimersByTimeAsync(4_000)
    expect(activity().timestamps).toBeUndefined()

    presence.shutdownPresence()
  })

  it('keeps the status unchanged by what the player does while the activity is hidden', async () => {
    const presence = await freshPresence()
    presence.applyPresenceSettings({ ...enabledSettings(), discordActivity: false })
    connections[0].handlers.onReady()
    const { activity } = connections[0].send.mock.lastCall?.[0].args ?? {}
    expect(JSON.parse(JSON.stringify(activity))).toEqual({
      assets: { large_image: 'chesscom', large_text: 'Chess.com' },
      timestamps: { start: 10_000 },
      buttons: [{ label: 'Chess Desktop', url: 'https://chessdesktop.app' }],
    })

    presence.updatePresenceLocation({
      siteId: 'chesscom',
      url: 'https://www.chess.com/game/123',
      role: 'playing',
      game: RAPID_GAME,
    })
    await vi.advanceTimersByTimeAsync(8_000)
    expect(connections[0].send).toHaveBeenCalledOnce()

    presence.shutdownPresence()
  })

  it('reconnects after a remote close while still enabled', async () => {
    const presence = await freshPresence()
    presence.applyPresenceSettings(enabledSettings())
    connections[0].handlers.onClose()

    expect(mocks.connect).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(14_999)
    expect(mocks.connect).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1)
    expect(mocks.connect).toHaveBeenCalledTimes(2)

    presence.shutdownPresence()
  })

  it('clears activity and closes the transport when disabled', async () => {
    const presence = await freshPresence()
    presence.applyPresenceSettings(enabledSettings())
    connections[0].handlers.onReady()
    connections[0].send.mockClear()

    presence.applyPresenceSettings(defaultSettings)

    expect(connections[0].send).toHaveBeenCalledWith(
      expect.objectContaining({ args: expect.objectContaining({ activity: undefined }) }),
    )
    expect(connections[0].close).toHaveBeenCalledOnce()
  })
})

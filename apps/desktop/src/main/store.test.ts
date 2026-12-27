import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../shared/settings'

const paths = vi.hoisted(() => ({ userData: '' }))
const showNotice = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  app: { getPath: () => paths.userData },
}))
vi.mock('./notices', () => ({ showNotice }))

async function freshStore() {
  vi.resetModules()
  return import('./store')
}

async function readState(): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(paths.userData, 'state.json'), 'utf8')) as Record<
    string,
    unknown
  >
}

describe('state store', () => {
  beforeEach(async () => {
    showNotice.mockClear()
    paths.userData = await mkdtemp(join(tmpdir(), 'chess-desktop-store-'))
    vi.useFakeTimers()
  })

  afterEach(async () => {
    vi.clearAllTimers()
    vi.useRealTimers()
    await rm(paths.userData, { recursive: true, force: true })
  })

  it('returns defaults when no persisted state exists', async () => {
    const store = await freshStore()

    expect(store.getSettings()).toEqual(defaultSettings)
    expect(store.getWindowBounds()).toEqual({ width: 1280, height: 820, isMaximized: false })
  })

  it('recovers from malformed persisted JSON', async () => {
    await writeFile(join(paths.userData, 'state.json'), '{invalid', 'utf8')
    const store = await freshStore()

    expect(store.getSettings()).toEqual(defaultSettings)
  })

  it.each(['', '\0\0\0\0', 'null'])(
    'restores the previous save when the state file is damaged (%j)',
    async (damaged) => {
      const store = await freshStore()
      store.setSetting('soundMuted', true)
      await store.flushState()
      store.setSetting('alwaysOnTop', true)
      await store.flushState()
      await writeFile(join(paths.userData, 'state.json'), damaged, 'utf8')

      const recovered = await freshStore()
      expect(recovered.getSettings()).toEqual({ ...defaultSettings, soundMuted: true })

      recovered.setSetting('hideChat', true)
      await recovered.flushState()
      const backup = await readFile(join(paths.userData, 'state.json.bak'), 'utf8')
      expect(JSON.parse(backup).settings).toMatchObject({ soundMuted: true })
      expect((await freshStore()).getSettings()).toMatchObject({ soundMuted: true, hideChat: true })
    },
  )

  it('coerces persisted state at the storage boundary', async () => {
    await writeFile(
      join(paths.userData, 'state.json'),
      JSON.stringify({
        settings: { activeSite: 'lichess', volume: -1, soundMuted: true },
        window: { width: 100, height: 200, x: 'invalid', y: 20, isMaximized: true },
      }),
      'utf8',
    )
    const store = await freshStore()

    expect(store.getSettings()).toEqual({
      ...defaultSettings,
      activeSite: 'lichess',
      soundMuted: true,
    })
    expect(store.getWindowBounds()).toEqual({
      width: 1024,
      height: 720,
      x: undefined,
      y: 20,
      isMaximized: true,
    })
  })

  it('activates the remaining site and preserves preferences across restarts', async () => {
    const store = await freshStore()
    store.setSetting('reviewOnLichess', false)
    expect(store.setSetting('singleSite', 'lichess').activeSite).toBe('lichess')
    expect(store.setSetting('activeSite', 'chesscom').activeSite).toBe('lichess')
    await store.flushState()

    const reopened = await freshStore()
    expect(reopened.getSettings()).toMatchObject({ activeSite: 'lichess', singleSite: 'lichess' })
    expect(reopened.setSetting('singleSite', null)).toMatchObject({
      activeSite: 'lichess',
      reviewOnLichess: false,
    })
    expect(reopened.setSetting('activeSite', 'chesscom').activeSite).toBe('chesscom')
  })

  it('remembers removed accounts across restarts and ignores anything else', async () => {
    const store = await freshStore()
    store.setRemovedPartitions(['persist:chess-alt', 'persist:chess-alt', 'persist:lichess'])
    await store.flushState()
    expect((await freshStore()).getRemovedPartitions()).toEqual([
      'persist:chess-alt',
      'persist:lichess',
    ])

    const removedPartitions = ['persist:chess-../..', 'persist:other', 'persist:', '..', 1]
    await writeFile(join(paths.userData, 'state.json'), JSON.stringify({ removedPartitions }))
    expect((await freshStore()).getRemovedPartitions()).toEqual([])
  })

  it('debounces rapid mutations and persists the latest state', async () => {
    const store = await freshStore()

    store.setSetting('volume', { chesscom: 20, lichess: 100 })
    await vi.advanceTimersByTimeAsync(499)
    await expect(access(join(paths.userData, 'state.json'))).rejects.toThrow()

    store.setSetting('volume', { chesscom: 30, lichess: 100 })
    await vi.advanceTimersByTimeAsync(499)
    await expect(access(join(paths.userData, 'state.json'))).rejects.toThrow()

    await vi.advanceTimersByTimeAsync(1)
    await store.flushState()

    expect((await readState()).settings).toMatchObject({
      volume: { chesscom: 30, lichess: 100 },
    })
  })

  it('flushes settings and window bounds immediately on request', async () => {
    const store = await freshStore()

    store.setSetting('alwaysOnTop', true)
    store.setWindowBounds({ width: 1440, height: 900, x: 10, y: 20, isMaximized: false })
    await store.flushState()

    expect(await readState()).toMatchObject({
      settings: { alwaysOnTop: true },
      window: { width: 1440, height: 900, x: 10, y: 20, isMaximized: false },
    })
  })

  it('reports background persistence failures once and retries the dirty state', async () => {
    const store = await freshStore()
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await rm(paths.userData, { recursive: true })
    await writeFile(paths.userData, 'not a directory', 'utf8')
    store.setSetting('soundMuted', true)

    await vi.advanceTimersByTimeAsync(500)
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledWith('Failed to persist state:', expect.any(Error))
    })

    store.setSetting('volume', { chesscom: 50, lichess: 100 })
    await vi.advanceTimersByTimeAsync(500)
    await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(2))
    expect(showNotice).toHaveBeenCalledExactlyOnceWith('error', "Couldn't save your settings")

    await rm(paths.userData)
    await mkdir(paths.userData)
    await expect(store.flushState()).resolves.toBeUndefined()
    expect((await readState()).settings).toMatchObject({ soundMuted: true })

    error.mockRestore()
  })

  it('rejects explicit flush failures without clearing the dirty state', async () => {
    const store = await freshStore()

    await rm(paths.userData, { recursive: true })
    await writeFile(paths.userData, 'not a directory', 'utf8')
    store.setSetting('alwaysOnTop', true)

    await expect(store.flushState()).rejects.toThrow()

    await rm(paths.userData)
    await mkdir(paths.userData)
    await store.flushState()
    expect((await readState()).settings).toMatchObject({ alwaysOnTop: true })
  })
})

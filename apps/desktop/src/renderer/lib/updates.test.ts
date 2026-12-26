import { beforeEach, describe, expect, it, vi } from 'vitest'

type Listener = (...args: unknown[]) => void

const api = {
  getInfo: vi.fn(),
  check: vi.fn(),
  download: vi.fn(),
  install: vi.fn(),
  notes: vi.fn(),
  listeners: new Map<string, Listener>(),
  onAvailable: vi.fn((listener: Listener) => api.listeners.set('available', listener)),
  onFailed: vi.fn((listener: Listener) => api.listeners.set('failed', listener)),
  onDownloaded: vi.fn((listener: Listener) => api.listeners.set('downloaded', listener)),
  onInstallFailed: vi.fn((listener: Listener) => api.listeners.set('install-failed', listener)),
}

async function freshUpdates() {
  vi.resetModules()
  window.api = { updates: api } as unknown as typeof window.api
  return (await import('./updates.svelte')).updates
}

async function noticeTitle() {
  return (await import('./notices.svelte')).notices.current?.title
}

describe('update store', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listeners.clear()
    api.getInfo.mockResolvedValue({
      version: '1.0.0',
      canCheck: true,
      downloadedVersion: null,
    })
  })

  it('loads update capabilities and an existing download', async () => {
    api.getInfo.mockResolvedValue({
      version: '1.0.0',
      canCheck: true,
      downloadedVersion: '1.1.0',
    })

    const updates = await freshUpdates()
    await vi.waitFor(() => expect(updates.info).not.toBeNull())

    expect(updates.info).toMatchObject({ version: '1.0.0', canCheck: true })
    expect(updates.downloadedVersion).toBe('1.1.0')
    expect(updates.infoFailed).toBe(false)
  })

  it('simulates a download and an install in development', async () => {
    api.getInfo.mockResolvedValue({ development: true, version: '1.2.3', canCheck: false })
    const updates = await freshUpdates()
    await vi.waitFor(() => expect(updates.info).not.toBeNull())
    vi.useFakeTimers()
    try {
      updates.simulate(true)
      expect(updates.checkResult).toEqual({ status: 'available', version: '1.3.0' })
      await vi.advanceTimersByTimeAsync(5000)
      expect(updates.downloadedVersion).toBeNull()
      updates.download()
      expect(updates.checkResult?.status).toBe('downloading')
      expect(api.download).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(3000)
      expect(updates.downloadedVersion).toBe('1.3.0')

      api.install.mockResolvedValue(false)
      await updates.install()
      expect(updates.downloadedVersion).toBe('1.3.0')

      api.install.mockResolvedValue(true)
      await updates.install()
      expect(updates).toMatchObject({
        simulating: false,
        installing: false,
        downloadedVersion: null,
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('records update information failures', async () => {
    api.getInfo.mockRejectedValue(new Error('IPC unavailable'))

    const updates = await freshUpdates()
    await vi.waitFor(() => expect(updates.infoFailed).toBe(true))

    expect(updates.info).toBeNull()
  })

  it('reopens the release notes and explains when there are none', async () => {
    const updates = await freshUpdates()
    const notes = { version: '1.0.0', html: '<h2>Changes</h2>' }
    api.notes.mockResolvedValueOnce(notes)
    await updates.reopenNotes()
    expect(api.notes).toHaveBeenCalledWith(true)
    expect(updates).toMatchObject({ notes, notesRequested: true, loadingNotes: false })

    updates.closeNotes()
    expect(updates).toMatchObject({ notes: null, notesRequested: false })

    api.notes.mockResolvedValueOnce(null)
    await updates.reopenNotes()
    expect(await noticeTitle()).toBe('This version has no release notes')

    api.notes.mockRejectedValueOnce(new Error('offline'))
    await updates.reopenNotes()
    expect(await noticeTitle()).toBe("Couldn't load the release notes")
    expect(updates).toMatchObject({ notes: null, notesRequested: false, loadingNotes: false })
  })

  it('checks once and records success or failure', async () => {
    api.check.mockResolvedValue({ status: 'current' })
    const updates = await freshUpdates()
    await vi.waitFor(() => expect(updates.info).not.toBeNull())

    const first = updates.check()
    const second = updates.check()
    await Promise.all([first, second])

    expect(api.check).toHaveBeenCalledOnce()
    expect(updates.checkResult).toEqual({ status: 'current' })
    expect(updates.checking).toBe(false)
    expect(await noticeTitle()).toBeUndefined()

    api.check.mockRejectedValue(new Error('offline'))
    await updates.check()
    expect(updates.checkResult).toEqual({ status: 'error' })
    expect(await noticeTitle()).toBe("Couldn't check for updates")
  })

  it('reacts to background updater events and guards installation', async () => {
    const updates = await freshUpdates()
    await vi.waitFor(() => expect(updates.info).not.toBeNull())

    api.listeners.get('available')?.('1.2.0')
    expect(updates.checkResult).toEqual({ status: 'available', version: '1.2.0' })

    updates.download()
    updates.download()
    expect(api.download).toHaveBeenCalledOnce()
    api.listeners.get('downloaded')?.('1.2.0')
    expect(updates.downloadedVersion).toBe('1.2.0')

    api.install.mockResolvedValue(true)
    void updates.install()
    void updates.install()
    expect(api.install).toHaveBeenCalledOnce()
    expect(updates.installing).toBe(true)

    api.listeners.get('install-failed')?.()
    expect(updates.installing).toBe(false)
    expect(await noticeTitle()).toBe("Couldn't install the update")
    api.listeners.get('failed')?.()
    expect(updates.checkResult).toEqual({ status: 'error' })
  })

  it('offers the update again when the player keeps playing', async () => {
    api.install.mockResolvedValue(false)
    const updates = await freshUpdates()
    api.listeners.get('downloaded')?.('1.2.0')

    await updates.install()

    expect(updates.installing).toBe(false)
    expect(updates.downloadedVersion).toBe('1.2.0')
    expect(await noticeTitle()).toBeUndefined()
  })

  it('reports failed downloads but not failed background checks', async () => {
    const updates = await freshUpdates()
    await vi.waitFor(() => expect(updates.info).not.toBeNull())

    api.listeners.get('failed')?.()
    expect(await noticeTitle()).toBeUndefined()

    api.listeners.get('available')?.('1.2.0')
    updates.download()
    api.listeners.get('failed')?.()
    expect(await noticeTitle()).toBe("Couldn't download the update")
  })
})

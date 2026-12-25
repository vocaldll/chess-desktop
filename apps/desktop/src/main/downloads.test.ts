import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fromPartition: vi.fn(),
  showItemInFolder: vi.fn(),
  showNotice: vi.fn(),
}))

vi.mock('electron', () => ({
  session: { fromPartition: mocks.fromPartition },
  shell: { showItemInFolder: mocks.showItemInFolder },
}))
vi.mock('./notices', () => ({ showNotice: mocks.showNotice }))

type Downloads = typeof import('./downloads')

describe('downloads', () => {
  const sessions = new Map<string, EventEmitter>()
  let downloads: Downloads

  function start(partition: string, name = 'renamed.pgn') {
    const item = Object.assign(new EventEmitter(), {
      getSavePath: () => join('home', 'Downloads', name),
      getFilename: () => 'game.pgn',
      cancel: vi.fn(() => item.emit('done', {}, 'cancelled')),
    })
    sessions.get(partition)?.emit('will-download', {}, item)
    return item
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.resetModules()
    sessions.clear()
    mocks.fromPartition.mockImplementation((partition: string) => {
      const session = new EventEmitter()
      sessions.set(partition, session)
      return session
    })
    downloads = await import('./downloads')
    downloads.registerDownloads()
  })

  it.each(['persist:chess', 'persist:lichess'])('names the saved file for %s', (partition) => {
    start(partition).emit('done', {}, 'completed')
    expect(mocks.showNotice).toHaveBeenCalledExactlyOnceWith(
      'saved',
      'Saved renamed.pgn to Downloads',
    )
  })

  it('shows the last saved file in its folder', () => {
    downloads.showLastDownload()
    expect(mocks.showItemInFolder).not.toHaveBeenCalled()

    start('persist:chess', 'first.pgn').emit('done', {}, 'completed')
    start('persist:lichess', 'second.pgn').emit('done', {}, 'completed')
    start('persist:chess', 'cancelled.pgn').emit('done', {}, 'cancelled')
    start('persist:chess', 'interrupted.pgn').emit('done', {}, 'interrupted')
    downloads.showLastDownload()

    expect(mocks.showItemInFolder).toHaveBeenCalledExactlyOnceWith(
      join('home', 'Downloads', 'second.pgn'),
    )
  })

  it('reports interrupted downloads but not ones the user cancels', () => {
    start('persist:chess').emit('done', {}, 'cancelled')
    expect(mocks.showNotice).not.toHaveBeenCalled()
    start('persist:chess').emit('done', {}, 'interrupted')
    expect(mocks.showNotice).toHaveBeenCalledExactlyOnceWith('error', "Couldn't download game.pgn")
  })

  it('reports and discards a download whose connection drops', async () => {
    const item = start('persist:chess')
    item.emit('updated', {}, 'progressing')
    expect(mocks.showNotice).not.toHaveBeenCalled()
    item.emit('updated', {}, 'interrupted')
    await vi.waitFor(() => expect(item.cancel).toHaveBeenCalledOnce())
    expect(mocks.showNotice).toHaveBeenCalledExactlyOnceWith('error', "Couldn't download game.pgn")
  })
})

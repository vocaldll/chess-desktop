import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  showItemInFolder: vi.fn(),
  showNotice: vi.fn(),
}))

vi.mock('electron', () => ({
  shell: { showItemInFolder: mocks.showItemInFolder },
}))
vi.mock('./notices', () => ({ showNotice: mocks.showNotice }))

type Downloads = typeof import('./downloads')

describe('downloads', () => {
  let siteSession: EventEmitter
  let downloads: Downloads

  function start(name = 'renamed.pgn') {
    const item = Object.assign(new EventEmitter(), {
      getSavePath: () => join('home', 'Downloads', name),
      getFilename: () => 'game.pgn',
      cancel: vi.fn(() => item.emit('done', {}, 'cancelled')),
    })
    siteSession.emit('will-download', {}, item)
    return item
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.resetModules()
    siteSession = new EventEmitter()
    downloads = await import('./downloads')
    downloads.trackDownloads(siteSession as never)
  })

  it('names the saved file', () => {
    start().emit('done', {}, 'completed')
    expect(mocks.showNotice).toHaveBeenCalledExactlyOnceWith(
      'saved',
      'Saved renamed.pgn to Downloads',
    )
  })

  it('shows the last saved file in its folder', () => {
    downloads.showLastDownload()
    expect(mocks.showItemInFolder).not.toHaveBeenCalled()

    start('first.pgn').emit('done', {}, 'completed')
    start('second.pgn').emit('done', {}, 'completed')
    start('cancelled.pgn').emit('done', {}, 'cancelled')
    start('interrupted.pgn').emit('done', {}, 'interrupted')
    downloads.showLastDownload()

    expect(mocks.showItemInFolder).toHaveBeenCalledExactlyOnceWith(
      join('home', 'Downloads', 'second.pgn'),
    )
  })

  it('reports interrupted downloads but not ones the user cancels', () => {
    start().emit('done', {}, 'cancelled')
    expect(mocks.showNotice).not.toHaveBeenCalled()
    start().emit('done', {}, 'interrupted')
    expect(mocks.showNotice).toHaveBeenCalledExactlyOnceWith('error', "Couldn't download game.pgn")
  })

  it('reports and discards a download whose connection drops', async () => {
    const item = start()
    item.emit('updated', {}, 'progressing')
    expect(mocks.showNotice).not.toHaveBeenCalled()
    item.emit('updated', {}, 'interrupted')
    await vi.waitFor(() => expect(item.cancel).toHaveBeenCalledOnce())
    expect(mocks.showNotice).toHaveBeenCalledExactlyOnceWith('error', "Couldn't download game.pgn")
  })
})

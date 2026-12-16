// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'

const installMasterGain = vi.hoisted(() => vi.fn())
const installNumberedArrows = vi.hoisted(() => vi.fn())
const electron = vi.hoisted(() => ({
  on: vi.fn<(channel: string, listener: () => void) => void>(),
  sendToHost: vi.fn(),
}))

vi.mock('./audio', () => ({ installMasterGain }))
vi.mock('./numbered-arrows', () => ({ installNumberedArrows }))
vi.mock('electron', () => ({
  ipcRenderer: {
    on: electron.on,
    sendToHost: electron.sendToHost,
  },
}))

await import('./webview')

const masterGainInstallCount = installMasterGain.mock.calls.length
const numberedArrowsInstallCount = installNumberedArrows.mock.calls.length
const ipcHandlers = new Map(electron.on.mock.calls)

describe('guest webview preload', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    electron.sendToHost.mockClear()
    document.body.innerHTML = ''
    history.replaceState({}, '', '/')
  })

  it('installs master volume handling', () => {
    expect(masterGainInstallCount).toBe(1)
  })

  it('installs numbered arrow handling', () => {
    expect(numberedArrowsInstallCount).toBe(1)
  })

  it.each([
    [3, 'back'],
    [4, 'forward'],
  ])('routes mouse button %i to history.%s', (button, direction) => {
    const navigate = vi.spyOn(history, direction as 'back' | 'forward').mockImplementation(() => {})
    const event = new MouseEvent('mouseup', { button, cancelable: true })
    const preventDefault = vi.spyOn(event, 'preventDefault')

    window.dispatchEvent(event)

    expect(preventDefault).toHaveBeenCalledOnce()
    expect(navigate).toHaveBeenCalledOnce()
  })

  it('ignores ordinary mouse buttons', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const forward = vi.spyOn(history, 'forward').mockImplementation(() => {})

    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }))

    expect(back).not.toHaveBeenCalled()
    expect(forward).not.toHaveBeenCalled()
  })

  it('reads the current Chess.com PGN through the share dialog', async () => {
    history.replaceState({}, '', '/game/live/123')
    const pgn = '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 1-0'
    document.body.innerHTML = `
      <button data-review-on-lichess
        data-review-game-url="https://www.chess.com/game/live/123">Review on Lichess</button>
      <button aria-label="Teilen"><svg data-glyph="graph-nodes-share"></svg></button>
    `
    document
      .querySelector<HTMLButtonElement>('button[aria-label="Teilen"]')
      ?.addEventListener('click', () => {
        const modal = document.createElement('div')
        modal.id = 'share-modal'
        modal.innerHTML = `<dialog open><div pgn="${pgn.replaceAll('"', '&quot;')}"></div><button aria-label="Schließen"><span data-glyph="mark-cross"></span></button></dialog>`
        modal.querySelector('button')?.addEventListener('click', () => modal.remove())
        document.body.append(modal)
      })

    document.querySelector<HTMLButtonElement>('[data-review-on-lichess]')?.click()

    await vi.waitFor(() => {
      expect(electron.sendToHost).toHaveBeenCalledWith('review-on-lichess', pgn)
    })
    expect(document.querySelector('#share-modal')).toBeNull()
  })

  it('requests a history export without navigating the current page', () => {
    history.replaceState({}, '', '/analysis/game/live/123')
    document.body.innerHTML = `
      <button data-review-on-lichess
        data-review-game-url="https://www.chess.com/game/live/456">Review on Lichess</button>
    `

    document.querySelector<HTMLButtonElement>('[data-review-on-lichess]')?.click()

    expect(electron.sendToHost.mock.calls).toEqual([
      ['review-on-lichess-started'],
      ['review-on-lichess', 'https://www.chess.com/game/live/456'],
    ])
  })

  it('restores the review button when the hidden import fails', async () => {
    history.replaceState({}, '', '/game/live/123')
    const pgn = '[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 1-0'
    document.body.innerHTML = `
      <button data-review-on-lichess
        data-review-game-url="https://www.chess.com/game/live/123">Review on Lichess</button>
      <button aria-label="Teilen"><svg data-glyph="graph-nodes-share"></svg></button>
    `
    document
      .querySelector<HTMLButtonElement>('button[aria-label="Teilen"]')
      ?.addEventListener('click', () => {
        const modal = document.createElement('div')
        modal.id = 'share-modal'
        modal.innerHTML = `<dialog open><div pgn="${pgn.replaceAll('"', '&quot;')}"></div></dialog>`
        document.body.append(modal)
      })

    const button = document.querySelector<HTMLButtonElement>(
      '[data-review-on-lichess]',
    ) as HTMLButtonElement
    button.click()

    await vi.waitFor(() => expect(button.disabled).toBe(true))
    expect(button.textContent).toBe('Review on Lichess')
    const failureHandler = ipcHandlers.get('review-on-lichess-failed')
    expect(failureHandler).toBeTypeOf('function')
    failureHandler?.()

    expect(button.disabled).toBe(false)
    expect(button.hasAttribute('aria-busy')).toBe(false)
  })
})

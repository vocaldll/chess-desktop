// @vitest-environment jsdom

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { installReviewButtons as install, removeReviewButtons } from './lichess-review'

const installReviewButtons = () => install('<svg xmlns="http://www.w3.org/2000/svg"></svg>')

describe('Chess.com Lichess review buttons', () => {
  beforeAll(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    )
  })

  afterEach(() => {
    removeReviewButtons()
    document.body.innerHTML = ''
  })

  it('adds full and compact actions beside review buttons', () => {
    document.body.innerHTML = `
      <a class="cc-button-component_08ae8e4 cc-button-primary_08ae8e4" aria-label="Game Review"
        href="/analysis/game/live/123?tab=review">Game Review</a>
      <a class="cc-button-component game-accuracy-review-button"
        href="/analysis/game/daily/456?flip=true">Review</a>
      <a class="quick-analysis-tally-component" aria-label="Game Review"
        href="/analysis/game/live/789?tab=review">Stats</a>
    `

    installReviewButtons()

    const buttons = document.querySelectorAll<HTMLButtonElement>('[data-review-on-lichess]')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].textContent).toBe('Review on Lichess')
    expect(buttons[0].querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(buttons[0].getAttribute('data-review-on-lichess')).toBe('full')
    expect(buttons[0].getAttribute('data-review-game-url')).toBe(
      'http://localhost:3000/game/live/123',
    )
    expect(buttons[1].textContent).toBe('Lichess')
    expect(buttons[1].getAttribute('data-review-on-lichess')).toBe('compact')
    expect(buttons[1].getAttribute('data-review-game-url')).toBe(
      'http://localhost:3000/game/daily/456',
    )
  })

  it('adds actions on translated pages', () => {
    document.body.innerHTML = `
      <a class="cc-button-component" aria-label="Partieanalyse"
        href="/de/analysis/game/live/123?tab=review">Partieanalyse</a>
      <a class="cc-button-component" aria-label="Eigenanalyse"
        href="/de/analysis/game/live/123?tab=analysis">Eigenanalyse</a>
    `

    installReviewButtons()

    const buttons = document.querySelectorAll('[data-review-on-lichess]')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].getAttribute('data-review-game-url')).toBe(
      'http://localhost:3000/game/live/123',
    )
  })

  it('observes dynamically rendered review buttons without duplicating actions', async () => {
    installReviewButtons()
    installReviewButtons()

    document.body.insertAdjacentHTML(
      'beforeend',
      '<a class="cc-button-component" href="/analysis/game/live/123?tab=review">Review</a>',
    )

    await vi.waitFor(() => {
      expect(document.querySelectorAll('[data-review-on-lichess]')).toHaveLength(1)
    })
  })

  it('skips selector searches on moving pieces', async () => {
    const board = document.createElement('wc-chess-board')
    document.body.append(board)
    installReviewButtons()
    const piece = document.createElement('div')
    const query = vi.spyOn(piece, 'querySelector')
    board.append(piece)
    piece.remove()
    await Promise.resolve()
    expect(query).not.toHaveBeenCalled()
  })

  it('ignores unrelated page mutations', async () => {
    installReviewButtons()
    const query = vi.spyOn(document, 'querySelectorAll')

    document.body.append(document.createElement('div'))
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(query).not.toHaveBeenCalled()
    query.mockRestore()
  })
})

import { fireEvent, render, screen, within } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import Showcase from './Showcase'

function drag(element: Element, distance: number) {
  const pointer = { isPrimary: true, button: 0, buttons: 1 }
  fireEvent.pointerDown(element, { ...pointer, clientX: 200 })
  fireEvent.pointerMove(element, { ...pointer, clientX: 200 + distance })
  fireEvent.pointerUp(element, { ...pointer, clientX: 200 + distance })
  fireEvent.click(element, { detail: 1 })
}

describe('Showcase', () => {
  it('loads the selected window and opens the same view at full size', () => {
    render(<Showcase />)
    const figure = within(screen.getByRole('figure'))
    expect(figure.getByRole('img')).toHaveAttribute('fetchpriority', 'high')
    expect(figure.getByRole('img')).toHaveAttribute('srcset', expect.stringContaining('672w'))
    fireEvent.click(figure.getByRole('button', { name: 'Lichess' }))
    expect(figure.getByRole('button', { name: 'Lichess' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(figure.getByRole('button', { name: /View full size/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/lichess-home-1440.webp')
    fireEvent.click(within(dialog).getByRole('img'))
    expect(dialog).toHaveAttribute('open')
    fireEvent.click(dialog)
    expect(dialog).not.toHaveAttribute('open')
  })

  it('wraps in both directions and keeps the selected view after closing', () => {
    render(<Showcase />)
    fireEvent.click(screen.getByRole('button', { name: /View full size/ }))
    const dialog = screen.getByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/lichess-home-1440.webp')
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/chesscom-home-1440.webp')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lichess' }))
    fireEvent.click(dialog)
    expect(screen.getByRole('img')).toHaveAttribute('src', '/lichess-home-1440.webp')
  })

  it('swipes between windows without opening the full size view', () => {
    render(<Showcase />)
    const figure = screen.getByRole('figure')
    const trigger = within(figure).getByRole('button', { name: /View full size/ })

    drag(trigger, -20)
    expect(figure).toHaveAttribute('data-active-shot', 'Chess.com')
    drag(trigger, 80)
    expect(figure).toHaveAttribute('data-active-shot', 'Chess.com')
    drag(trigger, -80)
    expect(figure).toHaveAttribute('data-active-shot', 'Lichess')
    drag(trigger, 80)
    expect(figure).toHaveAttribute('data-active-shot', 'Chess.com')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(trigger, { detail: 0 })
    expect(screen.getByRole('dialog')).toHaveAttribute('open')
  })
})

import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Showcase from './Showcase'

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
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/lichess-analysis-1440.webp')
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/chesscom-home-1440.webp')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Analysis' }))
    fireEvent.click(dialog)
    expect(screen.getByRole('img')).toHaveAttribute('src', '/lichess-analysis-1440.webp')
  })
})

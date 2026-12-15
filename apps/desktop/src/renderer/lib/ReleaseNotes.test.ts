import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReleaseNotes from './ReleaseNotes.svelte'

const openLink = vi.fn()

describe('ReleaseNotes', () => {
  beforeEach(() => {
    openLink.mockReset()
    window.api = {
      updates: { openLink },
      shortcuts: { setRecording: vi.fn() },
    } as unknown as typeof window.api
    HTMLDialogElement.prototype.show = function () {
      this.open = true
    }
    // jsdom has no Sanitizer API.
    Element.prototype.setHTML = function (html) {
      this.innerHTML = html
    }
  })

  it('shows formatted notes and opens their links in the browser', async () => {
    const user = userEvent.setup()
    render(ReleaseNotes, {
      notes: {
        version: '1.2.3',
        html: '<h2>Fixes</h2><p>Closes <a href="https://example.com/5"><b>#5</b></a></p>',
      },
      onClose: vi.fn(),
    })

    expect(screen.getByRole('heading', { name: 'Fixes' })).toBeInTheDocument()

    await user.click(screen.getByText('#5'))
    expect(openLink).toHaveBeenLastCalledWith('https://example.com/5')

    await user.click(screen.getByText('View on GitHub'))
    expect(openLink).toHaveBeenLastCalledWith(
      'https://github.com/vocaldll/chess-desktop/releases/tag/v1.2.3',
    )
  })
})

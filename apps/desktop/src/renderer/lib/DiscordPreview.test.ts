import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { afterEach, expect, it } from 'vitest'
import { defaultSettings } from '$shared/settings'
import DiscordPreview from './DiscordPreview.svelte'
import { settings } from './settings.svelte'

afterEach(() => {
  settings.current = { ...defaultSettings }
})

it('follows the Discord settings as they change', async () => {
  render(DiscordPreview)
  const profile = screen.getByRole('region', { name: 'Discord profile preview' })
  expect(profile).toHaveTextContent('Rapid 10+5')
  expect(profile).toHaveTextContent('1:04:12')
  expect(profile).not.toHaveTextContent('SomePlayer')

  settings.current = {
    ...defaultSettings,
    activeSite: 'lichess',
    discordOwnRating: true,
    discordOpponentName: true,
    discordOpponentRating: true,
    discordTimer: 'game',
  }
  await tick()
  expect(profile).toHaveTextContent('Rapid 10+5 · 1520 Elo')
  expect(profile).toHaveTextContent('vs SomePlayer (1480)')
  expect(profile).toHaveTextContent(/(?<!:)4:12/)
})

it('keeps the site logo and timer when the activity is hidden', () => {
  settings.current = { ...defaultSettings, discordActivity: false, discordOpponentName: true }
  render(DiscordPreview)
  const profile = screen.getByRole('region', { name: 'Discord profile preview' })
  expect(profile).not.toHaveTextContent('Rapid')
  expect(profile).not.toHaveTextContent('SomePlayer')
  expect(profile).toHaveTextContent('1:04:12')
  expect(screen.getByTitle('Chess.com')).toBeVisible()
})

it('previews activities other than playing', async () => {
  const user = userEvent.setup()
  render(DiscordPreview)

  await user.click(screen.getByRole('radio', { name: 'Puzzles' }))
  expect(screen.getAllByText('Puzzles')).toHaveLength(2)
  expect(screen.queryByText('Chess.com')).not.toBeInTheDocument()

  settings.current = { ...defaultSettings, discordOwnRating: true }
  expect(await screen.findByText('Puzzles · 2100 Elo')).toBeVisible()

  await user.click(screen.getByRole('radio', { name: 'Browsing' }))
  expect(screen.getAllByText('Browsing')).toHaveLength(2)
})

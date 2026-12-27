import { render, screen, within } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { tick } from 'svelte'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { isSiteAccounts } from '$shared/accounts'
import { defaultSettings, type Settings } from '$shared/settings'
import AccountDialog from './AccountDialog.svelte'
import AccountSettings from './AccountSettings.svelte'
import { type AccountPrompt, accounts } from './accounts.svelte'
import { activeGame } from './active-game.svelte'
import { notices } from './notices.svelte'
import SiteWebview from './SiteWebview.svelte'
import { settings } from './settings.svelte'

const main = { id: 'main', name: 'Main' }
const alt = { id: 'alt', name: 'Speedrun' }

describe('accounts', () => {
  const gameBlockingSwitch = vi.fn()
  const clearData = vi.fn()

  beforeAll(() => {
    HTMLDialogElement.prototype.show = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
    }
  })

  afterAll(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'show')
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  })

  beforeEach(() => {
    gameBlockingSwitch.mockReset().mockResolvedValue(null)
    clearData.mockReset().mockResolvedValue(undefined)
    settings.current = {
      ...defaultSettings,
      accounts: { ...defaultSettings.accounts, chesscom: { active: 'main', list: [main, alt] } },
    }
    activeGame.retainedSites = []
    accounts.prompt = null
    notices.current = null
    window.api = {
      settings: {
        set: async (key: keyof Settings, value: unknown) => {
          // IPC copies values, which fails for the reactive objects Svelte uses.
          return { ...plain(settings.current), [key]: structuredClone(value) }
        },
      },
      shortcuts: { onCommand: () => () => undefined, setRecording: vi.fn() },
      webview: {
        gameBlockingSwitch,
        clearData,
        onLoadStart: () => () => undefined,
        onLoadStop: () => () => undefined,
      },
    } as unknown as typeof window.api
  })

  function plain(value: Settings): Settings {
    return JSON.parse(JSON.stringify(value))
  }

  function openPages(container: HTMLElement): (string | null)[] {
    return [...container.querySelectorAll('webview')].map((page) => page.getAttribute('partition'))
  }

  function ask(prompt: AccountPrompt) {
    const onClose = vi.fn()
    render(AccountDialog, { prompt, onClose })
    return onClose
  }

  it('replaces the page of one account with a new page for the other', async () => {
    activeGame.retainedSites = ['lichess']
    const { container } = render(SiteWebview)
    const [chesscom, lichess] = container.querySelectorAll('webview')
    expect(openPages(container)).toEqual(['persist:chess', 'persist:lichess'])

    await accounts.switchTo('chesscom', 'alt')
    await tick()

    expect(openPages(container)).toEqual(['persist:chess-alt', 'persist:lichess'])
    expect(chesscom.isConnected).toBe(false)
    expect(lichess.isConnected).toBe(true)
    expect(container.querySelector('.active')).toHaveAttribute('src', 'https://www.chess.com/')
  })

  it("opens the other site when one of its accounts is chosen, even if it's current", async () => {
    settings.current.activeSite = 'lichess'
    await accounts.switchTo('chesscom', 'main')

    expect(settings.current.activeSite).toBe('chesscom')
    expect(gameBlockingSwitch).not.toHaveBeenCalled()
  })

  it('stays on the account until a live game ends', async () => {
    gameBlockingSwitch.mockResolvedValue('chesscom')

    await accounts.switchTo('chesscom', 'alt')
    await accounts.choose({ siteId: 'chesscom', action: 'add' })
    await accounts.add('chesscom', 'New')
    await accounts.remove('chesscom', 'main')

    expect(settings.current.accounts.chesscom).toEqual({ active: 'main', list: [main, alt] })
    expect(accounts.prompt).toBeNull()
    expect(clearData).not.toHaveBeenCalled()
    expect(notices.current?.title).toBe('Finish your Chess.com game first')
  })

  it('adds a named account and opens it', async () => {
    const user = userEvent.setup()
    settings.current.activeSite = 'lichess'
    const onClose = ask({ kind: 'add', siteId: 'chesscom' })
    const name = screen.getByRole('textbox', { name: 'Label' })
    const add = screen.getByRole('button', { name: 'Add account' })
    expect(name).toHaveFocus()
    expect(add).toBeDisabled()

    await user.type(name, 'SPEEDRUN')
    expect(add).toBeDisabled()
    expect(name).toBeInvalid()
    await user.clear(name)
    await user.type(name, '  Secret & co ')
    await user.click(add)

    expect(onClose).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(settings.current.activeSite).toBe('chesscom'))
    const { active, list } = settings.current.accounts.chesscom
    expect(list.map((account) => account.name)).toEqual(['Main', 'Speedrun', 'Secret & co'])
    expect(active).toBe(list[2].id)
    expect(isSiteAccounts(plain(settings.current).accounts)).toBe(true)
  })

  it('mentions Discord only while Rich Presence is on', () => {
    settings.current.discordRpcEnabled = true
    ask({ kind: 'add', siteId: 'chesscom' })
    expect(screen.getByText(/Discord Rich Presence is on/)).toBeInTheDocument()
  })

  it.each([
    ['chesscom', /Chess\.com only allows more than one account with prior approval.*banned/],
    ['lichess', /Lichess doesn’t allow more than one account.*banned/],
  ] as const)('warns about the account rules of %s before adding one', (siteId, warning) => {
    ask({ kind: 'add', siteId })
    expect(screen.getByText(warning)).toBeInTheDocument()
  })

  it('renames an account without touching its data', async () => {
    const user = userEvent.setup()
    ask({ kind: 'rename', siteId: 'chesscom', account: alt })
    const name = screen.getByRole('textbox', { name: 'Label' })
    expect(name).toHaveValue('Speedrun')
    expect(name).toBeValid()

    await user.clear(name)
    await user.type(name, 'Streaming')
    await user.click(screen.getByRole('button', { name: 'Rename' }))

    await vi.waitFor(() =>
      expect(settings.current.accounts.chesscom).toEqual({
        active: 'main',
        list: [main, { id: 'alt', name: 'Streaming' }],
      }),
    )
    expect(clearData).not.toHaveBeenCalled()
  })

  it('closes the current account before deleting its data', async () => {
    const { container } = render(SiteWebview)
    let openWhileClearing: (string | null)[] = []
    clearData.mockImplementation(async () => {
      openWhileClearing = openPages(container)
    })

    await accounts.remove('chesscom', 'main')

    expect(clearData).toHaveBeenCalledExactlyOnceWith('chesscom', 'main')
    expect(openWhileClearing).toEqual(['persist:chess-alt'])
    expect(settings.current.accounts.chesscom).toEqual({ active: 'alt', list: [alt] })
  })

  it('keeps an account listed when its data could not be deleted', async () => {
    clearData.mockRejectedValue(new Error('failed'))

    await accounts.remove('chesscom', 'alt')

    expect(settings.current.accounts.chesscom).toEqual({ active: 'main', list: [main, alt] })
    expect(notices.current?.title).toBe("Couldn't remove the account. Try again.")
    expect(accounts.removing).toBeNull()
  })

  it('moves cleared accounts to new storage, keeping labels and accounts added meanwhile', async () => {
    const added = { id: 'added', name: 'Added' }
    clearData.mockImplementation(async () => {
      settings.current.accounts.chesscom.list.push(added)
    })

    await accounts.clearData('chesscom')

    expect(clearData).toHaveBeenCalledExactlyOnceWith('chesscom')
    const { active, list } = settings.current.accounts.chesscom
    expect(list.map(({ name }) => name)).toEqual(['Main', 'Speedrun', 'Added'])
    expect(list[2]).toEqual(added)
    expect(active).toBe(list[0].id)
    expect(['main', 'alt']).not.toContain(list[0].id)
    expect(['main', 'alt']).not.toContain(list[1].id)
    expect(isSiteAccounts(plain(settings.current).accounts)).toBe(true)
    expect(accounts.clearing).toBeNull()
  })

  it('lists the accounts of enabled sites and never offers to remove the last one', async () => {
    const user = userEvent.setup()
    render(AccountSettings)
    const chesscom = screen.getByRole('group', { name: 'Chess.com accounts' })
    const lichess = screen.getByRole('group', { name: 'Lichess accounts' })
    expect(within(chesscom).getAllByRole('button', { name: /^Remove/ })).toHaveLength(2)
    expect(within(lichess).queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument()

    await user.click(within(chesscom).getByRole('button', { name: 'Remove Speedrun' }))
    expect(accounts.prompt).toEqual({ kind: 'remove', siteId: 'chesscom', account: alt })

    settings.current.singleSite = 'chesscom'
    await tick()
    expect(screen.queryByRole('group', { name: 'Lichess accounts' })).not.toBeInTheDocument()
  })
})

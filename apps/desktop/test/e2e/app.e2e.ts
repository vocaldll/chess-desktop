import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $, browser, expect } from '@wdio/globals'

interface TestSettings {
  activeSite: string
  anonymousErrorReporting: boolean
  onboardingCompleted: boolean
  shortcutOverrides: Record<
    string,
    Record<string, { key: string; control: boolean; alt: boolean; shift: boolean } | null>
  >
}

async function readSettings(): Promise<TestSettings> {
  return browser.execute(() => {
    const api = (
      window as typeof window & {
        api: { settings: { getAll: () => Promise<TestSettings> } }
      }
    ).api

    return api.settings.getAll()
  })
}

async function selectSettingsTab(name: string): Promise<void> {
  await $('[role="tablist"]').$(`aria/${name}`).click()
  await expect($('[role="tabpanel"] h2')).toHaveText(name)
}

describe('Chess Desktop', () => {
  it('asks sites not to sell or share personal data', async () => {
    const enabled = await browser.execute(
      () => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl,
    )
    expect(enabled).toBe(true)
  })

  it('completes onboarding and restores the selected site after a reload', async () => {
    const welcome = $('[role="dialog"][aria-label="Welcome"]')
    await expect(welcome).toBeDisplayed()
    await expect($('h2=Where do you play?')).toBeDisplayed()
    await expect($('.titlebar')).not.toExist()
    const welcomeText = await $('.welcome p').getText()
    await expect($('.crash-consent input')).toBeSelected()

    await $('.welcome .choice:nth-child(2)').click()
    await expect($('h2=Switch sites anytime')).toBeDisplayed()
    await expect($('aria/Settings')).toBeDisplayed()
    await expect($('.titlebar [aria-label="Back"]')).toBeDisabled()
    await $('.card').$('button=Next').click()
    await expect($('h2=Jump straight to a page')).toBeDisplayed()
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const spot = document.querySelector('.spotlight')?.getBoundingClientRect()
          const bar = document.querySelector('.urlbar')?.getBoundingClientRect()
          const switcher = document.querySelector('.switcher')?.getBoundingClientRect()
          return (
            !!spot && !!bar && !!switcher && spot.left >= switcher.right && spot.right >= bar.right
          )
        }),
      {
        timeoutMsg:
          'Address spotlight should span the URL and its actions, excluding the site switcher',
      },
    )
    await $('.card').$('button=Skip').click()
    await welcome.waitForExist({ reverse: true })

    await browser.waitUntil(async () => {
      const settings = await readSettings()
      return settings.activeSite === 'lichess' && settings.onboardingCompleted
    })

    const address = $('aria/Address')
    await expect(address).toHaveValue('https://lichess.org/')

    const dragGap = await browser.execute(() => {
      const home = document.querySelector('.titlebar [aria-label="Home"]')
      const address = document.querySelector('.omnibox')
      if (!home || !address) throw new Error('Missing titlebar controls')

      const button = home.getBoundingClientRect()
      const x = (button.right + address.getBoundingClientRect().left) / 2
      const gap = document.elementFromPoint(x, button.top + button.height / 2)
      return gap && getComputedStyle(gap).getPropertyValue('-webkit-app-region')
    })
    expect(dragGap).toBe('drag')

    await browser.electron.execute((electron) => {
      const window = electron.BrowserWindow.getAllWindows()[0]
      window?.unmaximize()
      window?.setSize(1024, 720)
    })

    const titlebarLayout = await browser.execute(() => {
      const omnibox = document.querySelector<HTMLElement>('.omnibox')
      const controls = document.querySelector<HTMLElement>('.titlebar .trailing')
      if (!omnibox || !controls) {
        throw new Error('Titlebar layout not found')
      }

      return {
        controlsLeft: controls.getBoundingClientRect().left,
        omniboxRight: omnibox.getBoundingClientRect().right,
      }
    })
    expect(titlebarLayout.omniboxRight).toBeLessThanOrEqual(titlebarLayout.controlsLeft)

    await $('aria/Settings').click()
    const settingsDialog = $('[role="dialog"][aria-label="Settings"]')
    await expect(settingsDialog).toBeDisplayed()
    await $('.titlebar [aria-label="Settings"]').click()
    await expect(settingsDialog).not.toExist()
    await $('.titlebar [aria-label="Settings"]').click()
    await $('aria/Address').click()
    await expect(settingsDialog).not.toExist()
    await $('.titlebar [aria-label="Settings"]').click()

    for (const name of [
      'General',
      'Sites',
      'Accounts',
      'Gameplay',
      'Integrations',
      'Performance',
      'Privacy',
      'About',
    ]) {
      await selectSettingsTab(name)
      const overflow = await browser.execute(() => {
        const pane = document.querySelector('[role="tabpanel"] .body')
        const sidebar = document.querySelector('.sidebar')
        if (!pane || !sidebar) throw new Error('Missing settings pane or sidebar')
        return [pane, sidebar].some(
          (element) =>
            element.scrollHeight > element.clientHeight ||
            element.scrollWidth > element.clientWidth,
        )
      })
      if (overflow) throw new Error(`${name} does not fit the smallest window`)
    }

    const search = settingsDialog.$('aria/Search settings')
    // WebDriver keys bypass before-input-event, which handles app shortcuts.
    await browser.electron.execute((electron) => {
      electron.BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({
        type: 'keyDown',
        keyCode: 'F',
        modifiers: ['control'],
      })
    })
    await expect(search).toBeFocused()
    await expect($('aria/Find on page')).not.toExist()
    await search.setValue('gpu')
    await expect(settingsDialog.$('div=Hardware acceleration')).toBeDisplayed()
    await browser.keys('Escape')
    await expect(search).toHaveValue('')
    await expect(settingsDialog.$('[role="tabpanel"] h2')).toHaveText('About')

    await selectSettingsTab('Privacy')
    await expect(
      settingsDialog.$('input[aria-label="Send anonymous crash reports"]'),
    ).toBeSelected()
    await selectSettingsTab('Performance')
    await expect(settingsDialog.$('input[aria-label="Keep both sites loaded"]')).toBeSelected()
    const acceleration = settingsDialog.$('input[aria-label="Hardware acceleration"]')
    await expect(acceleration).toBeSelected()
    await acceleration.click()
    const restartDialog = $('dialog[aria-labelledby="restart-title"]')
    await expect(restartDialog.$('button=Restart now')).toBeDisplayed()
    await expect(restartDialog.$('button=Later')).toBeFocused()
    await browser.keys('Escape')
    await expect(restartDialog).not.toBeDisplayed()
    await expect(settingsDialog).toBeDisplayed()
    await expect(acceleration).not.toBeSelected()
    await acceleration.click()
    await expect(acceleration).toBeSelected()
    await expect(restartDialog).not.toBeDisplayed()
    await selectSettingsTab('Integrations')
    await expect(
      settingsDialog.$(
        'aria/Beta: Discord status detection is still being tested and may sometimes be inaccurate.',
      ),
    ).toHaveAttribute(
      'title',
      'Discord status detection is still being tested and may sometimes be inaccurate.',
    )

    await selectSettingsTab('About')
    const automatic = settingsDialog.$('input[aria-label="Automatic updates"]')
    const simulate = settingsDialog.$('input[aria-label="Simulate update"]')
    const update = settingsDialog.$('.update-check')
    const titleUpdate = $('.titlebar .update-check')
    await automatic.click()
    await expect(automatic).not.toBeSelected()
    await simulate.click()
    await expect(update).toHaveText('Download update')
    await expect(titleUpdate).toHaveText('Download update')
    await update.click()
    await expect(update).toBeDisabled()
    await expect(titleUpdate).toHaveText('Downloading…')
    await expect(update).toHaveText('Restart to update', { wait: 6000 })
    await update.click()
    await expect(update).toHaveText('Restarting')
    await expect(simulate).not.toBeSelected({ wait: 12_000 })
    await automatic.click()
    await expect(automatic).toBeSelected()
    await simulate.click()
    await expect(update).toHaveText('Downloading…')
    await simulate.click()
    await expect(titleUpdate).not.toExist()

    await settingsDialog.$('button=Replay introduction').click()
    await expect(welcome).toBeDisplayed()
    await expect($('.titlebar')).not.toExist()
    await expect($('.workspace > .content')).not.toBeDisplayed()
    await expect($('.welcome p')).toHaveText(welcomeText)
    await $('.crash-consent input').click()
    await $('.welcome .choice:first-child').click()
    await expect($('.titlebar [aria-label="Chess.com"]')).toHaveAttribute('aria-pressed', 'true')
    await expect($('.titlebar [aria-label="Address"]')).toHaveValue('https://www.chess.com/')
    await $('.card').$('button=Back').click()
    await expect($('.crash-consent input')).not.toBeSelected()
    await $('.welcome .choice:first-child').click()
    await $('.card').$('button=Skip').click()
    await expect(settingsDialog).toBeDisplayed()
    expect(await readSettings()).toMatchObject({
      activeSite: 'lichess',
      anonymousErrorReporting: true,
    })
    await expect($('.titlebar [aria-label="Lichess"]')).toHaveAttribute('aria-pressed', 'true')
    await expect($('.workspace > .content')).toBeDisplayed()

    await selectSettingsTab('Keyboard shortcuts')

    const fullscreenShortcut = settingsDialog.$('aria/Edit toggle full screen shortcut 1')
    await fullscreenShortcut.scrollIntoView()
    await expect(fullscreenShortcut).toBeDisplayedInViewport()
    await expect(settingsDialog.$('[role="tab"][aria-selected="true"]')).toBeDisplayedInViewport()
    await expect(settingsDialog.$('aria/Close')).toBeDisplayedInViewport()

    await settingsDialog.$('aria/Edit reload the page shortcut 1').click()
    const recordingHintLayout = await browser.execute(() => {
      const hint = document.querySelector<HTMLElement>('.recording-hint')
      if (!hint) {
        throw new Error('Recording hint not found')
      }

      return {
        clientWidth: hint.clientWidth,
        scrollWidth: hint.scrollWidth,
        text: hint.textContent,
      }
    })
    expect(recordingHintLayout.text).toBe('Esc cancel · Del remove')
    expect(recordingHintLayout.scrollWidth).toBeLessThanOrEqual(recordingHintLayout.clientWidth)
    await browser.keys(['Control', 'Shift', 'k'])
    await browser.waitUntil(async () => {
      const settings = await readSettings()
      return settings.shortcutOverrides.reload?.['0']?.key === 'k'
    })

    await settingsDialog.$('aria/Edit reload the page shortcut 2').click()
    await browser.keys(['Control', 'Shift', 'j'])
    await browser.waitUntil(async () => {
      const settings = await readSettings()
      const reload = settings.shortcutOverrides.reload
      return reload?.['0']?.key === 'k' && reload?.['1']?.key === 'j'
    })

    await settingsDialog.$('aria/Close').click()
    await settingsDialog.waitForExist({ reverse: true })

    await browser.refresh()
    await expect($('aria/Address')).toHaveValue('https://lichess.org/')
    await expect(welcome).not.toExist()
  })

  it('resizes Settings with the window and leaves room to dismiss it outside the panel', async () => {
    await $('.titlebar [aria-label="Settings"]').click()
    await selectSettingsTab('General')
    for (const [width, height] of [
      [1024, 720],
      [1280, 820],
      [1600, 1000],
    ]) {
      await browser.electron.execute(
        (electron, w, h) => {
          electron.BrowserWindow.getAllWindows()[0].setSize(w, h)
        },
        width,
        height,
      )
      await browser.waitUntil(() =>
        browser.execute((w, h) => innerWidth === w && innerHeight === h, width, height),
      )
      const layout = await browser.execute(() => {
        const panel = document.querySelector<HTMLElement>('.panel')
        const titlebar = document.querySelector<HTMLElement>('.titlebar')
        const card = document.querySelector<HTMLElement>('[role="tabpanel"] .card')
        if (!panel || !titlebar || !card) throw new Error('Missing settings layout')
        return {
          width: panel.offsetWidth,
          height: panel.offsetHeight,
          available: innerHeight - titlebar.offsetHeight,
          card: card.offsetWidth,
        }
      })
      expect(Math.abs(layout.width - Math.min(width * 0.92, 1180))).toBeLessThanOrEqual(1)
      expect(Math.abs(layout.height - Math.min(layout.available * 0.92, 800))).toBeLessThanOrEqual(
        1,
      )
      expect(layout.card).toBeLessThanOrEqual(820)
    }
    await browser.action('pointer').move({ x: 10, y: 120 }).down().up().perform()
    await expect($('[role="dialog"][aria-label="Settings"]')).not.toExist()
  })

  it('shows a finished download in its folder', async () => {
    const savePath = join(tmpdir(), `chess-desktop-e2e-${Date.now()}.pgn`)
    await browser.electron.execute((electron, path) => {
      const shown = globalThis as typeof globalThis & { shownInFolder?: string }
      electron.shell.showItemInFolder = (file) => {
        shown.shownInFolder = file
      }
      const page = electron.webContents
        .getAllWebContents()
        .find((contents) => contents.getType() === 'webview')
      if (!page) throw new Error('Missing site page')
      page.session.once('will-download', (_event, item) => item.setSavePath(path))
      page.downloadURL('data:application/x-chess-pgn,1.%20e4%20e5')
    }, savePath)

    await $('button=Show in folder').click()

    await expect($('button=Show in folder')).not.toBeDisplayedInViewport()
    const shownPath = await browser.electron.execute(
      () => (globalThis as typeof globalThis & { shownInFolder?: string }).shownInFolder,
    )
    rmSync(savePath, { force: true })
    expect(shownPath).toBe(savePath)
  })

  it('switches away from a disabled site and keeps it closed across reloads', async () => {
    const settings = $('.titlebar [aria-label="Settings"]')
    const lichess = $('.titlebar [aria-label="Lichess"]')
    const chesscom = $('.titlebar [aria-label="Chess.com"]')
    await lichess.click()
    await settings.click()
    await selectSettingsTab('Sites')
    await $('input[aria-label="Lichess"]').click()
    await expect($('input[aria-label="Chess.com"]')).toBeDisabled()
    await expect(lichess).not.toExist()
    await expect(chesscom).toHaveAttribute('aria-pressed', 'true')
    await expect($('webview[partition="persist:lichess"]')).not.toExist()
    expect((await readSettings()).activeSite).toBe('chesscom')

    await browser.refresh()
    await expect(chesscom).toBeDisplayed()
    await expect(lichess).not.toExist()
    await settings.click()
    await selectSettingsTab('Sites')
    await $('input[aria-label="Lichess"]').click()
    await expect(lichess).toBeDisplayed()
    await settings.click()
    await lichess.click()
    await expect(lichess).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens addresses and links for the other site in the app', async () => {
    const lichess = $('.titlebar [aria-label="Lichess"]')
    const chesscom = $('.titlebar [aria-label="Chess.com"]')
    const lichessPage = $('webview[partition="persist:lichess"]')
    const chesscomPage = $('webview[partition="persist:chess"]')

    // A reload closes the site that is not on screen.
    await browser.refresh()
    await expect(lichess).toHaveAttribute('aria-pressed', 'true')
    await expect(chesscomPage).not.toExist()
    await $('aria/Address').click()
    await $('aria/Address').setValue('chess.com/puzzles')
    await browser.keys('Enter')
    await expect(chesscom).toHaveAttribute('aria-pressed', 'true')
    // Chess.com redirects to www, which may happen before or after this check.
    await expect(chesscomPage).toHaveAttribute('src', /^https:\/\/(www\.)?chess\.com\/puzzles/)

    await browser.refresh()
    await expect(chesscom).toHaveAttribute('aria-pressed', 'true')
    await expect(lichessPage).not.toExist()
    await browser.waitUntil(() =>
      browser.electron.execute(async (electron) => {
        const page = electron.webContents
          .getAllWebContents()
          .find((contents) => contents.getType() === 'webview')
        if (!page || page.isLoadingMainFrame()) return false
        await page.executeJavaScript("void window.open('https://lichess.org/training')", true)
        return true
      }),
    )
    await expect(lichess).toHaveAttribute('aria-pressed', 'true')
    await expect(lichessPage).toHaveAttribute('src', 'https://lichess.org/training')
  })

  it('opens other websites in the browser only after a click', async () => {
    await browser.waitUntil(() =>
      browser.electron.execute((electron) =>
        electron.webContents
          .getAllWebContents()
          .some((contents) => contents.getURL().startsWith('https://lichess.org/')),
      ),
    )
    const opened = await browser.electron.execute(async (electron) => {
      const urls: string[] = []
      electron.shell.openExternal = async (url) => {
        urls.push(url)
      }
      const page = electron.webContents
        .getAllWebContents()
        .find((contents) => contents.getURL().startsWith('https://lichess.org/'))
      if (!page) throw new Error('Missing Lichess page')
      const open = (url: string) =>
        page.mainFrame.executeJavaScript(`void window.open(${JSON.stringify(url)})`)

      await open('https://example.com/unprompted')
      page.sendInputEvent({ type: 'mouseDown', x: 1, y: 1, button: 'left', clickCount: 1 })
      page.sendInputEvent({ type: 'mouseUp', x: 1, y: 1, button: 'left', clickCount: 1 })
      await new Promise((resolve) => setTimeout(resolve, 500))
      await open('https://example.com/clicked')
      return urls
    })
    expect(opened).toEqual(['https://example.com/clicked'])
  })
})

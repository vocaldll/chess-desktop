import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $, browser, expect } from '@wdio/globals'

describe('Close game confirmation', () => {
  it('uses the app theme, traps focus, and dismisses with Escape', async () => {
    const welcome = $('[role="dialog"][aria-label="Welcome"]')
    if (await welcome.isDisplayed()) {
      await $('.welcome .choice:first-child').click()
      await $('.card').$('button=Skip').click()
    }

    await browser.electron.execute((electron) => {
      electron.BrowserWindow.getAllWindows()[0]?.webContents.send('window:close-requested')
    })

    const dialog = $('dialog[aria-labelledby="close-game-title"]')
    await expect(dialog).toBeDisplayed()
    await expect($('button=Keep playing')).toBeFocused()
    await browser.keys('Tab')
    await expect($('button=Close app')).toBeFocused()
    await browser.keys('Tab')
    await expect(dialog.$('.close')).toBeFocused()
    await browser.keys('Tab')
    await expect($('button=Keep playing')).toBeFocused()
    const layout = await browser.execute(() => {
      const bar = document.querySelector('.titlebar')?.getBoundingClientRect()
      const overlay = document
        .querySelector('dialog[aria-labelledby="close-game-title"]')
        ?.parentElement?.getBoundingClientRect()
      return { titlebarBottom: bar?.bottom, overlayTop: overlay?.top }
    })
    expect(layout.overlayTop).toBe(layout.titlebarBottom)
    await browser.saveScreenshot(join(tmpdir(), 'chess-desktop-close-modal.png'))
    await browser.keys('Escape')
    await expect(dialog).not.toBeDisplayed()
    await expect($('aria/Settings')).toBeDisplayed()
  })

  it('keeps the game open when clicking outside the dialog', async () => {
    await browser.electron.execute((electron) => {
      electron.BrowserWindow.getAllWindows()[0]?.webContents.send('window:close-requested')
    })
    const dialog = $('dialog[aria-labelledby="close-game-title"]')
    await expect(dialog).toBeDisplayed()
    await dialog.$('h2').click()
    await expect(dialog).toBeDisplayed()
    await browser.action('pointer').move({ x: 20, y: 200 }).down().up().perform()
    await expect(dialog).not.toBeDisplayed()
    await expect($('aria/Settings')).toBeDisplayed()
  })

  it('lets the title bar dismiss the dialog', async () => {
    await browser.electron.execute((electron) => {
      electron.BrowserWindow.getAllWindows()[0]?.webContents.send('window:close-requested')
    })
    const dialog = $('dialog[aria-labelledby="close-game-title"]')
    await expect(dialog).toBeDisplayed()
    await $('aria/Address').click()
    await expect(dialog).not.toBeDisplayed()
    await expect($('aria/Address')).toBeFocused()
  })
})

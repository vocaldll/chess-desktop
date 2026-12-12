import { $, browser, expect } from '@wdio/globals'

async function pickTheme(label: string): Promise<void> {
  await $('[role="dialog"][aria-label="Settings"]').$('aria/Theme').click()
  await $(`[role="menuitemradio"]=${label}`).click()
}

async function appearance(): Promise<{ body: string; window: string; source: string }> {
  const body = await browser.execute(() => getComputedStyle(document.body).backgroundColor)
  const native = await browser.electron.execute((electron) => ({
    window: electron.BrowserWindow.getAllWindows()[0]?.getBackgroundColor() ?? '',
    source: electron.nativeTheme.themeSource,
  }))

  return { body, window: native.window.toLowerCase(), source: native.source }
}

describe('Themes', () => {
  it('switches between dark, light, and OLED and keeps the choice after a reload', async () => {
    const welcome = $('[role="dialog"][aria-label="Welcome"]')
    if (await welcome.isDisplayed()) {
      await $('.welcome .choice:first-child').click()
      await $('.card .skip').click()
      await welcome.waitForExist({ reverse: true })
    }

    expect(await appearance()).toEqual({
      body: 'rgb(14, 14, 14)',
      window: '#0e0e0e',
      source: 'dark',
    })

    await $('aria/Settings').click()
    await pickTheme('Light')
    await browser.waitUntil(async () => (await appearance()).source === 'light')
    expect(await appearance()).toEqual({
      body: 'rgb(237, 237, 237)',
      window: '#ededed',
      source: 'light',
    })

    await pickTheme('OLED')
    await browser.waitUntil(async () => (await appearance()).window === '#000000')
    expect(await appearance()).toEqual({
      body: 'rgb(0, 0, 0)',
      window: '#000000',
      source: 'dark',
    })

    await browser.refresh()
    await browser.waitUntil(
      async () => (await browser.execute(() => document.documentElement.dataset.theme)) === 'oled',
    )
    expect((await appearance()).body).toBe('rgb(0, 0, 0)')

    await $('aria/Settings').click()
    await pickTheme('Dark')
    await browser.waitUntil(async () => (await appearance()).body === 'rgb(14, 14, 14)')
  })
})

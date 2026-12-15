import {
  app,
  type BrowserWindow,
  type ContextMenuParams,
  clipboard,
  Menu,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron'
import { isOpenableExternally } from '../shared/sites'
import { openExternalUrl } from './external-links'
import { showNotice } from './notices'
import { getSiteWebContents } from './webview'

function copyLink(url: string): void {
  clipboard.writeText(url)
  showNotice('copied', 'Link copied')
}

function buildTemplate(
  contents: WebContents,
  params: ContextMenuParams,
  currentPageURL?: string,
): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = []

  if (currentPageURL && isOpenableExternally(currentPageURL)) {
    items.push(
      { label: 'Open in browser', click: () => openExternalUrl(currentPageURL) },
      { type: 'separator' },
    )
  }

  if (params.isEditable) {
    items.push(
      { label: 'Cut', enabled: params.editFlags.canCut, click: () => contents.cut() },
      { label: 'Copy', enabled: params.editFlags.canCopy, click: () => contents.copy() },
      { label: 'Paste', enabled: params.editFlags.canPaste, click: () => contents.paste() },
      { type: 'separator' },
      {
        label: 'Select all',
        enabled: params.editFlags.canSelectAll,
        click: () => contents.selectAll(),
      },
    )
  } else if (params.selectionText.trim()) {
    items.push({ label: 'Copy', click: () => contents.copy() })
  }

  if (params.linkURL) {
    if (items.length > 0) {
      items.push({ type: 'separator' })
    }

    if (isOpenableExternally(params.linkURL)) {
      items.push({
        label: 'Open in browser',
        click: () => openExternalUrl(params.linkURL),
      })
    }

    items.push({
      label: 'Copy link address',
      click: () => copyLink(params.linkURL),
    })
  }

  if (params.mediaType === 'image' && params.hasImageContents) {
    if (items.length) items.push({ type: 'separator' })
    items.push({
      label: 'Copy image',
      click: () => {
        contents.copyImageAt(params.x, params.y)
        showNotice('copied', 'Image copied')
      },
    })
    if (/^https?:\/\//i.test(params.srcURL)) {
      items.push({ label: 'Save image as…', click: () => contents.downloadURL(params.srcURL) })
    }
  }

  if (!items.length && contents.getType() === 'webview') {
    const history = contents.navigationHistory
    items.push(
      { label: 'Back', enabled: history.canGoBack(), click: () => history.goBack() },
      { label: 'Forward', enabled: history.canGoForward(), click: () => history.goForward() },
      { label: 'Reload', click: () => contents.reload() },
    )
    const page = contents.getURL()
    if (/^https?:\/\//i.test(page)) {
      items.push(
        { type: 'separator' },
        { label: 'Open page in browser', click: () => openExternalUrl(page) },
        { label: 'Copy page link', click: () => copyLink(page) },
      )
    }
  }

  if (!app.isPackaged) {
    if (items.length) items.push({ type: 'separator' })
    items.push({
      label: 'Inspect element',
      click: () => contents.inspectElement(params.x, params.y),
    })
  }

  return items
}

export function registerContextMenus(getWindow: () => BrowserWindow | null): void {
  app.on('web-contents-created', (_event, contents) => {
    const type = contents.getType()

    if (type !== 'window' && type !== 'webview') {
      return
    }

    contents.on('context-menu', (_contextEvent, params) => {
      const window = getWindow()
      if (!window || (type === 'window' && contents !== window.webContents)) return

      const currentPageURL =
        type === 'window' && params.isEditable ? getSiteWebContents()?.getURL() : undefined
      const template = buildTemplate(contents, params, currentPageURL)

      if (template.length === 0) {
        return
      }

      Menu.buildFromTemplate(template).popup({ window })
    })
  })
}

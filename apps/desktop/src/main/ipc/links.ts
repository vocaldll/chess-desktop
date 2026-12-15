import { IPC } from '../../shared/ipc-channels'
import { openExternalUrl } from '../external-links'
import type { RendererIpc } from './renderer'

const REPOSITORY_URL = 'https://github.com/vocaldll/chess-desktop'

export function registerLinksIpc(ipc: RendererIpc): void {
  ipc.on(IPC.links.openRepository, () => openExternalUrl(REPOSITORY_URL))
  ipc.on(IPC.links.signInGuide, () =>
    openExternalUrl(
      'https://support.chess.com/en/articles/15905869-i-signed-up-with-google-facebook-or-apple-how-do-i-log-in',
    ),
  )
  ipc.on(IPC.links.accountSettings, () => openExternalUrl('https://www.chess.com/settings/account'))
}

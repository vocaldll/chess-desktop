import { IPC } from '../../shared/ipc-channels'
import { isHistoryGame, isReviewPgn } from '../../shared/lichess-review'
import { canReviewOnLichess } from '../../shared/settings'
import { exportHistoryGame, importGameOnLichess, requestLichessAnalysis } from '../lichess-import'
import { rememberLichessReview } from '../lichess-review-state'
import { getSettings } from '../store'
import type { RendererIpc } from './renderer'

export function registerLichessReviewIpc(ipc: RendererIpc): void {
  ipc.handle(IPC.reviewOnLichess.start, async (_event, source: unknown) => {
    if (!canReviewOnLichess(getSettings())) throw new Error('Lichess review is disabled')
    const pgn = isHistoryGame(source) ? await exportHistoryGame(source) : source
    if (!isReviewPgn(pgn)) {
      throw new Error('Invalid PGN')
    }

    const url = await importGameOnLichess(pgn)
    await requestLichessAnalysis(url)
    rememberLichessReview(url)
    return url
  })
}

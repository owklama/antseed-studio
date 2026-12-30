import { useLive, type LiveQuoteResult } from '../../live'
import { useStudio } from '../../studio/store'
import type { EditKind, TimeRange } from '../../studio/types'

/**
 * What the edit would cost right now, or the one reason it cannot start.
 * The live store works the quote out on demand and keeps no copy of it, so
 * this names what the quote is made from: reading each of them here is what
 * makes the composer ask again when one changes.
 */
export function useLiveQuote(kind: EditKind, range: TimeRange | null, resolution: string, offerId: string | null): LiveQuoteResult {
  useLive((s) => s.mode)
  useLive((s) => s.blockerText)
  useLive((s) => s.offers)
  useLive((s) => s.tools)
  useLive((s) => s.buyer)
  useLive((s) => s.jobOpen)
  useStudio((s) => s.clip?.duration)
  return useLive.getState().quote(kind, range, resolution, offerId)
}

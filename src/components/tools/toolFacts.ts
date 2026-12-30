import { MAX_LIVE_SECONDS, MIN_LIVE_SECONDS, type LiveOffer, type LiveRate } from '../../live'

/** The lowest rate among the sellers' offers of a tool: by the second first, then by what is charged once. */
export function cheapestRate(offers: readonly LiveOffer[]): LiveRate | null {
  let best: LiveRate | null = null
  for (const rate of offers.flatMap((offer) => offer.rates)) {
    if (!best || rate.perSecond < best.perSecond || (rate.perSecond === best.perSecond && rate.perEdit < best.perEdit)) best = rate
  }
  return best
}

/**
 * The short facts shown as chips when a tool tile is pointed at: how long a
 * real edit can be, and the lowest price a seller lists right now. Nothing
 * when no seller is listed, so a price is never shown that nobody offers.
 */
export function toolFacts(offers: readonly LiveOffer[]): string[] {
  const rate = cheapestRate(offers)
  if (!rate) return []
  return [`${MIN_LIVE_SECONDS} to ${MAX_LIVE_SECONDS} seconds`, `From ${rate.label}`]
}

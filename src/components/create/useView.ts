import { exactPrice, useCreate, type LiveFacts, type ViewState } from '../../create'
import { useLive } from '../../live'

/** The part of the store a composer is drawn from, picked piece by piece so a tile's progress does not redraw the composer. */
export function useViewState(): ViewState {
  const backend = useCreate((s) => s.backend)
  const catalog = useCreate((s) => s.catalog)
  const searching = useCreate((s) => s.searching)
  const image = useCreate((s) => s.image)
  const video = useCreate((s) => s.video)
  const account = useCreate((s) => s.account)
  const pending = useCreate((s) => s.pending)
  const busy = useCreate((s) => s.busy)
  const showAdult = useCreate((s) => s.showAdult)
  const confirming = useCreate((s) => s.confirming)
  const made = useCreate((s) => s.made)
  const again = useCreate((s) => s.again)
  return { backend, catalog, searching, image, video, account, pending, busy, showAdult, confirming, made, again }
}

/** Why the studio cannot buy right now, as the live store says it: no wallet, the wrong network, the buyer still opening. */
export function useLiveFacts(): LiveFacts {
  const blocker = useLive((s) => s.blocker)
  const blockerText = useLive((s) => s.blockerText)
  return { blocker, blockerText }
}

/** The price cell's words: "0.02 USDC", "Free", or null when there is no price yet. */
export function priceCell(usdc: bigint | null): string | null {
  if (usdc === null) return null
  return usdc === 0n ? 'Free' : exactPrice(usdc)
}

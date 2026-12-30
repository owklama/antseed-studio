import { spentView, type LiveMoney, type StudioMoney } from '../../live/selectors'

/** What was spent on the open video, to the cent and exactly. */
export interface SpentReadout {
  /** "$0.16": rounded up, like every price. */
  label: string
  /** "0.15925 USDC". */
  exactLabel: string
}

/**
 * What to show as spent on this video, or null when there is nothing true to
 * show. Without a wallet the only figure there is counts pretend money, and
 * pretend money is not shown anywhere any more.
 */
export function spentReadout(studio: StudioMoney, live: LiveMoney): SpentReadout | null {
  const view = spentView(studio, live)
  return view.pretend ? null : { label: view.label, exactLabel: view.exactLabel }
}

/** `spentReadout` as one string, for selecting from the store without a new object each time. Empty for null. */
export function spentKey(studio: StudioMoney, live: LiveMoney): string {
  const readout = spentReadout(studio, live)
  return readout ? `${readout.label}\t${readout.exactLabel}` : ''
}

export function parseSpent(key: string): SpentReadout | null {
  const [label, exactLabel] = key.split('\t')
  return label && exactLabel ? { label, exactLabel } : null
}

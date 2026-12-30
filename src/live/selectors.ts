/**
 * Money and status for the regions, without each one asking "which mode is
 * it?". Every function takes the two stores' states and answers for whichever
 * mode is on. Pure, so they are tested without a store. In a component:
 *
 *   const studio = useStudio(useShallow(moneyFacts))      // { wallet, spentUsd, layers }
 *   const live = useLive(useShallow(liveMoneyFacts))      // { mode, wallet, buyer }
 *   const balance = balanceView(studio, live)
 */
import { dollars, dollarsDown, exact } from '../network/usdc.ts'
import { formatUsd } from '../studio/format'
import type { StudioState } from '../studio/store'
import type { EditLayer } from '../studio/types'
import type { LiveState } from './store.ts'
import { megabytes } from '../lib/format.ts'

export type StudioMoney = Pick<StudioState, 'wallet' | 'spentUsd' | 'layers'>
export type LiveMoney = Pick<LiveState, 'mode' | 'wallet' | 'buyer'>

/** The slice of the studio store the money selectors read. Use with `useShallow`. */
export const moneyFacts = (studio: StudioState): StudioMoney => ({ wallet: studio.wallet, spentUsd: studio.spentUsd, layers: studio.layers })
/** The slice of the live store the money selectors read. Use with `useShallow`. */
export const liveMoneyFacts = (live: LiveState): LiveMoney => ({ mode: live.mode, wallet: live.wallet, buyer: live.buyer })

export interface BalanceView {
  /** True when a wallet is connected: the pretend one in demo mode, a real one otherwise. */
  connected: boolean
  /** True when the figure is pretend money. Say so wherever it is shown. */
  pretend: boolean
  /** The address to show, or null. In live mode this is the user's wallet, never the buyer key. */
  address: string | null
  /** "$0.84", rounded down; "…" while a real balance is still being read; null when there is nothing to show. */
  label: string | null
  /** The exact figure for a tooltip or a details row: "0.84075 USDC" in live, the same dollars in demo; null when unknown. */
  exactLabel: string | null
  /** Live only: USDC base units free to spend; null in demo mode or while unread. */
  freeUsdc: bigint | null
  /** Live only: USDC base units held for edits being paid; null in demo mode or while unread. */
  heldUsdc: bigint | null
}

/**
 * What the top bar shows as the balance. A real wallet that is connected is
 * never shown pretend funds, even while it is on the wrong network or the
 * buyer is still opening: its balance is the real deposit, or "…" until read.
 */
export function balanceView(studio: StudioMoney, live: LiveMoney): BalanceView {
  if (live.wallet.status === 'connected' && live.wallet.address) {
    const free = live.buyer.known ? live.buyer.free : null
    return {
      connected: true,
      pretend: false,
      address: live.wallet.address,
      label: free === null ? '…' : dollarsDown(free),
      exactLabel: free === null ? null : exact(free),
      freeUsdc: free,
      heldUsdc: live.buyer.known ? live.buyer.held : null,
    }
  }
  const { wallet } = studio
  return {
    connected: wallet.connected,
    pretend: true,
    address: wallet.connected ? wallet.address : null,
    label: wallet.connected ? formatUsd(wallet.balanceUsd) : null,
    exactLabel: wallet.connected ? formatUsd(wallet.balanceUsd) : null,
    freeUsdc: null,
    heldUsdc: null,
  }
}

/** What real edits on the timeline have cost: the delivered ones, in USDC base units. Removed strips are not counted. */
export function spentUsdc(layers: readonly EditLayer[]): bigint {
  return layers.reduce((sum, layer) => (layer.live?.phase === 'delivered' ? sum + BigInt(layer.live.priceUsdc) : sum), 0n)
}

export interface SpentView {
  /** True when the figure is pretend money. */
  pretend: boolean
  /** "$0.16" (rounded up, like every price) in live; pretend dollars in demo. */
  label: string
  /** "0.15925 USDC" in live; the same dollars in demo. */
  exactLabel: string
}

/** "Spent on this video", for whichever mode is on. */
export function spentView(studio: StudioMoney, live: LiveMoney): SpentView {
  if (live.mode === 'live') {
    const spent = spentUsdc(studio.layers)
    return { pretend: false, label: dollars(spent), exactLabel: exact(spent) }
  }
  return { pretend: true, label: formatUsd(studio.spentUsd), exactLabel: formatUsd(studio.spentUsd) }
}

/** A layer's price for showing: exact for a real edit ("0.15925 USDC"), pretend dollars for a sample. */
export function layerPriceLabel(layer: Pick<EditLayer, 'priceUsd' | 'live'>): string {
  return layer.live ? exact(BigInt(layer.live.priceUsdc)) : formatUsd(layer.priceUsd)
}

const PHASE_LABELS: Record<NonNullable<EditLayer['live']>['phase'], string> = {
  preparing: 'Preparing',
  uploading: 'Sending',
  queued: 'Queued',
  processing: 'Making the video',
  downloading: 'Downloading',
  delivered: 'Ready',
  failed: 'Failed',
  kept: 'Paused',
  'price-check': 'Price changed',
  'no-answer': 'No answer',
}

/** The status of a delivered edit whose file was deleted from the Assets page. Not a failure: the edit was made and paid for. */
export const RESULT_FILE_DELETED = 'The file was deleted from Assets'

/**
 * A few words for where an edit stands, in either mode. A sample edit keeps
 * its percentage; a real one names its phase, since it has no true
 * percentage. While downloading it says how much has arrived ("Downloading
 * 1.2 MB", megabytes of a million bytes, rounded to one decimal). "Hidden" only replaces "Ready". A delivered edit whose file was
 * deleted from Assets says so.
 */
export function layerStatusText(layer: Pick<EditLayer, 'status' | 'progress' | 'enabled' | 'live'>): string {
  if (layer.live) {
    const { phase, bytes, missing } = layer.live
    if (phase === 'delivered') return missing ? RESULT_FILE_DELETED : layer.enabled ? PHASE_LABELS.delivered : 'Hidden'
    // Below a tenth of a megabyte there is no figure worth showing yet.
    if (phase === 'downloading' && bytes >= 100_000) return `${PHASE_LABELS.downloading} ${megabytes(bytes)}`
    return PHASE_LABELS[phase]
  }
  if (layer.status === 'rendering') return `Rendering ${Math.min(99, Math.max(0, Math.floor(layer.progress * 100)))}%`
  if (layer.status === 'failed') return 'Failed'
  return layer.enabled ? 'Ready' : 'Hidden'
}

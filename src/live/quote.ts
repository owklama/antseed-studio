/**
 * What a real edit would cost, or the one reason it cannot start. Pure: every
 * fact it needs is passed in, so each refusal is tested without a network.
 *
 * `needsFree` is what the deposit must have free for the edit to start. It is
 * the price itself, not the 1.00 USDC a seller "suggests": a video is paid
 * from its own one-off payment channel whose opening reserve is
 * min(price, FIRST_SIGN_CAP), and the buyer checks `available >= price` before
 * opening it (@antseed/buyer-core 0.1.71, BuyerPaymentNegotiator._handle402,
 * the `one_off_channel_required` branch; plan from @antseed/protocol
 * computeOneOffChannelPlan). The proof run agrees: after a 0.15925 USDC edit
 * the chain showed exactly 0.15925 held. The cap here is 1.00 USDC, which is
 * FIRST_SIGN_CAP, so the reserve is always the whole price.
 */
import { quoteEdit, type EditOffer } from '../network/offers.ts'
import { dollars, exact } from '../network/usdc.ts'
import type { EditKind, TimeRange } from '../studio/types'
import { MAX_LIVE_SECONDS, MIN_LIVE_SECONDS } from './limits.ts'
import { priceWithExact } from '../network/usdc.ts'
import { toLiveOffer, type LiveOffer } from './offers.ts'
import { toolAvailability } from './tools.ts'
import { MAX_EDIT_USDC } from '../network/config.ts'

export interface LiveQuote {
  ok: true
  /** Whole seconds of source the edit is paid by. */
  seconds: number
  /** USDC base units for one second at this resolution. */
  perSecond: bigint
  /** The whole price in USDC base units. This exact amount is what `startEdit` agrees to. */
  total: bigint
  /** "$0.16 (0.15925 USDC)". */
  totalLabel: string
  offer: LiveOffer
  resolution: string
  /** What the deposit must have free to start: the price (see the file comment). */
  needsFree: bigint
}

export type LiveRefusalReason =
  | 'not-live'
  | 'tool-unavailable'
  | 'no-range'
  | 'not-whole-seconds'
  | 'too-short'
  | 'too-long'
  | 'no-offer'
  | 'cannot-price'
  | 'over-cap'
  | 'not-enough-free'
  | 'busy'

export interface LiveRefusal {
  ok: false
  reason: LiveRefusalReason
  /** One plain line, ready to show. */
  text: string
  /** Set for `not-enough-free`: how much more the deposit needs, in USDC base units. */
  shortBy?: bigint
  /** Set when a price is known even though the edit cannot start (`over-cap`, `not-enough-free`, `busy`, and `not-live` when the edit could be priced). */
  total?: bigint
  /**
   * Set on `not-live` when the edit could be priced, so the cost can be shown
   * before a wallet is connected: the same figures a `LiveQuote` would carry.
   * A `not-live` refusal without them means there is nothing to price yet (no
   * seconds selected, no seller offering the tool, and so on).
   */
  totalLabel?: string
  seconds?: number
  perSecond?: bigint
  offer?: LiveOffer
  resolution?: string
}

export type LiveQuoteResult = LiveQuote | LiveRefusal

export interface QuoteFacts {
  /** True in live mode. */
  live: boolean
  /** Why it is not live, as one line; used when `live` is false. */
  notLiveText: string | null
  kind: EditKind
  range: TimeRange | null
  resolution: string
  /** Every offer the network lists. */
  offers: readonly EditOffer[]
  /** The chosen offer's id, or null for the cheapest. */
  offerId: string | null
  /** The deposit's free balance in USDC base units; null while it is not read yet. */
  free: bigint | null
  /** True while another edit is running, kept, or unanswered. */
  jobOpen: boolean
  /** Length of the open video, in seconds. */
  clipDuration: number
}

const refuse = (reason: LiveRefusalReason, text: string, more: Partial<LiveRefusal> = {}): LiveRefusal => ({ ok: false, reason, text, ...more })

const isWhole = (seconds: number) => Math.abs(seconds - Math.round(seconds)) < 1e-6

/** What the edit is and costs, before asking whether this visitor may start it. */
type Priced = { ok: true; seconds: number; perSecond: bigint; total: bigint; offer: LiveOffer; resolution: string } | LiveRefusal

function priced(facts: QuoteFacts): Priced {
  const tool = toolAvailability(facts.kind, facts.offers)
  if (!tool.available) return refuse(tool.reason === 'no-offer' ? 'no-offer' : 'tool-unavailable', tool.text)
  if (!facts.range) return refuse('no-range', 'Select the seconds to edit.')
  const { start, end } = facts.range
  if (!isWhole(start) || !isWhole(end) || start < 0 || end > facts.clipDuration + 1e-6) {
    return refuse('not-whole-seconds', 'A real edit starts and ends on a whole second.')
  }
  const seconds = Math.round(end - start)
  if (seconds < MIN_LIVE_SECONDS) return refuse('too-short', `Select at least ${MIN_LIVE_SECONDS} seconds.`)
  if (seconds > MAX_LIVE_SECONDS) return refuse('too-long', `Select at most ${MAX_LIVE_SECONDS} seconds.`)

  const usable = tool.offers.map(toLiveOffer).filter((offer) => offer.rates.length > 0)
  const chosen = facts.offerId === null ? cheapestFor(usable, seconds, facts.resolution) : (usable.find((offer) => offer.id === facts.offerId) ?? null)
  if (!chosen) return refuse('no-offer', facts.offerId === null ? 'No seller can run this edit right now.' : 'That seller is not offering this model right now. Choose another.')
  const resolution = facts.resolution || chosen.defaultResolution
  const cost = price(chosen.offer, seconds, resolution)
  if (!cost.ok) return refuse(cost.problem === 'length' ? (seconds < (chosen.offer.durationsSeconds?.[0] ?? 0) ? 'too-short' : 'too-long') : 'cannot-price', cost.reason)
  const rate = chosen.rates.find((r) => r.resolution === resolution)
  return { ok: true, seconds, perSecond: rate?.perSecond ?? cost.usdc / BigInt(seconds), total: cost.usdc, offer: chosen, resolution }
}

export function quoteLive(facts: QuoteFacts): LiveQuoteResult {
  const edit = priced(facts)
  if (!facts.live) {
    const text = facts.notLiveText ?? 'Connect a wallet to make real edits.'
    // Not live is the reason either way; the price rides along when there is one, so it can be shown before connecting.
    if (!edit.ok) return refuse('not-live', text)
    const { seconds, perSecond, total, offer, resolution } = edit
    return refuse('not-live', text, { total, totalLabel: priceWithExact(total), seconds, perSecond, offer, resolution })
  }
  if (!edit.ok) return edit
  const { seconds, perSecond, total, offer, resolution } = edit
  if (total > MAX_EDIT_USDC) {
    return refuse('over-cap', `This edit would cost ${dollars(total)}. One edit can cost at most ${dollars(MAX_EDIT_USDC)}: choose fewer seconds or a lower resolution.`, { total })
  }
  if (facts.jobOpen) return refuse('busy', 'Another edit is still running. One at a time.', { total })
  if (facts.free === null) return refuse('not-enough-free', 'Reading the deposit…', { total })
  if (facts.free < total) {
    const shortBy = total - facts.free
    return refuse('not-enough-free', `This edit costs ${exact(total)} and the deposit has ${exact(facts.free)} free. Add at least ${exact(shortBy)}.`, { shortBy, total })
  }
  return { ok: true, seconds, perSecond, total, totalLabel: priceWithExact(total), offer, resolution, needsFree: total }
}

/** The request's price, by the same code that prices the real request. `audio` is set the way `startEdit` sets it. */
export function price(offer: EditOffer, seconds: number, resolution: string) {
  return quoteEdit(offer, { prompt: 'quote', seconds, resolution, ...audioChoice(offer) })
}

/**
 * The `audio` field of a real edit: sent only to a seller that lists it, and
 * then with the seller's own default, exactly as the paid proof did. The
 * source carries no sound either way.
 */
export function audioChoice(offer: EditOffer): { audio?: boolean } {
  return offer.takesAudioChoice ? { audio: offer.audioDefault } : {}
}

function cheapestFor(offers: readonly LiveOffer[], seconds: number, resolution: string): LiveOffer | null {
  let best: { offer: LiveOffer; usdc: bigint } | null = null
  for (const offer of offers) {
    const priced = price(offer.offer, seconds, resolution || offer.defaultResolution)
    if (!priced.ok) continue
    if (!best || priced.usdc < best.usdc) best = { offer, usdc: priced.usdc }
  }
  return best?.offer ?? offers[0] ?? null
}

/**
 * Network offers as the editor's regions use them: a seller, a model, its
 * resolutions and what a second costs, per tool. Pure. The raw offer travels
 * along (`offer`) because the request and its exact price are built from it.
 */
import { lowestResolution, quoteEdit, type EditOffer } from '../network/offers.ts'
import { exact } from '../network/usdc.ts'
import type { EditKind } from '../studio/types'
import { LIVE_TOOLS, offersForTool } from './tools.ts'

/** What one resolution of an offer costs. Every amount is USDC base units (6 decimals). */
export interface LiveRate {
  resolution: string
  /** Price of one second of source. */
  perSecond: bigint
  /** Charged once per edit on top; 0n for most models. */
  perEdit: bigint
  /** "0.03185 USDC / s", or "0.0441 USDC / edit" when nothing is charged by the second. */
  label: string
}

export interface LiveOffer {
  /** `peerId:provider:service`; unique in one seller list. Pass it to `quote` and `startEdit`. */
  id: string
  sellerName: string
  /** The model's name for people: Venice's name when the id is one we know, else the id tidied up. */
  modelName: string
  /** The service id exactly as the seller lists it. */
  service: string
  /** As the seller spells them, smallest first. Empty when it lists none. */
  resolutions: string[]
  /** The cheapest resolution, the one to preselect. '' when the seller lists none. */
  defaultResolution: string
  /** One per resolution, in the same order; a single entry with resolution '' when the seller lists none. Resolutions that cannot be priced are left out. */
  rates: LiveRate[]
  health: EditOffer['health']
  /** The raw network offer. */
  offer: EditOffer
}

/** Names Venice gives the models behind known service ids (its public model list, read 2026-12-25). */
const MODEL_NAMES: Record<string, string> = {
  'happywan-video-to-video': 'HappyWan Edit',
  'happywan-prime-video-to-video': 'HappyWan Prime Edit',
}

export function modelNameOf(service: string): string {
  return MODEL_NAMES[service] ?? service.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}

function rank(resolution: string): number {
  const lower = resolution.toLowerCase()
  if (lower === '4k') return 2160
  if (lower === '2k') return 1440
  const digits = /\d+/.exec(lower)
  return digits ? Number(digits[0]) : Number.MAX_SAFE_INTEGER
}

/**
 * What a second costs at one resolution, worked out from two quotes of the
 * same code that prices the real request (never from a price table of our
 * own). Null when the seller's price list does not cover the resolution.
 */
export function rateOf(offer: EditOffer, resolution: string): LiveRate | null {
  const lengths = offer.durationsSeconds ?? [2, 3]
  const a = lengths[0]
  const b = lengths.find((n) => n > a)
  const first = quoteEdit(offer, { prompt: 'quote', seconds: a, resolution, ...(offer.takesAudioChoice ? { audio: offer.audioDefault } : {}) })
  if (!first.ok) return null
  let perSecond = first.usdc / BigInt(a)
  let perEdit = 0n
  if (b !== undefined) {
    const second = quoteEdit(offer, { prompt: 'quote', seconds: b, resolution, ...(offer.takesAudioChoice ? { audio: offer.audioDefault } : {}) })
    if (second.ok) {
      perSecond = (second.usdc - first.usdc) / BigInt(b - a)
      perEdit = first.usdc - perSecond * BigInt(a)
      if (perEdit < 0n) perEdit = 0n
    }
  }
  const label = perSecond > 0n ? `${exact(perSecond)} / s${perEdit > 0n ? ` + ${exact(perEdit)}` : ''}` : `${exact(perEdit)} / edit`
  return { resolution, perSecond, perEdit, label }
}

export function toLiveOffer(offer: EditOffer): LiveOffer {
  const resolutions = [...offer.resolutions].sort((x, y) => rank(x) - rank(y))
  const rates = (resolutions.length > 0 ? resolutions : ['']).map((r) => rateOf(offer, r)).filter((rate): rate is LiveRate => rate !== null)
  return {
    id: offer.id,
    sellerName: offer.sellerName,
    modelName: modelNameOf(offer.service),
    service: offer.service,
    resolutions,
    defaultResolution: lowestResolution(offer),
    rates,
    health: offer.health,
    offer,
  }
}

/** The lowest price of a second this offer has. Offers that cannot be priced sort last. */
function cheapest(offer: LiveOffer): bigint {
  return offer.rates.reduce<bigint | null>((low, rate) => (low === null || rate.perSecond < low ? rate.perSecond : low), null) ?? BigInt(Number.MAX_SAFE_INTEGER)
}

/**
 * The usable offers of every live tool, cheapest first, so `[0]` is the one to
 * preselect. A tool that is not live, or has no offer, has an empty list.
 */
export function offersByTool(offers: readonly EditOffer[]): Partial<Record<EditKind, LiveOffer[]>> {
  const out: Partial<Record<EditKind, LiveOffer[]>> = {}
  for (const kind of Object.keys(LIVE_TOOLS) as EditKind[]) {
    out[kind] = offersForTool(kind, offers)
      .map(toLiveOffer)
      .filter((offer) => offer.rates.length > 0)
      .sort((x, y) => (cheapest(x) < cheapest(y) ? -1 : cheapest(x) > cheapest(y) ? 1 : x.id.localeCompare(y.id)))
  }
  return out
}

/** One list for every tool without offers, so a store selector hands back the same value each time. */
export const NO_OFFERS: readonly LiveOffer[] = []

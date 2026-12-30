/**
 * Seller snapshot → the video edits a browser can buy right now, and what one
 * would cost. Pure: the price is worked out by the SDK's own billing code from
 * the same request the page then sends, so the quote and the charge cannot be
 * computed two different ways.
 */
import {
  componentMatchesAttributes,
  estimateUnitRequestCost,
  usdToMicroUsdc,
  type SellerSummary,
} from '@antseed/web-sdk'
import { VIDEO_PROTOCOL_TRAITS } from './protocols.ts'
import { billingOf, isFailing, listings, type Capabilities, type UnitModel, type VideoOptions } from './sellerListings.ts'
import { VIDEO_PROTOCOLS, createRequest, type EditInput, type EditTarget, type VideoProtocol } from './videoRequest.ts'


export type OfferHealth = 'healthy' | 'failing' | 'unknown'

/**
 * `prompt`: changes the source by a text instruction. `extend`: adds seconds
 * after it. `reference`: needs a picture beside the video (a person to put in
 * it), or takes the video only as a reference. `other`: takes no prompt (an
 * upscaler, say).
 */
export type OfferKind = 'prompt' | 'extend' | 'reference' | 'other'

export interface EditOffer extends EditTarget {
  /** Unique in one snapshot. */
  id: string
  seller: SellerSummary
  sellerName: string
  peerId: string
  kind: OfferKind
  /** As the seller spells them; empty when it lists none. */
  resolutions: string[]
  /** Media every request must carry. */
  requiredInputs: string[]
  /** Whole-second lengths the seller lists, or null when it lists none. */
  durationsSeconds: number[] | null
  /**
   * True when the seller lists an `audio` field: its requests must then say
   * whether the result has sound. `audioDefault` is what the seller announces
   * for a request that does not choose.
   */
  takesAudioChoice: boolean
  audioDefault: boolean
  health: OfferHealth
  /** A browser can open a connection: the seller has a public address and speaks WebRTC. */
  reachable: boolean
  /** Why this page cannot run it, or null when it can. */
  blocked: string | null
  unitModel: UnitModel
  videoOptions: VideoOptions
}

function healthOf(status: string | undefined): OfferHealth {
  if (status === 'healthy') return 'healthy'
  if (isFailing(status)) return 'failing'
  return 'unknown'
}

/**
 * Sellers do not announce what kind of video-to-video model a service is, so
 * this reads the hints they do give: a service follows a prompt when it lists
 * text among its inputs or `prompt` among its fields (or lists neither, which
 * says nothing), "extend" in the id marks a model that continues a clip
 * instead of changing it, and "upscal" in the id marks one that takes no words
 * whatever fields it lists. It only decides which offer is preselected and how
 * a row is labelled; any listed offer can still be chosen.
 */
function kindOf(service: string, capabilities: Capabilities): OfferKind {
  const { inputs, supportedParameters } = capabilities
  const video = capabilities.video
  if (video?.requiredInputs?.includes('reference_image') || !video?.inputs?.includes('video')) return 'reference'
  // Antseed's Venice seller lists `prompt` for every model it reads from Venice, the upscaler too, and Venice refuses an upscale that carries one. So the id decides first.
  if (/upscal/i.test(service)) return 'other'
  const saysNothing = inputs === undefined && supportedParameters === undefined
  const takesPrompt = saysNothing || Boolean(inputs?.includes('text')) || Boolean(supportedParameters?.includes('prompt'))
  if (!takesPrompt) return 'other'
  return /(^|[^a-z])extend/i.test(service) ? 'extend' : 'prompt'
}

/** What this page can put in a request: the video, as the source or as a reference, and one picture. */
const SENDABLE = ['video', 'reference_video', 'reference_image']

function blockedReason(reachable: boolean, requiredInputs: string[], needsPictureField: boolean): string | null {
  if (!reachable) return 'This seller does not accept browser connections'
  const extra = requiredInputs.filter((input) => !SENDABLE.includes(input))
  if (extra.length > 0) return `Needs ${extra.join(' and ').replaceAll('_', ' ')}, which this page does not send yet`
  if (needsPictureField) return 'The seller does not say which field takes the reference picture'
  return null
}

/**
 * The field a reference picture is sent in: the one the seller lists, or
 * Venice's own name for it (`reference_image_urls`, beside the
 * `reference_video_urls` the buyer prices). fal models each name theirs, so a
 * fal seller that lists none cannot be sent a picture. Null when the model
 * takes no reference picture.
 */
function referenceImageFieldOf(protocol: VideoProtocol, capabilities: Capabilities): string | null {
  if (!capabilities.video?.inputs?.includes('reference_image')) return null
  const listed = capabilities.supportedParameters?.find((name) => /^reference_images?(_urls?)?$/.test(name))
  return listed ?? VIDEO_PROTOCOL_TRAITS[protocol].defaultReferenceImageField
}

/** Every service that takes a source video, across all sellers in the snapshot. */
export function editOffers(sellers: readonly SellerSummary[]): EditOffer[] {
  const offers: EditOffer[] = []
  for (const { seller, provider, service, capabilities, protocols, unitModels, reachable, healthStatus } of listings(sellers)) {
    const video = capabilities.video
    // A source video, as the thing to change or as a reference for a new clip.
    if (!video?.inputs?.includes('video') && !video?.inputs?.includes('reference_video')) continue
    const protocol = VIDEO_PROTOCOLS.find((candidate) => protocols.includes(candidate))
    const unitModel = protocol ? unitModels[protocol] : undefined
    // No announced price means the buyer refuses the request, so it is not an offer.
    if (!protocol || !unitModel) continue
    const requiredInputs = [...(video.requiredInputs ?? [])]
    const referenceImageField = referenceImageFieldOf(protocol, capabilities)
    offers.push({
      id: `${seller.peerId}:${provider}:${service}`,
      seller,
      sellerName: seller.displayName?.trim() || `Seller ${seller.peerId.slice(0, 6)}`,
      peerId: seller.peerId,
      provider,
      service,
      protocol,
      sourceAs: video.inputs.includes('video') ? 'video' : 'reference',
      referenceImageField,
      kind: kindOf(service, capabilities),
      resolutions: [...(video.resolutions ?? [])],
      requiredInputs,
      durationsSeconds: video.durationsSeconds?.length ? [...video.durationsSeconds] : null,
      takesAudioChoice: Boolean(capabilities.supportedParameters?.includes('audio')),
      audioDefault: video.audio !== false,
      health: healthOf(healthStatus),
      reachable,
      blocked: blockedReason(reachable, requiredInputs, requiredInputs.includes('reference_image') && referenceImageField === null),
      unitModel,
      videoOptions: video,
    })
  }
  return offers
}

function pixels(resolution: string): number {
  const lower = resolution.toLowerCase()
  if (lower === '4k') return 2160
  if (lower === '2k') return 1440
  const digits = /\d+/.exec(lower)
  return digits ? Number(digits[0]) : Number.MAX_SAFE_INTEGER
}

/** The smallest picture the offer lists (the cheapest tier), or '' when it lists none. */
export function lowestResolution(offer: EditOffer): string {
  return [...offer.resolutions].sort((a, b) => pixels(a) - pixels(b))[0] ?? ''
}

export interface QuoteLine {
  /** "5 s × $0.03185" or "1 video × $0.0441". */
  text: string
  usdc: bigint
}

export type Quote =
  | { ok: true; usdc: bigint; lines: QuoteLine[] }
  /** `problem` names the two refusals a caller can act on by itself; `reason` is the sentence for a person. */
  | { ok: false; reason: string; problem?: 'length' | 'resolution' }

const STUB_SOURCE = 'data:video/mp4;base64,'

/**
 * The price of one edit, in USDC base units. `input.videoDataUrl` does not
 * change the price, so a quote before the source is read can leave it out.
 */
export function quoteEdit(offer: EditOffer, input: Omit<EditInput, 'videoDataUrl'> & { videoDataUrl?: string }): Quote {
  if (offer.durationsSeconds && !offer.durationsSeconds.includes(input.seconds)) {
    const [first, last] = [offer.durationsSeconds[0], offer.durationsSeconds[offer.durationsSeconds.length - 1]]
    return { ok: false, problem: 'length', reason: `This model takes ${first} to ${last} seconds; the source is ${input.seconds}` }
  }
  if (offer.resolutions.length > 0 && !offer.resolutions.includes(input.resolution)) {
    return { ok: false, problem: 'resolution', reason: `Choose one of the seller's resolutions: ${offer.resolutions.join(', ')}` }
  }
  try {
    const request = createRequest(offer, { ...input, videoDataUrl: input.videoDataUrl ?? STUB_SOURCE })
    // The buyer refuses a reference video the seller does not price, so this does too, before anything is shown.
    if (offer.sourceAs === 'reference' && !offer.unitModel.components.some((component) => component.match?.reference_video === 'true')) {
      return { ok: false, reason: 'The seller lists no price for a reference video' }
    }
    const captured = billingOf(offer, request)
    const usdc = estimateUnitRequestCost(offer.unitModel, captured.context, captured.requestUsage)
    const lines: QuoteLine[] = []
    for (const component of offer.unitModel.components) {
      if (component.priceUsd === 0 || !componentMatchesAttributes(component, captured.context.attributes)) continue
      const count = component.unit === 'video_seconds' ? input.seconds : component.unit === 'video_generations' ? 1 : 0
      if (count === 0) continue
      lines.push({
        text: component.unit === 'video_seconds' ? `${count} s × $${component.priceUsd}` : `1 video × $${component.priceUsd}`,
        usdc: usdToMicroUsdc(component.priceUsd) * BigInt(count),
      })
    }
    // A request no component prices is refused by the buyer, never served for free.
    if (usdc === 0n && lines.length === 0) return { ok: false, reason: 'The seller lists no price for these settings' }
    return { ok: true, usdc, lines }
  } catch (cause) {
    return { ok: false, reason: cause instanceof Error ? cause.message : 'This request cannot be priced' }
  }
}

/**
 * The offer to preselect: a prompt edit this page can run, on a seller that is
 * not failing, at the lowest price for `seconds` at its lowest resolution.
 */
export function defaultOffer(offers: readonly EditOffer[], seconds: number): EditOffer | null {
  let best: { offer: EditOffer; usdc: bigint } | null = null
  for (const offer of offers) {
    if (offer.blocked || offer.health === 'failing' || offer.kind !== 'prompt') continue
    const quote = quoteEdit(offer, { prompt: 'quote', seconds, resolution: lowestResolution(offer) })
    if (!quote.ok) continue
    if (!best || quote.usdc < best.usdc) best = { offer, usdc: quote.usdc }
  }
  return best?.offer ?? null
}

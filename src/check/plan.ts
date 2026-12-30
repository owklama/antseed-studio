/**
 * The seller check: every request this app can build, one for each model a
 * seller lists, to be sent with a key that holds no money. A seller reads the
 * request, finds nothing to be paid with, and answers "payment required"
 * (402); one that dislikes the request's shape says so first. Either way
 * nothing is made and nothing can be charged.
 *
 * This file only decides what to send. It builds each request with the same
 * functions the pages use, so what is checked is what a click would send.
 */
import type { RequestInput, SellerSummary, SerializedHttpResponse } from '@antseed/web-sdk'
import { imageOffers, videoGenOffers, type VideoGenOffer } from '../network/generationOffers.ts'
import { imageRequest, quoteImages, type ImageInput } from '../network/imageRequest.ts'
import { editOffers, quoteEdit } from '../network/offers.ts'
import { quoteVideoGen, videoGenRequest, type VideoGenInput } from '../network/videoGenRequest.ts'
import { createRequest, sellerReason, type EditInput } from '../network/videoRequest.ts'
import { reasonOf } from '../lib/errors.ts'

/** Small real files for the models that need one. A seller measures them, so they must be what they say. */
export interface CheckMedia {
  picture: string
  video: { dataUrl: string; seconds: number }
  sound: { dataUrl: string; seconds: number }
}

export interface Check {
  /** Where the app sends this from: the Image page, a mode of the Video page, or the editing room. */
  page: 'image' | `video:${VideoGenOffer['mode']}` | 'studio'
  sellerName: string
  peerId: string
  service: string
  seller: SellerSummary
  request: RequestInput
  /** What the button would say this costs, in USDC base units, or why the app would not quote it. */
  quote: { ok: true; usdc: bigint } | { ok: false; reason: string }
}

const PROMPT = 'A single ant walking across green moss, soft daylight'

function videoInput(offer: VideoGenOffer, media: CheckMedia): VideoGenInput {
  const guided = offer.mode === 'reference'
  return {
    prompt: offer.takesPrompt ? PROMPT : '',
    seconds: offer.durations[0] ?? 5,
    resolution: offer.resolutions[0] ?? '',
    aspectRatio: '',
    firstFrame: offer.firstFrame?.required ? media.picture : null,
    lastFrame: null,
    sound: true,
    sourceVideo: offer.sourceVideo ? media.video : null,
    soundTrack: offer.sound?.required ? media.sound : null,
    referenceVideo: offer.referenceVideo?.required || (guided && !offer.references && offer.referenceVideo) ? media.video.dataUrl : null,
    references: offer.references?.required || (guided && offer.references) ? [media.picture] : [],
  }
}

/** One check for each model each seller lists, in the pages' order. Models the app itself refuses to quote are kept, with the reason. */
export function checkPlan(sellers: readonly SellerSummary[], media: CheckMedia): Check[] {
  const checks: Check[] = []
  for (const offer of imageOffers(sellers)) {
    const input: ImageInput = { prompt: PROMPT, size: '', format: 'jpeg' }
    checks.push({ page: 'image', sellerName: offer.sellerName, peerId: offer.peerId, service: offer.service, seller: offer.seller, request: imageRequest(offer, input), quote: quoteImages(offer, input, 1) })
  }
  for (const offer of videoGenOffers(sellers)) {
    const input = videoInput(offer, media)
    checks.push({ page: `video:${offer.mode}`, sellerName: offer.sellerName, peerId: offer.peerId, service: offer.service, seller: offer.seller, request: videoGenRequest(offer, input), quote: quoteVideoGen(offer, input) })
  }
  for (const offer of editOffers(sellers)) {
    if (offer.blocked || !offer.reachable) continue
    const input: EditInput = {
      prompt: PROMPT,
      seconds: media.video.seconds,
      resolution: offer.resolutions[0] ?? '',
      videoDataUrl: media.video.dataUrl,
      ...(offer.takesAudioChoice ? { audio: offer.audioDefault } : {}),
      ...(offer.referenceImageField ? { referenceImage: media.picture } : {}),
    }
    const quote = quoteEdit(offer, input)
    checks.push({
      page: 'studio',
      sellerName: offer.sellerName,
      peerId: offer.peerId,
      service: offer.service,
      seller: offer.seller,
      request: createRequest(offer, input),
      quote: quote.ok ? { ok: true, usdc: quote.usdc } : { ok: false, reason: quote.reason },
    })
  }
  return checks
}

/**
 * What a seller's answer to an unpaid request means.
 * - `wants-payment`: 402. The seller read the request and asked to be paid: the shape passed whatever it checks first.
 * - `refused`: the seller turned the request down for what it says. This is what the check is looking for.
 * - `took-it`: the seller started work without being paid. Nothing can be charged, but it is not what a paid seller does.
 * - `no-answer`: no usable answer; the seller could not be reached or the buyer stopped first.
 */
export interface Outcome {
  verdict: 'wants-payment' | 'refused' | 'took-it' | 'no-answer'
  status: number | null
  /** The seller's own words, or the error's. */
  reason: string
  /** What the seller says the deposit must hold, in USDC base units, when it says. */
  requiredReserveUsdc: string | null
}

export function readOutcome(response: SerializedHttpResponse): Outcome {
  const reason = sellerReason(response.body)
  let reserve: string | null = null
  try {
    const body = JSON.parse(new TextDecoder().decode(response.body)) as { requiredReserve?: unknown; suggestedAmount?: unknown } | null
    const value = body?.requiredReserve ?? body?.suggestedAmount
    if (typeof value === 'string' || typeof value === 'number') reserve = String(value)
  } catch {
    // Not JSON: no reserve to read.
  }
  const status = response.statusCode
  const verdict = status === 402 ? 'wants-payment' : status >= 200 && status < 300 ? 'took-it' : 'refused'
  return { verdict, status, reason: reason || `HTTP ${status}`, requiredReserveUsdc: reserve }
}

/** A request that ended in an error instead of an answer. The buyer reports a refusal for lack of funds this way too. */
export function readFailure(cause: unknown): Outcome {
  const reason = reasonOf(cause)
  const unpaid = /\b402\b|payment.?required|insufficient|deposit|reserve|funds/i.test(reason)
  return { verdict: unpaid ? 'wants-payment' : 'no-answer', status: unpaid ? 402 : null, reason, requiredReserveUsdc: null }
}

/**
 * Seller snapshot → what a browser can generate right now: pictures over the
 * OpenAI images API and videos over Venice's or fal's queue API. Pure.
 *
 * Only offers this studio can actually run are kept: the seller is reachable
 * from a browser, does not report the service as failing, prices it by the
 * unit, and names a field for everything its model must be sent. Beside a
 * prompt and frames a video model may take a source video (to change, continue
 * or enlarge), reference pictures, a reference video and a sound track; each
 * video offer says which, and which of the Video page's modes lists it.
 */
import {
  componentMatchesAttributes,
  estimateUnitRequestCost,
  type RequestInput,
  type SellerSummary,
} from '@antseed/web-sdk'
import { VIDEO_PROTOCOLS, upscaleFactor, type VideoProtocol } from './videoRequest.ts'
import { MAX_GENERATION_USDC } from './config.ts'
import { billingOf, isFailing, listings, type Capabilities, type Listing, type UnitModel, type VideoOptions } from './sellerListings.ts'
import { VIDEO_PROTOCOL_TRAITS } from './protocols.ts'
import { amountText } from './usdc.ts'

export type { UnitModel, VideoOptions }

export const IMAGE_PROTOCOL = 'openai-images'

export const ABOVE_CAP = `This is above the ${amountText(MAX_GENERATION_USDC)} USDC limit for one generation`

/**
 * Many sellers announce test prices such as $0.000022 a second. Nobody sells a
 * second of video or a picture for under a hundredth of a cent, so an offer
 * whose dearest price is above zero and below this is taken as a placeholder
 * and left out. Exactly zero is different: that is a free offer, and is kept.
 */
export const PLACEHOLDER_BELOW_USD = 0.0001

export type PriceStanding = 'free' | 'placeholder' | 'priced'

export function priceStanding(model: UnitModel): PriceStanding {
  const dearest = Math.max(0, ...model.components.map((component) => component.priceUsd))
  if (dearest === 0) return 'free'
  return dearest < PLACEHOLDER_BELOW_USD ? 'placeholder' : 'priced'
}

interface OfferBase {
  /** Unique in one snapshot. */
  id: string
  seller: SellerSummary
  sellerName: string
  peerId: string
  /** The seller's name for the provider that serves the service. */
  provider: string
  /** The service id, sent unchanged as `model`. */
  service: string
  /** The request fields the seller lists, in its upstream's own names. Empty when it lists none. */
  fields: string[]
  /** Every price is zero. */
  free: boolean
  unitModel: UnitModel
}

export interface ImageOffer extends OfferBase {
  kind: 'image'
  protocol: typeof IMAGE_PROTOCOL
}

/**
 * What a video offer is for, which is also the Video page's mode that lists
 * it. `create`: from a prompt, with an optional first and last frame.
 * `reference`: a new clip guided by pictures or a video. `edit`: changes a
 * source video. `extend`: continues one. `lipsync`: follows a sound track.
 * `upscale`: enlarges a video, with no prompt.
 */
export type VideoMode = 'create' | 'reference' | 'edit' | 'extend' | 'lipsync' | 'upscale'

export const VIDEO_MODES: readonly VideoMode[] = ['create', 'reference', 'edit', 'extend', 'lipsync', 'upscale']

/** One kind of media a model takes: the field it travels in, and whether the model refuses to run without it. */
export interface MediaSlot {
  field: string
  required: boolean
}

export interface VideoGenOffer extends OfferBase {
  kind: 'video'
  protocol: VideoProtocol
  mode: VideoMode
  /** False for a model that takes no words (an upscaler): then no prompt is sent. */
  takesPrompt: boolean
  /** The video the model changes, continues or enlarges. With one, the clip is paid by that video's length. */
  sourceVideo: MediaSlot | null
  /** A video that only guides a new clip. Sent as a list of one. */
  referenceVideo: MediaSlot | null
  /** Pictures that guide the clip without being a frame of it. A field whose name ends in `s` takes a list of up to `max`; any other takes one. */
  references: (MediaSlot & { max: number }) | null
  /** A sound track. Where the model needs one and takes no source video, the clip is as long as the sound. */
  sound: MediaSlot | null
  /** What sets the paid length when everything needed is given: the length cell, the source video, or the sound. */
  lengthFrom: 'choice' | 'video' | 'sound'
  videoOptions: VideoOptions | undefined
  /** As the seller spells them; empty when it lists none and prices none. */
  resolutions: string[]
  /** Whole seconds a clip can be. */
  durations: number[]
  /** False when the seller lists no lengths and `durations` is the studio's guess. */
  durationsListed: boolean
  /** Ratios that may be sent as `aspect_ratio`. Empty: never send one, the model or the first frame decides. */
  aspectRatios: string[]
  /** The field a first frame is sent in, and whether the model refuses to run without one. Null: text only. */
  firstFrame: { field: string; required: boolean } | null
  /** The field a last frame is sent in, or null when the model takes none. */
  lastFrameField: string | null
  /** The switch that turns sound off, or null when the seller offers no choice. */
  audioField: 'audio' | 'generate_audio' | null
}

export type GenerationOffer = ImageOffer | VideoGenOffer

const FIRST_FRAME_FIELDS = ['image_url', 'start_image_url', 'first_frame_url', 'first_image_url']
const LAST_FRAME_FIELDS = ['end_image_url', 'tail_image_url', 'last_frame_url', 'last_image_url']
/** The source video and the sound travel under the names the buyer's own billing reads (`VIDEO_SOURCE_FIELDS` in the SDK). */
const SOURCE_VIDEO_FIELD = 'video_url'
const SOUND_FIELD = 'audio_url'
/** Names that say "reference". A bare `image_urls` could as well be the frames, so it counts only on a model whose id says it works from references. */
const REFERENCE_IMAGE_FIELDS = ['reference_image_urls', 'reference_images', 'reference_image_url']
const BARE_IMAGE_LIST = 'image_urls'
/**
 * The most reference pictures sent with one video on a model whose limit is
 * not known. Sellers do not list a model's limit, so this is the studio's
 * own: the models seen take from 3 to 30. One that takes fewer refuses the
 * create, which starts nothing and costs nothing.
 */
export const MAX_VIDEO_REFERENCES = 4

/**
 * How many reference pictures a model takes, where that is known. Sellers
 * list no limit and Venice's public model list has none either (its queue
 * only caps the field at 50), so these are the limits published in the
 * input schemas of open-generative-ai (github.com/anil-matcha/open-generative-ai,
 * `packages/studio/src/models.js` at 55dc2d8) for the same model families,
 * matched to the ids sellers list. First match wins. A seller whose upstream
 * takes fewer refuses the create, which starts nothing and costs nothing.
 *
 * None of these models' combined limits (MiniMax H3: 12 references of any
 * kind, Wan 2.7: 5) can be passed with the one reference video this page sends.
 */
const REFERENCE_LIMITS: readonly (readonly [RegExp, number])[] = [
  [/^seedance-2-5-flash-(omni-)?reference/, 10],
  [/^seedance-2-5-(omni-)?reference/, 30],
  [/^seedance-2(-0)?(-fast|-mini)?-(omni-)?reference/, 9],
  [/^minimax-h3(-max)?-reference-to-video$/, 9],
  [/^happy-?horse-1-[01]-reference-to-video/, 9],
  [/^gemini-omni-flash-1-1-reference-to-video/, 7],
  [/^gemini-omni-flash-1-2-reference-to-video/, 6],
  [/^vidu-q4-reference-to-video/, 15],
  [/^wan-?2-7-reference-to-video/, 4],
]

/** The most reference pictures one request to this model carries: its known limit, else `MAX_VIDEO_REFERENCES`. */
export function videoReferenceLimit(service: string): number {
  // Sellers prefix a provider path (`fal-ai/…`) and write versions with dots or dashes.
  const id = (service.split('/').pop() ?? service).toLowerCase().replace(/[._]/g, '-')
  return REFERENCE_LIMITS.find(([model]) => model.test(id))?.[1] ?? MAX_VIDEO_REFERENCES
}

/** Lengths offered when a seller lists none. A guess: a seller that takes neither refuses the create, which costs nothing. */
export const FALLBACK_DURATIONS: readonly number[] = [5, 10]

function firstListed(names: readonly string[], fields: readonly string[]): string | null {
  return names.find((name) => fields.includes(name)) ?? null
}

/** Every service of every seller a browser can reach and that is not failing. */
function* runnable(sellers: readonly SellerSummary[]): Generator<Listing> {
  for (const listing of listings(sellers)) {
    if (listing.reachable && !isFailing(listing.healthStatus)) yield listing
  }
}

function base(listing: Listing, unitModel: UnitModel): OfferBase {
  const { seller, provider, service, capabilities } = listing
  return {
    id: `${seller.peerId}/${provider}/${service}`,
    seller,
    sellerName: seller.displayName ?? `${seller.peerId.slice(0, 8)}…`,
    peerId: seller.peerId,
    provider,
    service,
    fields: [...(capabilities.supportedParameters ?? [])],
    free: priceStanding(unitModel) === 'free',
    unitModel,
  }
}

/**
 * An edit model needs a picture to change, sent to another endpoint as a form.
 * Sellers do not mark these, so the id is read: "edit" as a word of its own.
 */
function isEditOnly(service: string): boolean {
  return /(^|[-_/.])edit(ing)?($|[-_/.])/i.test(service)
}

/** The pictures a browser can buy from a prompt alone. */
export function imageOffers(sellers: readonly SellerSummary[]): ImageOffer[] {
  const offers: ImageOffer[] = []
  for (const listing of runnable(sellers)) {
    if (!listing.protocols.includes(IMAGE_PROTOCOL)) continue
    const unitModel = listing.unitModels[IMAGE_PROTOCOL]
    if (!unitModel || unitModel.components.length === 0 || priceStanding(unitModel) === 'placeholder') continue
    const outputs = listing.capabilities.outputs
    if (outputs && !outputs.includes('image')) continue
    if (isEditOnly(listing.service)) continue
    offers.push({ ...base(listing, unitModel), kind: 'image', protocol: IMAGE_PROTOCOL })
  }
  return offers
}

/** Resolutions a price names, in the seller's order, for a seller that lists none with the model. */
function pricedResolutions(model: UnitModel): string[] {
  const seen: string[] = []
  for (const component of model.components) {
    const resolution = component.match?.resolution
    if (typeof resolution === 'string' && !seen.includes(resolution)) seen.push(resolution)
  }
  return seen
}

/** What an id says about a model whose seller does not say what it takes. */
const ID_HINTS = {
  upscale: /upscal/i,
  extend: /(^|[^a-z])extend/i,
  sourceVideo: /upscal|video-to-video|(^|[-_/])v2v($|[-_/])|(^|[^a-z])extend|edit-video|video-edit|lip-?sync|recast|motion-control/i,
  reference: /reference-to-video|(^|[-_/])r2v($|[-_/])/i,
  lipsync: /lip-?sync/i,
  avatar: /avatar|talking/i,
}

interface Media {
  sourceVideo: MediaSlot | null
  referenceVideo: MediaSlot | null
  references: (MediaSlot & { max: number }) | null
  sound: MediaSlot | null
}

/**
 * The media a model takes beside frames, or null when it needs something no
 * field is named for. Where the seller says (`video.inputs`,
 * `video.requiredInputs`) that is used as it stands; where it does not, the
 * names of its request fields and its id are read instead.
 */
function mediaOf(protocol: VideoProtocol, service: string, fields: readonly string[], inputs: readonly string[] | undefined, required: readonly string[] | undefined): Media | null {
  const traits = VIDEO_PROTOCOL_TRAITS[protocol]
  const listedPictures = firstListed(REFERENCE_IMAGE_FIELDS, fields) ?? (ID_HINTS.reference.test(service) && fields.includes(BARE_IMAGE_LIST) ? BARE_IMAGE_LIST : null)
  // A list of fields is a hint and can leave the media fields out (a seller on the network lists a
  // "reference-to-video" model with only its settings). A model named for references takes them all the same, so it
  // is sent them under the protocol's own name where there is one.
  const picturesField = listedPictures ?? (fields.length === 0 || ID_HINTS.reference.test(service) ? traits.defaultReferenceImageField : null)
  const referenceVideoField = firstListed(traits.referenceVideoFields, fields) ?? (fields.length === 0 ? traits.referenceVideoFields[0] : null)
  const pictures = (isRequired: boolean) => (picturesField ? { field: picturesField, required: isRequired, max: picturesField.endsWith('s') ? videoReferenceLimit(service) : 1 } : null)

  if (inputs || required) {
    const takes = (input: string) => Boolean(inputs?.includes(input) || required?.includes(input))
    const needs = (input: string) => Boolean(required?.includes(input))
    // The seller says outright that the model takes this. Its list of fields is only a hint and often leaves the
    // media fields out, so a missing name there falls back to the protocol's own instead of meaning "takes none".
    const saidPicturesField = picturesField ?? traits.defaultReferenceImageField
    const saidPictures = (isRequired: boolean) => (saidPicturesField ? { field: saidPicturesField, required: isRequired, max: saidPicturesField.endsWith('s') ? videoReferenceLimit(service) : 1 } : null)
    const saidVideoField = referenceVideoField ?? traits.referenceVideoFields[0]
    const media: Media = {
      sourceVideo: takes('video') ? { field: SOURCE_VIDEO_FIELD, required: needs('video') } : null,
      referenceVideo: takes('reference_video') ? { field: saidVideoField, required: needs('reference_video') } : null,
      references: takes('reference_image') ? saidPictures(needs('reference_image')) : null,
      sound: takes('audio') ? { field: SOUND_FIELD, required: needs('audio') } : null,
    }
    // Needed, and the seller names no field to send it in.
    if ((needs('reference_image') && !media.references) || (needs('reference_video') && !media.referenceVideo)) return null
    return media
  }

  const named = (hint: RegExp) => hint.test(service)
  if (fields.length > 0) {
    const takesVideo = fields.includes(SOURCE_VIDEO_FIELD)
    const takesSound = fields.includes(SOUND_FIELD)
    return {
      // A model that lists `video_url` works on that video, unless its id says the video only guides it.
      sourceVideo: takesVideo ? { field: SOURCE_VIDEO_FIELD, required: !named(ID_HINTS.reference) || named(ID_HINTS.sourceVideo) } : null,
      referenceVideo: firstListed(traits.referenceVideoFields, fields) ? { field: referenceVideoField as string, required: false } : null,
      references: pictures(false),
      sound: takesSound ? { field: SOUND_FIELD, required: named(ID_HINTS.lipsync) || named(ID_HINTS.avatar) } : null,
    }
  }
  // The seller lists nothing at all: the id is all there is.
  const needsVideo = named(ID_HINTS.sourceVideo)
  const needsSound = named(ID_HINTS.lipsync) || named(ID_HINTS.avatar)
  const guided = named(ID_HINTS.reference)
  // A reference model whose seller names no field for the references cannot be sent any.
  if (guided && !picturesField) return null
  return {
    sourceVideo: needsVideo ? { field: SOURCE_VIDEO_FIELD, required: true } : null,
    referenceVideo: guided && referenceVideoField ? { field: referenceVideoField, required: false } : null,
    references: guided ? pictures(false) : null,
    sound: needsSound ? { field: SOUND_FIELD, required: true } : null,
  }
}

function modeOf(service: string, media: Media): VideoMode {
  if (media.sourceVideo?.required) {
    if (ID_HINTS.upscale.test(service)) return 'upscale'
    if (media.sound?.required) return 'lipsync'
    return ID_HINTS.extend.test(service) ? 'extend' : 'edit'
  }
  if (media.sound?.required) return 'lipsync'
  if (media.references?.required || media.referenceVideo?.required || ID_HINTS.reference.test(service)) return 'reference'
  return 'create'
}

/**
 * Whether a model follows words. A model that makes a new clip always does.
 * One that works on a source video does when its seller lists text among its
 * inputs or `prompt` among its fields, or lists neither, which says nothing.
 * Antseed's Venice seller lists `prompt` for every model it reads from Venice,
 * the upscaler too, and Venice refuses an upscale that carries one, so an
 * upscaler never does.
 */
function takesPromptOf(mode: VideoMode, capabilities: Capabilities): boolean {
  if (mode === 'upscale') return false
  if (mode === 'create' || mode === 'reference') return true
  const { inputs, supportedParameters } = capabilities
  if (inputs === undefined && supportedParameters === undefined) return true
  return Boolean(inputs?.includes('text')) || Boolean(supportedParameters?.includes('prompt'))
}

/**
 * The videos a browser can buy: from a prompt, with an optional first and last
 * frame, and from the media a model takes beside those (a source video,
 * references, a sound track). Where a seller says what a model takes
 * (`video.inputs`, `video.requiredInputs`) that is used as it stands. Where it
 * does not, the hints it does give are read instead: the names of its request
 * fields, and its id ("image-to-video" for a model that needs its picture,
 * "video-to-video", "upscale", "lip-sync" and the like). A wrong reading ends
 * in a refused create, which starts nothing and costs nothing.
 */
export function videoGenOffers(sellers: readonly SellerSummary[]): VideoGenOffer[] {
  const offers: VideoGenOffer[] = []
  for (const listing of runnable(sellers)) {
    const protocol = VIDEO_PROTOCOLS.find((candidate) => listing.protocols.includes(candidate))
    if (!protocol) continue
    const unitModel = listing.unitModels[protocol]
    if (!unitModel || unitModel.components.length === 0 || priceStanding(unitModel) === 'placeholder') continue

    const { service, capabilities } = listing
    const video = capabilities.video
    const fields = capabilities.supportedParameters ?? []
    const inputs = video?.inputs as readonly string[] | undefined
    const required = video?.requiredInputs as readonly string[] | undefined

    const media = mediaOf(protocol, service, fields, inputs, required)
    if (!media) continue
    // The buyer refuses a reference video the seller does not price, so the page never offers to send one there.
    if (media.referenceVideo && !unitModel.components.some((component) => component.match?.reference_video === 'true')) {
      if (media.referenceVideo.required) continue
      media.referenceVideo = null
    }
    const lengthFrom: VideoGenOffer['lengthFrom'] = media.sourceVideo?.required ? 'video' : media.sound?.required ? 'sound' : 'choice'
    // Priced by the second, so a model whose length is chosen and that takes no length (it counts frames, say) cannot be quoted.
    if (lengthFrom === 'choice' && fields.length > 0 && !fields.includes('duration')) continue

    const namedForPicture = /image-to-video|(^|[-_/])i2v($|[-_/])/i.test(service) || (!inputs && !required && fields.length === 0 && ID_HINTS.avatar.test(service))
    const listedFirst = firstListed(FIRST_FRAME_FIELDS, fields)
    const takesFirst = inputs ? inputs.includes('first_frame') : listedFirst !== null || namedForPicture
    const firstField = listedFirst ?? (fields.length === 0 ? FIRST_FRAME_FIELDS[0] : null)
    const firstRequired = required ? required.includes('first_frame') : namedForPicture
    // The model needs a picture and the seller names no field to send it in.
    if (firstRequired && (!takesFirst || firstField === null)) continue

    const listedLast = firstListed(LAST_FRAME_FIELDS, fields)
    const lastFrameField = listedLast ?? (fields.length === 0 && inputs?.includes('last_frame') ? LAST_FRAME_FIELDS[0] : null)

    const audioField =
      fields.length > 0
        ? ((firstListed(['audio', 'generate_audio'], fields) as VideoGenOffer['audioField']) ?? null)
        : video?.audio === true
          ? VIDEO_PROTOCOL_TRAITS[protocol].defaultAudioField
          : null

    const ratios = (video?.aspectRatios ?? []).filter((ratio) => /^\d+:\d+$/.test(ratio))
    const durations = (video?.durationsSeconds ?? []).filter((seconds) => Number.isSafeInteger(seconds) && seconds >= 1)

    const mode = modeOf(service, media)
    const firstFrame = takesFirst && firstField !== null ? { field: firstField, required: firstRequired } : null
    // A reference model is refused without something to go by. With no field to send a picture or a video in, it could never be bought.
    if (mode === 'reference' && !media.references && !media.referenceVideo && !firstFrame) continue
    offers.push({
      ...base(listing, unitModel),
      kind: 'video',
      protocol,
      mode,
      takesPrompt: takesPromptOf(mode, capabilities),
      ...media,
      lengthFrom,
      videoOptions: video,
      resolutions: video?.resolutions?.length ? [...video.resolutions] : pricedResolutions(unitModel),
      durations: durations.length > 0 ? [...durations].sort((a, b) => a - b) : [...FALLBACK_DURATIONS],
      durationsListed: durations.length > 0,
      // The ratio is sent only to a seller that lists it, and lists the field when it lists fields at all.
      aspectRatios: fields.length === 0 || fields.includes('aspect_ratio') ? ratios : [],
      firstFrame,
      lastFrameField: takesFirst && firstField !== null ? lastFrameField : null,
      audioField,
    })
  }
  return offers
}

/** True when the offer's tiers are how far it enlarges (`2x`, `4x`), not picture sizes. */
export function scalesBy(offer: VideoGenOffer): boolean {
  return offer.resolutions.length > 0 && offer.resolutions.every((resolution) => upscaleFactor(resolution) !== null)
}

export type Priced = { ok: true; usdc: bigint } | { ok: false; reason: string }

/**
 * What the buyer will reserve for one request, worked out by the SDK's own
 * billing code from the request the page then sends, so the quote and the
 * charge cannot be computed two different ways.
 */
export function priceRequest(offer: GenerationOffer, request: RequestInput): Priced {
  try {
    const captured = billingOf(offer, request)
    // A request no price covers is refused by the buyer, never served for free.
    const covered = offer.unitModel.components.some((component) => componentMatchesAttributes(component, captured.context.attributes))
    if (!covered) return { ok: false, reason: 'The seller lists no price for these settings' }
    return { ok: true, usdc: estimateUnitRequestCost(offer.unitModel, captured.context, captured.requestUsage) }
  } catch (cause) {
    return { ok: false, reason: cause instanceof Error ? cause.message : 'This request cannot be priced' }
  }
}

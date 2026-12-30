/**
 * What the composers show, worked out from the offers and what the user has
 * chosen. Pure: the pages render a plan, the store acts on the same plan, and
 * the tests read it without a browser.
 */
import type { LiveBlocker } from '../live/mode'
import { MAX_EDIT_USDC } from '../network/config'
import { VIDEO_MODES, scalesBy, type ImageOffer, type VideoGenOffer, type VideoMode } from '../network/generationOffers'
import {
  referenceSlot,
  IMAGE_FORMATS,
  IMAGE_SIZES,
  MAX_IMAGES,
  largeAnswerRisk,
  sizesFor,
  takesFormat,
  type ImageFormat,
  type ImageInput,
  type ImageQuote,
  type ImageSize,
} from '../network/imageRequest'
import { amountText, exact } from '../network/usdc'
import { STUB_FRAME, STUB_SOUND, STUB_VIDEO, paidSeconds, type VideoGenInput, type VideoGenQuote } from '../network/videoGenRequest'
import type { AccountFacts, GenerationBackend, VideoPending } from './backend'
import { groupFamilies, visibleFamilies, type OfferFamily } from './families'

type Quoter = Pick<GenerationBackend, 'quoteImages' | 'quoteVideo'> & Partial<Pick<GenerationBackend, 'browserPath'>>

export interface ImageDraft {
  /** The chosen family's name, or null for the first one listed. */
  family: string | null
  /** The chosen seller's peer id, or null to pay whoever is cheapest. */
  seller: string | null
  prompt: string
  /** `1024x1024`, or empty for the model's own. */
  size: string
  count: number
  format: ImageFormat
  /** Pictures to work from, for a model that takes them. */
  references: Frame[]
}

/** A picture the user gave as a frame. */
export interface Frame {
  /** `data:image/…;base64,…`, exactly the file's bytes. */
  dataUrl: string
  name: string
  width: number | null
  height: number | null
  /** The library asset it is: a picture sent over with "Animate", or the user's own upload once stored. Null when it could not be stored. */
  sourceId: string | null
}

/** A video the user gave, made ready to send (see `media.ts`). */
export interface Clip {
  /** `data:video/mp4;base64,…` of a regular MP4 with no sound track. */
  dataUrl: string
  name: string
  /** Whole seconds, rounded down: what a seller measures and bills. */
  seconds: number
  width: number | null
  height: number | null
  /** A still to show it by, or null when the browser could not draw one. */
  poster: string | null
  /** The library asset it is, or null when it could not be stored. */
  sourceId: string | null
}

/** A sound file the user gave: an MP3 or WAV. It is not kept in the library, which holds pictures and videos. */
export interface SoundFile {
  dataUrl: string
  name: string
  seconds: number
}

export interface VideoDraft {
  /** What the page is set to make. Null: the first mode the network offers. */
  mode: VideoMode | null
  family: string | null
  /** The chosen seller's peer id, or null to pay whoever is cheapest. */
  seller: string | null
  prompt: string
  seconds: number
  resolution: string
  /** `16:9`, or empty to let the model or the first frame decide. */
  aspectRatio: string
  sound: boolean
  firstFrame: Frame | null
  lastFrame: Frame | null
  /** The video to edit, extend, lip sync or upscale. */
  sourceVideo: Clip | null
  /** A video that only guides a new clip. */
  referenceVideo: Clip | null
  /** Pictures that guide the clip. */
  references: Frame[]
  /** The sound a lip sync follows, or that guides a clip. */
  soundTrack: SoundFile | null
}

export const EMPTY_IMAGE_DRAFT: ImageDraft = { family: null, seller: null, prompt: '', size: '', count: 1, format: 'jpeg', references: [] }
export const EMPTY_VIDEO_DRAFT: VideoDraft = { family: null, seller: null, prompt: '', seconds: 5, resolution: '', aspectRatio: '', sound: true, firstFrame: null, lastFrame: null, mode: null, sourceVideo: null, referenceVideo: null, references: [], soundTrack: null }

/** One row of the model menu. */
export interface FamilyChoice {
  name: string
  monogram: string
  /** The lowest price any of its offers starts at: one picture, or the shortest clip at the cheapest resolution. Null when none can be priced. */
  fromUsdc: bigint | null
  /** "from 0.03 USDC", "Free". */
  priceText: string
  sellers: number
  /** False for a model listed under its raw id: the menu keeps those under "More models". */
  named: boolean
  adult: boolean
}

export interface Choice {
  value: string
  label: string
  description?: string
}

/** A file in a request, named cheaply: its length and its last characters. Enough to tell two attached files apart without reading megabytes on every draw. */
const fileMark = (dataUrl: string | null | undefined): string => (dataUrl ? `${dataUrl.length}:${dataUrl.slice(-48)}` : '')

/**
 * Names a request by everything the model is given, and not by who sells it
 * or what it costs: the same words, settings and files under the same model
 * are the same request, whichever seller is cheapest today. Kept short, since
 * it is stored (`made` in the store).
 */
export function requestMark(parts: readonly (string | number | boolean | null)[]): string {
  const text = JSON.stringify(parts)
  // FNV-1a, twice with different seeds: 64 bits is plenty for "did this browser send this before".
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    a = Math.imul(a ^ code, 0x01000193)
    b = Math.imul(b ^ code, 0x85ebca6b)
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

/** What the button says before paying a second time for a request this browser already paid for. */
export const REPEAT_LINE = 'You already made this, with the same model, words and settings.'

/** A quote that only needs a price: any words will do for the prompt. */
const ANY_PROMPT = 'quote'

function cheapest<O>(offers: readonly O[], price: (offer: O) => bigint | null): { offer: O; usdc: bigint } | null {
  let best: { offer: O; usdc: bigint } | null = null
  for (const offer of offers) {
    const usdc = price(offer)
    if (usdc !== null && (!best || usdc < best.usdc)) best = { offer, usdc }
  }
  return best
}

/** The exact amount, as the button and the seller menu say it: a row rounded to the cent would not match the button it leads to. */
function fromText(usdc: bigint | null): string {
  if (usdc === null) return 'No price'
  return usdc === 0n ? 'Free' : `from ${exact(usdc)}`
}

function pickFamily<O extends ImageOffer | VideoGenOffer>(families: readonly OfferFamily<O>[], name: string | null): OfferFamily<O> | null {
  if (name !== null) {
    const wanted = name.toLowerCase()
    const found = families.find((family) => family.name.toLowerCase() === wanted)
    if (found) return found
  }
  return families[0] ?? null
}

const sellerCount = (offers: readonly { peerId: string }[]) => new Set(offers.map((offer) => offer.peerId)).size

function choice<O extends ImageOffer | VideoGenOffer>(family: OfferFamily<O>, fromUsdc: bigint | null): FamilyChoice {
  return { name: family.name, monogram: family.monogram, fromUsdc, priceText: fromText(fromUsdc), sellers: sellerCount(family.offers), named: family.named, adult: family.adult }
}

/** The model menu's two parts: the named families, and the raw-id models that match what was typed in "More models". */
export function menuSections(choices: readonly FamilyChoice[], search = ''): { named: FamilyChoice[]; more: FamilyChoice[]; moreTotal: number } {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const loose = choices.filter((candidate) => !candidate.named)
  return {
    named: choices.filter((candidate) => candidate.named),
    more: loose.filter((candidate) => words.every((word) => candidate.name.toLowerCase().includes(word))),
    moreTotal: loose.length,
  }
}

/** What a price reads as on the button and in the price cell: "0.02 USDC", or "free". */
export function exactPrice(usdc: bigint): string {
  return usdc === 0n ? 'free' : exact(usdc)
}

// ----------------------------------------------------------------- sellers

/** Who is paid: the menu's rows, the row in use, and a line when the chosen seller could not be used. */
export interface SellerPick<O> {
  /** The offer the click would pay. Null when the model has none that fits. */
  offer: O | null
  /** The seller menu: "Cheapest" first, then each seller with its price for these settings. Empty when there is no choice to make. */
  sellers: Choice[]
  /** The row in use: a peer id, or '' while following the cheapest. */
  seller: string
  /** Said when the chosen seller no longer offers this model and the cheapest took its place. */
  sellerNote: string | null
}

type AnyOffer = ImageOffer | VideoGenOffer

/** What a seller's own checks say about a service, when they say it is failing. */
function failing(offer: AnyOffer): boolean {
  const status = offer.seller.providerServiceHealth?.[offer.provider]?.services[offer.service]?.status
  return status === 'failing'
}

/**
 * The offer to pay among those that fit: the chosen seller's cheapest when it
 * still offers the model, otherwise the cheapest of those that take the
 * chosen settings (`takesSettings`), or of all when none does. `offers` is in
 * preference order, which settles equal prices and what is kept when nothing
 * can be priced (so its quote can say why).
 */
function pickSeller<O extends AnyOffer>(offers: readonly O[], wanted: string | null, price: (offer: O) => bigint | null, takesSettings: (offer: O) => boolean = () => true): SellerPick<O> {
  const best = (among: readonly O[]) => cheapest(among, price)?.offer ?? among[0] ?? null
  // "Cheapest" is the cheapest that takes what is chosen. A seller that would have to change the settings to serve
  // them is priced for something else, and must not win on that price.
  const able = offers.filter(takesSettings)
  const overall = best(able.length > 0 ? able : offers)
  const peers = [...new Set(offers.map((offer) => offer.peerId))]
  const mine = wanted === null ? [] : offers.filter((offer) => offer.peerId === wanted)
  const offer = mine.length > 0 ? best(mine) : overall

  const describe = (candidate: O | null) => {
    if (!candidate) return undefined
    const usdc = price(candidate)
    // Exact, not rounded to the cent: sellers of one model can differ by less than that.
    const parts = [usdc === null ? 'No price' : usdc === 0n ? 'Free' : exact(usdc), failing(candidate) ? 'failing its checks' : null]
    return parts.filter((part) => part !== null).join(' · ')
  }
  const sellers: Choice[] =
    peers.length < 2
      ? []
      : [
          // Named for who it is now; it moves when another seller becomes cheaper.
          { value: '', label: overall ? `${overall.sellerName} (cheapest)` : 'Cheapest', description: describe(overall) },
          ...peers.map((peer) => {
            const theirs = best(offers.filter((candidate) => candidate.peerId === peer))
            return { value: peer, label: theirs?.sellerName ?? peer, description: describe(theirs) }
          }),
        ]

  return {
    offer,
    sellers,
    seller: mine.length > 0 && wanted !== null ? wanted : '',
    sellerNote: wanted !== null && mine.length === 0 && offers.length > 0 ? 'The seller you chose is not offering this model now, so the cheapest is used.' : null,
  }
}

// ---------------------------------------------------------------- pictures

function imageBase(quoter: Quoter, offer: ImageOffer): bigint | null {
  // The least it can cost: a seller may price each size differently, and the first listed is not always the cheapest.
  const sizes = sizesFor(offer).map((size) => size.value)
  return (
    cheapest(sizes.length > 0 ? sizes : [''], (size) => {
      const quote = quoter.quoteImages(offer, { prompt: ANY_PROMPT, size, format: 'jpeg' }, 1)
      return quote.ok ? quote.usdc : null
    })?.usdc ?? null
  )
}

export interface ImagePlan extends SellerPick<ImageOffer> {
  families: FamilyChoice[]
  family: OfferFamily<ImageOffer> | null
  sizes: ImageSize[]
  /** The draft's settings, moved onto what this offer takes. */
  input: ImageInput
  count: number
  counts: Choice[]
  formats: Choice[] | null
  quote: ImageQuote | null
  /** What the click costs with these settings, known before a prompt is written. Null when no seller can be priced. */
  priceUsdc: bigint | null
  /** How many adult-marked models are left out of `families`. */
  adultHidden: number
  /**
   * For a paid picture whose answer may not fit the browser path: the line to
   * show, and to confirm with a second click. Null when there is no such doubt.
   */
  risk: string | null
  /** Names exactly what a second click confirms, so a confirmation never carries over to other settings. */
  confirmKey: string | null
  /** Names the request by what the model is given (`requestMark`), to tell a repeat. Null while it cannot be sent. */
  repeatKey: string | null
  /** How many reference pictures the chosen seller takes. 0: none. */
  maxReferences: number
  /** Some model on the list takes reference pictures. */
  anyTakesReferences: boolean
}

export function imageFamilyChoices(quoter: Quoter, families: readonly OfferFamily<ImageOffer>[]): FamilyChoice[] {
  return families.map((family) => choice(family, cheapest(family.offers, (offer) => imageBase(quoter, offer))?.usdc ?? null))
}

const MAY_NOT_ARRIVE = 'may be too large to reach this browser, and you could pay for one that never arrives'

function riskLine(offer: ImageOffer, input: ImageInput): string | null {
  const risk = largeAnswerRisk(offer, input)
  if (risk === 'format') return `A picture from this seller ${MAY_NOT_ARRIVE}.`
  if (risk === 'size') {
    const size = IMAGE_SIZES.find((candidate) => candidate.value === input.size)
    return `At ${size ? `${size.width} × ${size.height}` : 'this size'} the picture ${MAY_NOT_ARRIVE}.`
  }
  return null
}

export function planImage(quoter: Quoter, every: readonly OfferFamily<ImageOffer>[], draft: ImageDraft, showAdult = false): ImagePlan {
  const families = visibleFamilies(every, showAdult)
  const family = pickFamily(families, draft.family)
  // Price first; between equals, the seller that can be asked for a compact file, which is the one whose picture is sure to arrive.
  const wantsReferences = draft.references.length > 0
  // With pictures to work from, a seller that takes them comes before one that does not.
  const fit = (candidate: ImageOffer) => (wantsReferences && referenceSlot(candidate) ? 2 : 0) + Number(takesFormat(candidate))
  const ranked = family ? [...family.offers].sort((a, b) => fit(b) - fit(a)) : []
  // When none can be priced (all above the limit, say) the first is kept, so its quote can say why.
  const count = Number.isSafeInteger(draft.count) ? Math.min(Math.max(draft.count, 1), MAX_IMAGES) : 1
  // Each seller is priced for what is chosen, at the size it would be given.
  const fitSize = (candidate: ImageOffer) => {
    const theirs = sizesFor(candidate)
    return theirs.some((size) => size.value === draft.size) ? draft.size : (theirs[0]?.value ?? '')
  }
  const picked = pickSeller(ranked, draft.seller, (candidate) => {
    const priced = quoter.quoteImages(candidate, { prompt: ANY_PROMPT, size: fitSize(candidate), format: draft.format }, count)
    return priced.ok ? priced.usdc : null
  })
  const offer = picked.offer
  const sizes = offer ? sizesFor(offer) : []
  const size = offer ? fitSize(offer) : ''
  const input: ImageInput = { prompt: draft.prompt, size, format: draft.format, references: draft.references.map((reference) => reference.dataUrl) }
  const quote = offer ? quoter.quoteImages(offer, input, count) : null
  // The price depends on the settings, not on the words: show it before the prompt is written.
  const priced = offer && !quote?.ok ? quoter.quoteImages(offer, { ...input, prompt: ANY_PROMPT }, count) : null
  return {
    families: imageFamilyChoices(quoter, families),
    family,
    ...picked,
    sizes,
    input,
    count,
    counts: Array.from({ length: MAX_IMAGES }, (_, index) => ({ value: String(index + 1), label: index === 0 ? '1 picture' : `${index + 1} pictures` })),
    formats: offer && takesFormat(offer) ? IMAGE_FORMATS.map((format) => ({ value: format.value, label: format.label })) : null,
    quote,
    priceUsdc: quote?.ok ? quote.usdc : priced?.ok ? priced.usdc : null,
    adultHidden: every.length - families.length,
    // Only the browser's own connection drops a large answer. Through the Antseed app there is nothing to warn of.
    risk: offer && quoter.browserPath !== false ? riskLine(offer, input) : null,
    confirmKey: offer && quote?.ok ? [offer.id, input.size, input.format, count, quote.usdc, draft.references.length].join('|') : null,
    repeatKey: family && offer && quote?.ok ? requestMark(['image', family.name, input.prompt.trim(), input.size, input.format, ...(input.references ?? []).map(fileMark)]) : null,
    maxReferences: offer ? (referenceSlot(offer)?.max ?? 0) : 0,
    anyTakesReferences: families.some((each) => each.offers.some((candidate) => referenceSlot(candidate) !== null)),
  }
}

// ------------------------------------------------------------------ videos

/** What each mode of the Video page is called and asks for. */
export const VIDEO_MODE_COPY: Record<VideoMode, { label: string; title: string; line: string; prompt: string; placeholder: string; video: string }> = {
  create: { label: 'Create', title: 'Create video', line: 'A clip from a prompt, or from a first frame.', prompt: 'Describe the video', placeholder: 'Describe the shot: the subject, what moves, the camera', video: 'Video' },
  reference: { label: 'Reference', title: 'Video from references', line: 'A new clip guided by your pictures or a video.', prompt: 'Describe the video', placeholder: 'Describe the shot, and what to take from the references', video: 'Video' },
  edit: { label: 'Edit', title: 'Edit a video', line: 'Describe a change to a clip you have.', prompt: 'Describe the change', placeholder: 'Describe what should change in the video', video: 'Video to edit' },
  extend: { label: 'Extend', title: 'Extend a video', line: 'Continue a clip you have.', prompt: 'Describe what happens next', placeholder: 'Describe how the video goes on', video: 'Video to extend' },
  lipsync: { label: 'Lip sync', title: 'Lip sync', line: 'Make a face follow a sound file.', prompt: 'Describe the delivery', placeholder: 'Optional: the mood, the look, how it is said', video: 'Video to lip sync' },
  upscale: { label: 'Upscale', title: 'Upscale a video', line: 'Enlarge a clip you have. No prompt is needed.', prompt: 'Describe the video', placeholder: '', video: 'Video to upscale' },
}

const inMode = new WeakMap<readonly OfferFamily<VideoGenOffer>[], Map<VideoMode, OfferFamily<VideoGenOffer>[]>>()

/**
 * The families that have an offer for a mode, each with only those offers.
 * They are grouped again from those offers alone, so a mode's menu is ordered
 * by what is sold for that mode and not by a model's other uses.
 */
export function familiesIn(families: readonly OfferFamily<VideoGenOffer>[], mode: VideoMode): OfferFamily<VideoGenOffer>[] {
  let known = inMode.get(families)
  if (!known) inMode.set(families, (known = new Map()))
  let grouped = known.get(mode)
  if (!grouped) {
    grouped = groupFamilies(
      'video',
      families.flatMap((family) => family.offers.filter((offer) => offer.mode === mode)),
    )
    known.set(mode, grouped)
  }
  return grouped
}

/** The modes some listed model can serve, in the page's order. */
export function videoModes(families: readonly OfferFamily<VideoGenOffer>[], showAdult = false): VideoMode[] {
  const offers = visibleFamilies(families, showAdult).flatMap((family) => family.offers)
  return VIDEO_MODES.filter((mode) => offers.some((offer) => offer.mode === mode))
}


/** The media of the draft that the mode has a place for. What was added in another mode stays in the draft and is not sent. */
interface Held {
  firstFrame: Frame | null
  lastFrame: Frame | null
  sourceVideo: Clip | null
  referenceVideo: Clip | null
  references: Frame[]
  soundTrack: SoundFile | null
}

/** The settings a video offer is given when the draft's do not fit it. */
function fitVideo(offer: VideoGenOffer, draft: VideoDraft, held: Held): VideoGenInput {
  const seconds = offer.durations.includes(draft.seconds) ? draft.seconds : offer.durations.includes(5) ? 5 : offer.durations[0]
  const resolution = offer.resolutions.includes(draft.resolution)
    ? draft.resolution
    : (offer.resolutions.find((candidate) => candidate.toLowerCase() === '720p') ?? offer.resolutions[0] ?? '')
  const ratioListed = offer.aspectRatios.includes(draft.aspectRatio)
  // With a first frame the frame's own shape is the natural choice; from text alone a listed shape is.
  const aspectRatio = ratioListed ? draft.aspectRatio : held.firstFrame || offer.aspectRatios.length === 0 ? '' : offer.aspectRatios.includes('16:9') ? '16:9' : offer.aspectRatios[0]
  return {
    prompt: draft.prompt,
    seconds,
    resolution,
    aspectRatio,
    firstFrame: held.firstFrame?.dataUrl ?? null,
    lastFrame: held.lastFrame?.dataUrl ?? null,
    sound: offer.audioField ? draft.sound : true,
    sourceVideo: held.sourceVideo ? { dataUrl: held.sourceVideo.dataUrl, seconds: held.sourceVideo.seconds } : null,
    referenceVideo: held.referenceVideo?.dataUrl ?? null,
    references: offer.references ? held.references.slice(0, offer.references.max).map((reference) => reference.dataUrl) : [],
    soundTrack: held.soundTrack ? { dataUrl: held.soundTrack.dataUrl, seconds: held.soundTrack.seconds } : null,
  }
}

/**
 * The same request with a stand-in for everything the model needs and has not
 * been given, and any words for a prompt: what it would cost once complete. A
 * missing video or sound stands in at `seconds` long.
 */
function completed(offer: VideoGenOffer, input: VideoGenInput, seconds = input.seconds): VideoGenInput {
  const references = input.references ?? []
  const unguided = offer.mode === 'reference' && references.length === 0 && !input.referenceVideo && !input.firstFrame
  return {
    ...input,
    prompt: ANY_PROMPT,
    firstFrame: input.firstFrame ?? (offer.firstFrame?.required ? STUB_FRAME : null),
    sourceVideo: input.sourceVideo ?? (offer.sourceVideo?.required ? { dataUrl: STUB_VIDEO, seconds } : null),
    soundTrack: input.soundTrack ?? (offer.sound?.required ? { dataUrl: STUB_SOUND, seconds } : null),
    referenceVideo: input.referenceVideo ?? (offer.referenceVideo?.required || (unguided && !offer.references && offer.referenceVideo) ? STUB_VIDEO : null),
    references: references.length > 0 ? references : offer.references?.required || (unguided && offer.references) ? [STUB_FRAME] : [],
  }
}

/** The least a video offer can cost: its shortest clip at each resolution, with whatever it needs. */
function videoBase(quoter: Quoter, offer: VideoGenOffer): bigint | null {
  const resolutions = offer.resolutions.length > 0 ? offer.resolutions : ['']
  const blank: VideoGenInput = { prompt: ANY_PROMPT, seconds: offer.durations[0], resolution: '', aspectRatio: '', firstFrame: null, lastFrame: null, sound: true }
  return (
    cheapest(resolutions, (resolution) => {
      const quote = quoter.quoteVideo(offer, completed(offer, { ...blank, resolution }))
      return quote.ok ? quote.usdc : null
    })?.usdc ?? null
  )
}

/** The cheapest way to try a prompt on the model in use: its shortest clip at its cheapest resolution. */
export interface VideoDraftOffer {
  seconds: number
  resolution: string
  usdc: bigint
  /** "3 s at 480p". */
  label: string
}

export interface VideoPlan extends SellerPick<VideoGenOffer> {
  /** Names the request by what the model is given (`requestMark`), to tell a repeat. Null while it cannot be sent. */
  repeatKey: string | null
  /** A cheaper length and resolution than the ones chosen, for trying a prompt before paying full price. Null when the settings are already the cheapest, or the length is not chosen. */
  draft: VideoDraftOffer | null
  /** The mode in use, and the modes the network can serve now. One mode or none: no switch is shown. */
  mode: VideoMode
  modes: Choice[]
  families: FamilyChoice[]
  family: OfferFamily<VideoGenOffer> | null
  /** Why no offer fits, when the family has offers but none for these inputs. */
  misfit: string | null
  input: VideoGenInput | null
  /** Empty when the length is not chosen: then the source video or the sound sets it. */
  durations: Choice[]
  resolutions: Choice[]
  /** The resolutions are how far an upscaler enlarges (`2x`), not picture sizes. */
  scales: boolean
  /** Empty when the seller lists none: then nothing is sent and no cell is shown. */
  aspectRatios: Choice[]
  /** Whether the family can start from a picture at all, and end on one. */
  takesFirstFrame: boolean
  takesLastFrame: boolean
  /** The model in use cannot run without a first frame. */
  needsFirstFrame: boolean
  /** False for a model that takes no words: no prompt box is shown. */
  takesPrompt: boolean
  /** The prompt may be left empty (a lip sync follows its sound). */
  promptOptional: boolean
  /** The places for media beside frames, each null when the mode has none. `required` follows the seller in use. */
  sourceVideo: { required: boolean } | null
  referenceVideo: { required: boolean } | null
  references: { required: boolean; max: number } | null
  soundTrack: { required: boolean } | null
  /** What the clip is paid by when it is not the length cell: "the video's 6 s". Null when the length is chosen. */
  lengthNote: string | null
  /** The seller lets sound be turned off. */
  soundChoice: boolean
  quote: VideoGenQuote | null
  /** What the click costs with these settings, known before a prompt is written. Null when nothing fits or can be priced. */
  priceUsdc: bigint | null
  adultHidden: number
  caution: string | null
}

export function videoFamilyChoices(quoter: Quoter, families: readonly OfferFamily<VideoGenOffer>[]): FamilyChoice[] {
  return families.map((family) => choice(family, cheapest(family.offers, (offer) => videoBase(quoter, offer))?.usdc ?? null))
}

/** The first family, in menu order, that can start from a picture: where a first frame goes when the model in use takes none. */
export function familyForFirstFrame(families: readonly OfferFamily<VideoGenOffer>[], showAdult = false): OfferFamily<VideoGenOffer> | null {
  return visibleFamilies(familiesIn(families, 'create'), showAdult).find((family) => family.offers.some((offer) => offer.firstFrame !== null)) ?? null
}

/**
 * The Reference model a video goes to as a guide: the one in use when it takes a video, or else the first, in menu
 * order, that does. Null when no model sold now takes one.
 */
export function familyForReferenceVideo(families: readonly OfferFamily<VideoGenOffer>[], showAdult = false, current: string | null = null): OfferFamily<VideoGenOffer> | null {
  const takes = visibleFamilies(familiesIn(families, 'reference'), showAdult).filter((family) => family.offers.some((offer) => offer.referenceVideo !== null))
  return takes.find((family) => family.name === current) ?? takes[0] ?? null
}

export function planVideo(quoter: Quoter, every: readonly OfferFamily<VideoGenOffer>[], draft: VideoDraft, showAdult = false): VideoPlan {
  const available = videoModes(every, showAdult)
  const mode = draft.mode !== null && available.includes(draft.mode) ? draft.mode : (available[0] ?? 'create')
  const inThisMode = familiesIn(every, mode)
  const families = visibleFamilies(inThisMode, showAdult)
  const family = pickFamily(families, draft.family)
  const all = family?.offers ?? []
  const takesFirstFrame = all.some((offer) => offer.firstFrame !== null)
  const takesLastFrame = all.some((offer) => offer.firstFrame !== null && offer.lastFrameField !== null)

  // "Create" stays a prompt, frames and reference pictures. The other modes show a place for whatever any seller of the model takes.
  const beyond = mode !== 'create'
  const slots = {
    sourceVideo: beyond && all.some((offer) => offer.sourceVideo !== null),
    referenceVideo: beyond && all.some((offer) => offer.referenceVideo !== null),
    references: Math.max(0, ...all.map((offer) => offer.references?.max ?? 0)),
    soundTrack: beyond && all.some((offer) => offer.sound !== null),
  }
  // A frame left from another mode is set aside where the model takes none. "Create" still says so, as it always has.
  const framesHeld = !beyond || takesFirstFrame
  const held: Held = {
    firstFrame: framesHeld ? draft.firstFrame : null,
    lastFrame: framesHeld ? draft.lastFrame : null,
    sourceVideo: slots.sourceVideo ? draft.sourceVideo : null,
    referenceVideo: slots.referenceVideo ? draft.referenceVideo : null,
    references: slots.references > 0 ? draft.references : [],
    soundTrack: slots.soundTrack ? draft.soundTrack : null,
  }

  const framesFit = (offer: VideoGenOffer) => {
    if (held.firstFrame) return offer.firstFrame !== null && (!held.lastFrame || offer.lastFrameField !== null)
    return !offer.firstFrame?.required
  }
  const mediaFit = (offer: VideoGenOffer) =>
    (!held.sourceVideo || offer.sourceVideo !== null) &&
    (!held.referenceVideo || offer.referenceVideo !== null) &&
    (held.references.length === 0 || offer.references !== null) &&
    (!held.soundTrack || offer.sound !== null)
  let fitting = all.filter((offer) => framesFit(offer) && mediaFit(offer))
  // Where every seller of the model needs a picture (a talking portrait), the model is still set up, and its quote asks for the picture.
  if (beyond && fitting.length === 0 && !held.firstFrame) fitting = all.filter(mediaFit)
  // Cheapest for what is actually chosen; an offer that cannot take these settings is priced as fitted to it, and as if nothing were missing.
  // The length is the exception: a seller that cannot make the chosen length is passed over while another can, or
  // moving the length would hand the clip to a seller that makes a shorter one, and the length would jump back.
  const takesLength = (candidate: VideoGenOffer) => candidate.lengthFrom !== 'choice' || candidate.durations.includes(draft.seconds)
  const picked = pickSeller(fitting, draft.seller, (offer) => {
    const quote = quoter.quoteVideo(offer, completed(offer, fitVideo(offer, draft, held)))
    return quote.ok ? quote.usdc : null
  }, takesLength)
  const offer = picked.offer

  let misfit: string | null = null
  if (family && !offer) {
    if (all.some(framesFit) || (beyond && !held.firstFrame)) misfit = `No seller of ${family.name} takes all of these files together. Remove one or choose another model.`
    else if (!held.firstFrame) misfit = `${family.name} starts from a picture here. Add a first frame.`
    else if (held.lastFrame && takesFirstFrame) misfit = `No seller of ${family.name} takes a last frame. Remove it or choose another model.`
    else misfit = `${family.name} takes no first frame here. Remove it or choose another model.`
  }

  const input = offer ? fitVideo(offer, draft, held) : null
  const quote = offer && input ? quoter.quoteVideo(offer, input) : null
  // The length the clip is paid by is known: it is chosen, or the file that sets it is here.
  const lengthKnown = offer !== null && (offer.lengthFrom === 'choice' || (offer.lengthFrom === 'video' ? held.sourceVideo !== null : held.soundTrack !== null))
  const complete = (change: Partial<VideoGenInput> = {}, seconds?: number): bigint | null => {
    if (!offer || !input) return null
    const priced = quoter.quoteVideo(offer, completed(offer, { ...input, ...change }, seconds))
    return priced.ok ? priced.usdc : null
  }
  // A price that does not depend on the length (an upscale is paid by the video) is known without the file.
  const flat = () => {
    if (!offer) return null
    const [one, other] = offer.durationsListed ? [offer.durations[0], offer.durations[offer.durations.length - 1]] : [3, 7]
    const [a, b] = [complete({ sourceVideo: null, soundTrack: null }, one), complete({ sourceVideo: null, soundTrack: null }, other)]
    return a !== null && a === b ? a : null
  }
  const flatUsdc = offer && offer.lengthFrom !== 'choice' ? flat() : null
  const priceUsdc = quote?.ok ? quote.usdc : lengthKnown ? complete() : flatUsdc
  const cautions = [
    offer && offer.lengthFrom === 'choice' && !offer.durationsListed ? 'This seller does not list the lengths its model takes. If it takes neither, it refuses and nothing is charged.' : null,
    offer && mode === 'extend' ? 'An extension is paid by the length of the video you give. How many seconds the model adds is its own choice.' : null,
    priceUsdc !== null && priceUsdc > MAX_EDIT_USDC ? `Above ${amountText(MAX_EDIT_USDC)} USDC the seller keeps an opening fee even if the video fails.` : null,
  ].filter((line) => line !== null)
  const price = (change: Partial<VideoGenInput>): string | undefined => {
    if (!lengthKnown) return undefined
    const usdc = complete(change)
    return usdc === null ? undefined : usdc === 0n ? 'Free' : exact(usdc)
  }

  // While the cheapest seller is followed, every length some seller makes can be chosen, each at the price of the
  // cheapest seller that makes it. A chosen seller offers only its own.
  const following = picked.seller === ''
  const makers = offer && offer.lengthFrom === 'choice' ? (following ? fitting.filter((candidate) => candidate.lengthFrom === 'choice') : [offer]) : []
  const lengths = [...new Set(makers.flatMap((candidate) => candidate.durations))].sort((a, b) => a - b)
  const lengthPrice = (seconds: number): string | undefined => {
    const usdc = cheapest(
      makers.filter((candidate) => candidate.durations.includes(seconds)),
      (candidate) => {
        const priced = quoter.quoteVideo(candidate, completed(candidate, fitVideo(candidate, { ...draft, seconds }, held)))
        return priced.ok ? priced.usdc : null
      },
    )?.usdc
    return usdc === undefined ? undefined : usdc === 0n ? 'Free' : exact(usdc)
  }

  const required = (slot: { required: boolean } | null | undefined) => Boolean(slot?.required)
  const lengthNote =
    !offer || offer.lengthFrom === 'choice'
      ? null
      : flatUsdc !== null
        ? 'One price, whatever the length'
        : offer.lengthFrom === 'video'
        ? held.sourceVideo
          ? `Paid by the video's length: ${held.sourceVideo.seconds} s`
          : "Paid by the video's length, in whole seconds"
        : held.soundTrack
          ? `Paid by the sound's length: ${held.soundTrack.seconds} s`
          : "Paid by the sound's length, in whole seconds"

  // The cheapest length and resolution of the seller in use. Only where both are chosen here: a clip paid by its source video has no shorter draft.
  let draftOffer: VideoDraftOffer | null = null
  if (offer && input && offer.lengthFrom === 'choice' && priceUsdc !== null) {
    const sizes = offer.resolutions.length > 0 ? offer.resolutions : ['']
    for (const seconds of offer.durations) {
      for (const resolution of sizes) {
        const usdc = complete({ seconds, resolution })
        if (usdc !== null && usdc > 0n && usdc < priceUsdc && (draftOffer === null || usdc < draftOffer.usdc)) {
          draftOffer = { seconds, resolution, usdc, label: resolution && !scalesBy(offer) ? `${seconds} s at ${resolution}` : `${seconds} s` }
        }
      }
    }
  }
  const repeatKey =
    family && offer && input && quote?.ok
      ? requestMark([
          'video', family.name, mode, input.prompt.trim(), paidSeconds(offer, input), input.resolution, input.aspectRatio, input.sound,
          fileMark(input.firstFrame), fileMark(input.lastFrame), fileMark(input.sourceVideo?.dataUrl), fileMark(input.referenceVideo), fileMark(input.soundTrack?.dataUrl),
          ...(input.references ?? []).map(fileMark),
        ])
      : null

  return {
    repeatKey,
    draft: draftOffer,
    mode,
    modes: available.map((value) => ({ value, label: VIDEO_MODE_COPY[value].label })),
    families: videoFamilyChoices(quoter, families),
    family,
    ...picked,
    misfit,
    input,
    durations: lengths.map((seconds) => ({ value: String(seconds), label: `${seconds} s`, description: lengthPrice(seconds) })),
    resolutions: (offer?.resolutions ?? []).map((resolution) => ({ value: resolution, label: resolution, description: price({ resolution }) })),
    scales: offer ? scalesBy(offer) : false,
    aspectRatios:
      offer && offer.aspectRatios.length > 0
        ? // "Auto" is the first frame's own shape. Without a frame a listed shape is always sent (`fitVideo`), so there is no such choice to offer.
          [...(held.firstFrame ? [{ value: '', label: 'Auto', description: 'The shape of the first frame' }] : []), ...offer.aspectRatios.map((ratio) => ({ value: ratio, label: ratio }))]
        : [],
    takesFirstFrame,
    takesLastFrame,
    needsFirstFrame: Boolean(offer?.firstFrame?.required),
    takesPrompt: offer ? offer.takesPrompt : all.length === 0 || all.some((candidate) => candidate.takesPrompt),
    promptOptional: mode === 'lipsync',
    sourceVideo: slots.sourceVideo ? { required: required(offer?.sourceVideo) } : null,
    referenceVideo: slots.referenceVideo ? { required: required(offer?.referenceVideo) } : null,
    references: slots.references > 0 ? { required: required(offer?.references), max: offer?.references?.max ?? slots.references } : null,
    soundTrack: slots.soundTrack ? { required: required(offer?.sound) } : null,
    lengthNote,
    soundChoice: Boolean(offer?.audioField),
    quote,
    priceUsdc,
    adultHidden: inThisMode.length - families.length,
    caution: cautions.length > 0 ? cautions.join(' ') : null,
  }
}

// -------------------------------------------------------------- the button

/** Why the studio cannot buy right now, as `src/live` says it. Both null once it can. */
export interface LiveFacts {
  /** `no-wallet`, `wrong-network`, `starting`, `other-tab`, `relay-unreachable`, `client-error`, or null. */
  blocker: LiveBlocker | null
  /** The same in one plain line. */
  blockerText: string | null
}

export interface GenerateButton {
  /** "Generate", "Connect wallet", "Add funds", "Send anyway". */
  label: string
  /** On the button after the label: "0.02 USDC", "free". Null when the button does not spend. */
  price: string | null
  /**
   * What a press does. `connect` opens the wallet's connect window, `fund`
   * opens funding for `shortBy`, `confirm` arms the second click of a doubtful
   * paid picture, `generate` sends. Null when the button is off.
   */
  action: 'generate' | 'connect' | 'fund' | 'confirm' | null
  /** For `fund`: what the free deposit is short by, in USDC base units. */
  shortBy: bigint | null
  disabled: boolean
  /** One line above the button. */
  message: string | null
  tone: 'quiet' | 'problem'
}

export interface ButtonFacts {
  kind: 'image' | 'video'
  /** Whether the seller list has been read. */
  catalog: 'loading' | 'searching' | 'ready' | 'error'
  catalogError: string | null
  hasFamilies: boolean
  /** A buyer is attached: requests can be sent. */
  connected: boolean
  live: LiveFacts
  misfit: string | null
  quote: ImageQuote | VideoGenQuote | null
  /** The price of the click, known without a prompt. */
  priceUsdc: bigint | null
  account: AccountFacts
  /** Requests of this page already under way. */
  busy: boolean
  pending: VideoPending
  /** A paid picture whose answer may not arrive: the line to confirm. */
  risk: string | null
  /** The first click on that line has been made. */
  confirmed: boolean
  /** This exact request was paid for before in this browser: a second click is asked for, so a slip of the hand does not buy it twice. */
  repeat?: boolean
}

/**
 * What the big button says and does. It is the only thing on the page that
 * spends, so each state is spelled out: no wallet offers to connect one, a
 * short deposit offers to fund it, anything else in the way is named in one
 * line, and when it can send it carries the exact price.
 */
export function generateButton(facts: ButtonFacts): GenerateButton {
  const noun = facts.kind === 'image' ? 'pictures' : 'videos'
  const price = facts.priceUsdc === null ? null : exactPrice(facts.priceUsdc)
  const off = (message: string, tone: GenerateButton['tone'] = 'quiet'): GenerateButton => ({ label: 'Generate', price, action: null, shortBy: null, disabled: true, message, tone })

  if (facts.catalog === 'loading') return off('Reading what the network offers…')
  if (facts.catalog === 'searching') return off('Looking for sellers. This takes about a minute after the relay starts.')
  if (facts.catalog === 'error') return off(facts.catalogError ?? 'The seller list could not be read.', 'problem')
  if (!facts.hasFamilies) return off(`No seller offers ${noun} to a browser right now.`)

  // Who is buying comes before what: a visitor without a wallet is offered one, whatever else is missing.
  if (facts.live.blocker === 'no-wallet') {
    return { label: 'Connect wallet', price: null, action: 'connect', shortBy: null, disabled: false, message: 'Connect a wallet to generate. Nothing is charged until you press Generate.', tone: 'quiet' }
  }
  if (facts.live.blocker !== null) return off(facts.live.blockerText ?? 'The network is not ready yet.')
  if (!facts.connected) return off('Connecting to the network…')

  if (facts.misfit) return off(facts.misfit)
  if (!facts.quote) return off('No seller can be priced for this model right now.')
  if (!facts.quote.ok) return off(facts.quote.reason)

  const usdc = facts.quote.usdc
  if (facts.kind === 'video') {
    if (facts.pending.unansweredSince !== null) return off('An earlier request got no answer and may have started a video. Clear it below before making another.', 'problem')
    if (facts.pending.job) return off('A video is being made. One at a time, so nothing is bought twice.')
  }
  if (facts.busy) return off(facts.kind === 'image' ? 'Making your pictures…' : 'Starting your video…')
  if (usdc > 0n) {
    const free = facts.account.freeDepositUsdc
    if (free === null) return off('Reading your deposit…')
    if (free < usdc) {
      return {
        label: 'Add funds',
        price: null,
        action: 'fund',
        shortBy: usdc - free,
        disabled: false,
        message: `This costs ${exact(usdc)} and your deposit has ${exact(free)} free.`,
        // Nothing can be made until funds are added, so it is said as a problem, not a hint.
        tone: 'problem',
      }
    }
  }
  // A free request cannot be paid for twice.
  const repeat = facts.repeat === true && usdc > 0n
  if (facts.risk || repeat) {
    const doubt = [repeat ? REPEAT_LINE : null, facts.risk].filter((line) => line !== null).join(' ')
    // A repeat alone is a choice, not a danger: the button offers it plainly.
    const [label, again] = facts.risk ? ['Send anyway', 'send it anyway'] : ['Make another', 'pay for another']
    return facts.confirmed
      ? { label, price, action: 'generate', shortBy: null, disabled: false, message: `${doubt} Press again to ${again}.`, tone: 'problem' }
      : { label: 'Generate', price, action: 'confirm', shortBy: null, disabled: false, message: `${doubt} You will be asked once more before it is sent.`, tone: 'quiet' }
  }
  return { label: 'Generate', price, action: 'generate', shortBy: null, disabled: false, message: null, tone: 'quiet' }
}

// ------------------------------------------------- one page, plan and button

/** The part of the store's state a page is drawn from. */
export interface ViewState {
  backend: Quoter & Pick<GenerationBackend, 'connected'>
  catalog: { state: 'loading' | 'ready' | 'error'; error: string | null; image: OfferFamily<ImageOffer>[]; video: OfferFamily<VideoGenOffer>[] }
  /** The relay answers but has found no seller yet; it is being asked again. */
  searching: boolean
  image: ImageDraft
  video: VideoDraft
  account: AccountFacts
  pending: VideoPending
  busy: Record<'image' | 'video', boolean>
  showAdult: boolean
  /** The `confirmKey` the user has clicked once for, or null. */
  confirming: string | null
  /** The requests this browser has paid for, by `repeatKey`, with when (epoch ms). Left out: nothing is taken as a repeat. */
  made?: Readonly<Record<string, number>>
  /** Picture requests the user has already agreed to repeat in this visit: making more of the same picture is the usual way to work, so it is asked once. */
  again?: readonly string[]
}

/** What the button says about the list: an empty one is not the last word while the relay is still looking. */
function catalogStateOf({ catalog, searching }: ViewState): ButtonFacts['catalog'] {
  return searching && catalog.image.length + catalog.video.length === 0 ? 'searching' : catalog.state
}

/** The Image page as it stands: drawn by the composer, and read again by the store when the button is pressed. */
export function imageView(state: ViewState, live: LiveFacts): { plan: ImagePlan; button: GenerateButton } {
  const plan = planImage(state.backend, state.catalog.image, state.image, state.showAdult)
  const button = generateButton({
    kind: 'image',
    catalog: catalogStateOf(state),
    catalogError: state.catalog.error,
    hasFamilies: plan.families.length > 0,
    connected: state.backend.connected,
    live,
    misfit: null,
    quote: plan.quote,
    priceUsdc: plan.priceUsdc,
    account: state.account,
    busy: state.busy.image,
    pending: state.pending,
    risk: plan.risk,
    confirmed: plan.confirmKey !== null && state.confirming === plan.confirmKey,
    repeat: plan.repeatKey !== null && state.made?.[plan.repeatKey] !== undefined && !state.again?.includes(plan.repeatKey),
  })
  return { plan, button }
}

export function videoView(state: ViewState, live: LiveFacts): { plan: VideoPlan; button: GenerateButton } {
  const plan = planVideo(state.backend, state.catalog.video, state.video, state.showAdult)
  const button = generateButton({
    kind: 'video',
    catalog: catalogStateOf(state),
    catalogError: state.catalog.error,
    hasFamilies: plan.families.length > 0,
    connected: state.backend.connected,
    live,
    misfit: plan.misfit,
    quote: plan.quote,
    priceUsdc: plan.priceUsdc,
    account: state.account,
    busy: state.busy.video,
    pending: state.pending,
    risk: null,
    confirmed: plan.repeatKey !== null && state.confirming === plan.repeatKey,
    // A video is asked about every time: it costs more, and only one is made at a time.
    repeat: plan.repeatKey !== null && state.made?.[plan.repeatKey] !== undefined,
  })
  return { plan, button }
}

/**
 * One picture, exactly as an `openai-images` seller takes it: a JSON POST to
 * the OpenAI images path, answered with the picture inline as base64. Pure, so
 * the same builder serves the quote, the real request and the tests.
 */
import type { RequestInput, SerializedHttpResponse } from '@antseed/web-sdk'
import { ABOVE_CAP, priceRequest, type ImageOffer } from './generationOffers.ts'
import { refusedBeforeSending } from './paidCreate.ts'
import { baseUnitsOrNull } from './usdc.ts'
import { sellerReason } from './videoRequest.ts'
import { reasonOf } from '../lib/errors.ts'
import { MAX_GENERATION_USDC } from './config.ts'

export const IMAGE_PATH = '/v1/images/generations'

/**
 * A seller sends an answer that is not streamed as ONE WebRTC message, and a
 * browser accepts messages up to about 256 KiB. A larger answer never arrives:
 * the connection closes instead. (Read in buyer-core 0.1.71: `sendProxyResponse`
 * writes one frame; only uploads and video downloads are cut into chunks.
 * Confirmed on the live network: a 1024 px JPEG answer of 228,265 bytes
 * arrived, a 1536 px one closed the connection after the seller had made it.)
 *
 * So a picture has to fit in one answer, base64 and all. Until sellers chunk
 * their answers this file keeps requests under the ceiling where it can: one
 * picture per request, a compact format where the seller takes the choice,
 * and no size above a megapixel.
 */
export const ANSWER_CEILING_BYTES = 256 * 1024

/** Base64 bytes per pixel of a finished picture. JPEG as measured on the network (228,265 bytes for 1024 × 1024), PNG from typical photos. */
const ANSWER_BYTES_PER_PIXEL = { compact: 0.22, png: 2 } as const
/** The JSON around the picture, and the frame's own headers. */
const ANSWER_OVERHEAD_BYTES = 2048

export type ImageFormat = 'jpeg' | 'webp'

export const IMAGE_FORMATS: readonly { value: ImageFormat; label: string }[] = [
  { value: 'jpeg', label: 'JPEG' },
  { value: 'webp', label: 'WebP' },
]

export interface ImageSize {
  /** As sent: `1024x1024`. */
  value: string
  width: number
  height: number
  /** `1:1`. */
  ratio: string
  label: string
}

/** Sizes most image models take, largest side first. Sellers do not list the sizes of a model, only whether it takes `size`. */
export const IMAGE_SIZES: readonly ImageSize[] = [
  { value: '1024x1024', width: 1024, height: 1024, ratio: '1:1', label: 'Square' },
  { value: '1280x720', width: 1280, height: 720, ratio: '16:9', label: 'Wide' },
  { value: '720x1280', width: 720, height: 1280, ratio: '9:16', label: 'Tall' },
  { value: '1152x896', width: 1152, height: 896, ratio: '4:3', label: 'Landscape' },
  { value: '896x1152', width: 896, height: 1152, ratio: '3:4', label: 'Portrait' },
  { value: '1536x1024', width: 1536, height: 1024, ratio: '3:2', label: 'Landscape, large' },
  { value: '1024x1536', width: 1024, height: 1536, ratio: '2:3', label: 'Portrait, large' },
]

/** How large the answer carrying one picture of `pixels` is likely to be. */
export function estimateAnswerBytes(pixels: number, format: 'compact' | 'png'): number {
  return Math.ceil(pixels * ANSWER_BYTES_PER_PIXEL[format]) + ANSWER_OVERHEAD_BYTES
}

/** True when a compact picture of this size is expected to fit in one answer. */
export function fitsOneAnswer(size: Pick<ImageSize, 'width' | 'height'>): boolean {
  return estimateAnswerBytes(size.width * size.height, 'compact') <= ANSWER_CEILING_BYTES
}

/** The sizes to offer for one seller: none when it takes no `size`, otherwise those that fit in one answer. */
export function sizesFor(offer: ImageOffer): ImageSize[] {
  return offer.fields.includes('size') ? IMAGE_SIZES.filter(fitsOneAnswer) : []
}

/** The seller lets the buyer ask for a compact format. Without that it may answer with a PNG, which does not fit. */
export function takesFormat(offer: ImageOffer): boolean {
  return offer.fields.includes('output_format')
}

export interface ImageInput {
  prompt: string
  /** One of `sizesFor(offer)`, or empty to leave the size to the model. */
  size: string
  format: ImageFormat
  /** Pictures to work from, as data URLs. Sent only to a seller that lists a field for them. */
  references?: readonly string[]
}

/** Fields a picture to work from is sent in: lists first, then the ones that take a single picture. */
const REFERENCE_LISTS = ['image_urls', 'reference_image_urls', 'input_image_urls', 'images', 'input_images']
const REFERENCE_SINGLES = ['image_url', 'reference_image_url', 'input_image', 'image']
/** The most reference pictures one request carries. */
export const MAX_IMAGE_REFERENCES = 4

/**
 * Where this seller takes pictures to work from, read from the fields it
 * lists, and how many. Null for a model that works from words alone. A wrong
 * reading ends in a refused request, which makes nothing and costs nothing.
 */
export function referenceSlot(offer: Pick<ImageOffer, 'fields'>): { field: string; max: number } | null {
  const list = REFERENCE_LISTS.find((name) => offer.fields.includes(name))
  if (list) return { field: list, max: MAX_IMAGE_REFERENCES }
  const single = REFERENCE_SINGLES.find((name) => offer.fields.includes(name))
  return single ? { field: single, max: 1 } : null
}

/** The longest side, in pixels, a paid picture may have before its answer is doubted. */
export const SAFE_LONG_SIDE = 1024

/**
 * Why the answer to a PAID picture request may not fit the one frame a browser
 * can receive (256 KiB): `format` when the seller cannot be asked for a JPEG
 * or WebP, `size` when the size asked for is above 1024 px on its long side.
 * Null when neither holds, and always for a free offer, where nothing can be lost.
 */
export function largeAnswerRisk(offer: ImageOffer, input: Pick<ImageInput, 'size'>): 'format' | 'size' | null {
  if (offer.free) return null
  if (!takesFormat(offer)) return 'format'
  const size = IMAGE_SIZES.find((candidate) => candidate.value === input.size)
  return size && Math.max(size.width, size.height) > SAFE_LONG_SIDE ? 'size' : null
}

/**
 * The body carries the model, the prompt, and only fields the seller lists:
 * a seller refuses a field its model does not take. One picture per request,
 * always: two would double the answer and push it over the ceiling, so several
 * pictures are several requests.
 */
export function imageBody(offer: ImageOffer, input: ImageInput): Record<string, unknown> {
  const takes = (field: string) => offer.fields.includes(field)
  const slot = referenceSlot(offer)
  const references = slot ? (input.references ?? []).slice(0, slot.max) : []
  return {
    model: offer.service,
    prompt: input.prompt.trim(),
    ...(slot && references.length > 0 ? { [slot.field]: slot.max === 1 ? references[0] : references } : {}),
    ...(takes('size') && input.size ? { size: input.size } : {}),
    ...(takes('n') ? { n: 1 } : {}),
    ...(takes('response_format') ? { response_format: 'b64_json' } : {}),
    ...(takes('output_format') ? { output_format: input.format } : {}),
    ...(takes('output_format') && takes('output_compression') ? { output_compression: 85 } : {}),
  }
}

export function imageRequest(offer: ImageOffer, input: ImageInput): RequestInput {
  return {
    method: 'POST',
    path: IMAGE_PATH,
    provider: offer.provider,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(imageBody(offer, input)),
  }
}

/** The most pictures one click asks for. Each is its own request. */
export const MAX_IMAGES = 4
export const MAX_IMAGE_PROMPT_CHARACTERS = 4000

export type ImageQuote =
  | { ok: true; /** For all the pictures of one click. */ usdc: bigint; /** For one. */ each: bigint }
  | { ok: false; reason: string }

/** What `count` pictures cost, or the one reason they cannot be asked for. */
export function quoteImages(offer: ImageOffer, input: ImageInput, count: number): ImageQuote {
  if (!input.prompt.trim()) return { ok: false, reason: 'Describe the picture first' }
  if (input.prompt.trim().length > MAX_IMAGE_PROMPT_CHARACTERS) return { ok: false, reason: `Keep the prompt under ${MAX_IMAGE_PROMPT_CHARACTERS} characters` }
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_IMAGES) return { ok: false, reason: `Ask for 1 to ${MAX_IMAGES} pictures` }
  const references = input.references?.length ?? 0
  const slot = referenceSlot(offer)
  if (references > 0 && !slot) return { ok: false, reason: 'This model takes no reference picture. Remove it or choose another model' }
  if (slot && references > slot.max) return { ok: false, reason: slot.max === 1 ? 'This model takes one reference picture. Remove the others' : `This model takes up to ${slot.max} reference pictures` }
  const sizes = sizesFor(offer)
  if (input.size && !sizes.some((size) => size.value === input.size)) return { ok: false, reason: 'Choose one of the listed sizes' }
  const priced = priceRequest(offer, imageRequest(offer, input))
  if (!priced.ok) return priced
  const usdc = priced.usdc * BigInt(count)
  if (usdc > MAX_GENERATION_USDC) return { ok: false, reason: ABOVE_CAP }
  return { ok: true, usdc, each: priced.usdc }
}

export type ImageAnswer =
  | { kind: 'image'; bytes: Uint8Array; mime: string; revisedPrompt: string | null }
  /** The seller sent a link instead of the picture. */
  | { kind: 'link'; url: string }
  /** The buyer has too little deposited, or too little free to reserve. Nothing was made. */
  | { kind: 'needs-funds'; requiredReserveUsdc: bigint | null; reason: string }
  /** The seller, or the buyer's own checks, refused. Nothing was made. */
  | { kind: 'refused'; status: number; reason: string }
  /** A 2xx answer with no picture this page can use. `carried` is true when it still held something in the picture's place (bytes of another kind, a link that is not https): the buyer counts that as a delivered picture and pays for it. */
  | { kind: 'empty'; reason: string; carried: boolean }

/** The picture's type from its first bytes; what a seller calls it is not trusted. */
export function sniffImage(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp'
  }
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif'
  return null
}

function decodeBase64(text: string): Uint8Array | null {
  // Some sellers answer with a whole data URL.
  const payload = text.startsWith('data:') ? text.slice(text.indexOf(',') + 1) : text
  try {
    const binary = atob(payload.replace(/\s+/g, ''))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    return null
  }
}

/** What one answer means. Most sellers answer `data[0].b64_json`; some answer Venice's `images[0]`. */
export function readImageAnswer(response: SerializedHttpResponse): ImageAnswer {
  let parsed: Record<string, unknown> | null = null
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(response.body))
    if (value && typeof value === 'object' && !Array.isArray(value)) parsed = value as Record<string, unknown>
  } catch {
    parsed = null
  }
  const status = response.statusCode
  if (status === 402) {
    return {
      kind: 'needs-funds',
      requiredReserveUsdc: baseUnitsOrNull(parsed?.requiredReserve) ?? baseUnitsOrNull(parsed?.suggestedAmount),
      reason: sellerReason(response.body),
    }
  }
  if (status < 200 || status >= 300 || !parsed || parsed.error) {
    return { kind: 'refused', status, reason: sellerReason(response.body) || `HTTP ${status}` }
  }
  const first: unknown = Array.isArray(parsed.data) ? parsed.data[0] : undefined
  const item = first && typeof first === 'object' ? (first as Record<string, unknown>) : null
  const inline = typeof item?.b64_json === 'string' ? item.b64_json : Array.isArray(parsed.images) && typeof parsed.images[0] === 'string' ? parsed.images[0] : null
  if (inline) {
    const bytes = decodeBase64(inline)
    const mime = bytes ? sniffImage(bytes) : null
    if (!bytes || !mime) return { kind: 'empty', reason: 'The seller answered with something that is not a picture', carried: true }
    return { kind: 'image', bytes, mime, revisedPrompt: typeof item?.revised_prompt === 'string' ? item.revised_prompt : null }
  }
  if (typeof item?.url === 'string' && item.url.startsWith('https://')) return { kind: 'link', url: item.url }
  return { kind: 'empty', reason: 'The seller answered without a picture', carried: typeof item?.url === 'string' && item.url !== '' }
}

export type ImageFault =
  /** Refused by the buyer's own checks before anything left. Not charged. */
  | { kind: 'not-sent'; reason: string }
  /** The connection closed while the answer was due: almost always an answer above the ceiling. */
  | { kind: 'dropped'; reason: string }
  /** The request left and nothing came back. */
  | { kind: 'no-answer'; reason: string }

/** What a request that threw means for the person who clicked. */
export function readImageFault(cause: unknown): ImageFault {
  const message = reasonOf(cause)
  if (refusedBeforeSending(cause)) return { kind: 'not-sent', reason: message }
  if (/closed during request/i.test(message)) {
    return {
      kind: 'dropped',
      reason:
        'The connection closed while the picture was on its way back. A browser connection carries about 256 KiB in one answer and this picture was most likely larger. The seller made it and may charge for it. Try a smaller size, or a seller that takes a format.',
    }
  }
  return { kind: 'no-answer', reason: `No answer came back (${message}). The seller may have made the picture and may charge for it.` }
}

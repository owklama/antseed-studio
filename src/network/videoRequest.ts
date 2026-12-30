/**
 * The requests of one video edit, exactly as a seller takes them. Antseed adds
 * no format of its own here: a `venice-video` seller speaks Venice's queue API
 * and a `fal-video` seller fal's, on fixed paths with the model in the body.
 * Everything in this file is pure, so the same builders serve the quote, the
 * real request and the tests.
 */
import {
  VIDEO_DELIVERED_HEADER,
  VIDEO_DELIVERY_UNRECORDED,
  VIDEO_DOWNLOAD_DEFAULT_WINDOW,
  VIDEO_DOWNLOAD_MAX_BYTES_HEADER,
  VIDEO_DOWNLOAD_STREAM_HEADER,
  VIDEO_DOWNLOAD_STREAM_VERSION,
  VIDEO_DOWNLOAD_WINDOW_HEADER,
  VIDEO_PRICE_HEADER,
  headerValue,
  isPermanentVideoTooLargeResponse,
  type RequestInput,
  type SerializedHttpResponse,
} from '@antseed/web-sdk'
import { VIDEO_PROTOCOLS, VIDEO_PROTOCOL_TRAITS, type VideoProtocol } from './protocols.ts'
import { baseUnitsOrNull } from './usdc.ts'

export { VIDEO_PROTOCOLS, type VideoProtocol }

/** The largest finished video this page accepts, sent to the seller with every retrieve. */
export const MAX_DOWNLOAD_BYTES = 256 * 1024 * 1024

export interface EditTarget {
  /** The seller's name for the provider that serves the service. */
  provider: string
  /** The service id, sent unchanged as `model`. */
  service: string
  protocol: VideoProtocol
  /**
   * How the source travels. Left out, it is `video_url`: the model changes or
   * continues that video. `reference`: the model makes a new clip guided by
   * the video, and takes it in `reference_video_urls`.
   */
  sourceAs?: 'video' | 'reference'
  /** The field a reference picture is sent in, when the model takes one. A name ending in `urls` takes a list. */
  referenceImageField?: string | null
}

export interface EditInput {
  prompt: string
  /** The source's length in whole seconds, rounded down: what the edit is paid by. */
  seconds: number
  /** One the seller lists, in the seller's spelling. Empty when it lists none. */
  resolution: string
  /** `data:video/mp4;base64,…` of the source. Edits must carry the source inline: the seller measures it. */
  videoDataUrl: string
  /** Sound in the result. Sent only to a seller that lists the `audio` field; left out otherwise, since many models fail a job that sets it. */
  audio?: boolean
  /** `data:image/…;base64,…` of a reference picture (the new person's photo). Sent only to a model that names a field for it. */
  referenceImage?: string
}

/** Venice takes `"5s"`, fal a plain number. */
export function durationField(protocol: VideoProtocol, seconds: number): string | number {
  if (!Number.isSafeInteger(seconds) || seconds < 1) throw new Error('An edit is paid by whole seconds, at least one')
  return VIDEO_PROTOCOL_TRAITS[protocol].editDuration(seconds)
}

/**
 * An upscaler's tiers are how far it enlarges (`2x`, `4x`), not a picture
 * size. Venice and fal both take that as the number `upscale_factor`, and
 * Venice's upscaling guide says its queue answers `resolution` on an upscale
 * model with an error. Null for a real resolution such as `720p`.
 */
export function upscaleFactor(resolution: string): number | null {
  const factor = /^([1-9]\d?)x$/i.exec(resolution.trim())
  return factor ? Number(factor[1]) : null
}

/**
 * `duration` goes with every edit, the upscaler's too. Venice reads an
 * upscale's length from the file and ignores the field, but the seller does
 * not: before any payment it measures the inline source and answers 422
 * `invalid_video_duration` unless `duration` is that length in whole seconds
 * (`@antseed/provider-venice-video`, for every model Venice marks
 * `video_input`). It is also what a per-second price is counted by.
 */
export function createBody(target: EditTarget, input: EditInput): Record<string, unknown> {
  const prompt = input.prompt.trim()
  const pictureField = target.referenceImageField ?? null
  if (input.referenceImage && !pictureField) throw new Error('This model takes no reference picture')
  const factor = upscaleFactor(input.resolution)
  return {
    model: target.service,
    ...(target.sourceAs === 'reference' ? { reference_video_urls: [input.videoDataUrl] } : { video_url: input.videoDataUrl }),
    ...(input.referenceImage && pictureField ? { [pictureField]: /urls$/.test(pictureField) ? [input.referenceImage] : input.referenceImage } : {}),
    duration: durationField(target.protocol, input.seconds),
    ...(prompt ? { prompt } : {}),
    ...(factor !== null ? { upscale_factor: factor } : input.resolution ? { resolution: input.resolution } : {}),
    ...(input.audio === undefined ? {} : { audio: input.audio }),
  }
}

export function createRequest(target: EditTarget, input: EditInput): RequestInput {
  return {
    method: 'POST',
    path: VIDEO_PROTOCOL_TRAITS[target.protocol].createPath,
    provider: target.provider,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(createBody(target, input)),
  }
}

/**
 * One status check that is also the download: when the video is ready the
 * seller streams it in 64 KiB chunks instead of answering in JSON. The body
 * names only the job; the service travels in a header.
 */
export function retrieveRequest(target: EditTarget, jobId: string): RequestInput {
  const { retrievePath, idField } = VIDEO_PROTOCOL_TRAITS[target.protocol]
  return {
    method: 'POST',
    path: retrievePath,
    provider: target.provider,
    headers: {
      'content-type': 'application/json',
      'x-antseed-service': target.service,
      [VIDEO_DOWNLOAD_STREAM_HEADER]: VIDEO_DOWNLOAD_STREAM_VERSION,
      [VIDEO_DOWNLOAD_WINDOW_HEADER]: String(VIDEO_DOWNLOAD_DEFAULT_WINDOW),
      [VIDEO_DOWNLOAD_MAX_BYTES_HEADER]: String(MAX_DOWNLOAD_BYTES),
    },
    body: JSON.stringify({ model: target.service, [idField]: jobId }),
  }
}

function parseObject(body: Uint8Array): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(body))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** The seller's own words for what went wrong, wherever its answer keeps them. */
export function sellerReason(body: Uint8Array): string {
  const parsed = parseObject(body)
  if (!parsed) return new TextDecoder().decode(body.slice(0, 300)).trim()
  const error = parsed.error
  if (typeof error === 'string') return typeof parsed.message === 'string' ? `${error}: ${parsed.message}` : error
  if (error && typeof error === 'object') {
    const e = error as Record<string, unknown>
    const parts = [e.code, e.type, e.peer_message ?? e.message].filter((part): part is string => typeof part === 'string' && part !== '')
    if (parts.length) return parts.join(': ')
  }
  for (const key of ['message', 'detail', 'status']) {
    if (typeof parsed[key] === 'string') return parsed[key]
  }
  return JSON.stringify(parsed).slice(0, 300)
}

export type CreateAnswer =
  | { kind: 'accepted'; jobId: string; priceUsdc: bigint | null }
  /** The buyer has too little deposited, or too little free to reserve. Nothing started. */
  | { kind: 'needs-funds'; requiredReserveUsdc: bigint | null; reason: string }
  /** The seller, or the buyer's own checks, refused the request. No job started. */
  | { kind: 'refused'; status: number; reason: string }

export function readCreateAnswer(protocol: VideoProtocol, response: SerializedHttpResponse): CreateAnswer {
  const { idField, idShape } = VIDEO_PROTOCOL_TRAITS[protocol]
  const body = parseObject(response.body)
  if (response.statusCode >= 200 && response.statusCode < 300 && body && !body.error) {
    const jobId = body[idField]
    if (typeof jobId === 'string' && idShape.test(jobId)) {
      return { kind: 'accepted', jobId, priceUsdc: baseUnitsOrNull(headerValue(response.headers, VIDEO_PRICE_HEADER)?.trim()) }
    }
  }
  if (response.statusCode === 402) {
    return {
      kind: 'needs-funds',
      requiredReserveUsdc: baseUnitsOrNull(body?.requiredReserve) ?? baseUnitsOrNull(body?.suggestedAmount),
      reason: sellerReason(response.body),
    }
  }
  return { kind: 'refused', status: response.statusCode, reason: sellerReason(response.body) || `HTTP ${response.statusCode}` }
}

const PROCESSING = new Set(['PROCESSING', 'QUEUED', 'PENDING', 'IN_QUEUE', 'IN_PROGRESS', 'RUNNING'])
const FAILED = new Set(['FAILED', 'ERROR', 'CANCELLED', 'CANCELED'])

export type RetrieveAnswer =
  /** The finished MP4 arrived in full and the buyer recorded it as delivered: this is the moment it is charged. */
  | { kind: 'delivered' }
  /** A good file arrived, but the buyer could not save that the job is done. The job is kept; download again. */
  | { kind: 'unrecorded' }
  /** A stream arrived that the buyer did not accept as the finished video. Not charged. */
  | { kind: 'not-accepted'; reason: string }
  | { kind: 'processing'; sellerStatus: string }
  /** The job is over without a video. The video is not charged. */
  | { kind: 'failed'; reason: string }
  /** The seller is busy; the job is kept. */
  | { kind: 'busy'; retryAfterSeconds: number | null }
  /** The seller answered but could not say how the job is doing. Poll again. */
  | { kind: 'unknown'; reason: string }
  /** The seller no longer has the job. It can never be delivered or charged. */
  | { kind: 'gone'; status: number; reason: string }
  /** The video is larger than this page accepts, though the seller could send it. The job is kept. */
  | { kind: 'too-large'; reason: string }
  /** Any other refusal. The job stops here. */
  | { kind: 'stopped'; status: number; reason: string }

/** True when the bytes begin like an MP4: a size, then `ftyp`. */
export function looksLikeMp4(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
}

/**
 * What one retrieve answer means. `streamed` is what arrived through the chunk
 * callback: a finished video comes that way and never in `response.body`.
 * Mirrors the CLI buyer's reading of the same answers.
 */
export function readRetrieveAnswer(response: SerializedHttpResponse, streamed: { bytes: number; head: Uint8Array }): RetrieveAnswer {
  const status = response.statusCode
  const type = headerValue(response.headers, 'content-type')?.trim().toLowerCase() ?? ''

  if (streamed.bytes > 0) {
    if (status !== 200 || !type.startsWith('video/mp4')) return { kind: 'not-accepted', reason: `The seller sent a stream this page cannot use (HTTP ${status})` }
    if (!looksLikeMp4(streamed.head)) return { kind: 'not-accepted', reason: 'The seller sent a file that is not an MP4' }
    const delivered = headerValue(response.headers, VIDEO_DELIVERED_HEADER)
    if (delivered === '1') return { kind: 'delivered' }
    if (delivered === VIDEO_DELIVERY_UNRECORDED) return { kind: 'unrecorded' }
    return { kind: 'not-accepted', reason: 'The file is unreadable or much shorter than what was paid for' }
  }

  const reason = sellerReason(response.body)
  if (status === 200) {
    const sellerStatus = parseObject(response.body)?.status
    const upper = typeof sellerStatus === 'string' ? sellerStatus.toUpperCase() : ''
    if (PROCESSING.has(upper)) return { kind: 'processing', sellerStatus: String(sellerStatus) }
    if (FAILED.has(upper)) return { kind: 'failed', reason }
    // A finished video arrives as the stream itself. "Completed" in JSON means the seller has nothing to send.
    if (upper === 'COMPLETED') return { kind: 'failed', reason: 'video_not_delivered: the seller says the job finished but sent no video' }
    return { kind: 'unknown', reason: reason || 'The seller did not say how the job is doing' }
  }
  if (status === 429) {
    const retryAfter = headerValue(response.headers, 'retry-after')?.trim()
    return { kind: 'busy', retryAfterSeconds: retryAfter && /^\d{1,6}$/.test(retryAfter) ? Number(retryAfter) : null }
  }
  if (status === 404 || status === 410) return { kind: 'gone', status, reason }
  if (status === 413) {
    return isPermanentVideoTooLargeResponse(response) ? { kind: 'failed', reason: `video_too_large: ${reason}` } : { kind: 'too-large', reason }
  }
  if (status >= 500) return { kind: 'unknown', reason: reason || `HTTP ${status}` }
  return { kind: 'stopped', status, reason: reason || `HTTP ${status}` }
}

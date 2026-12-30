/**
 * The seam between the Image and Video pages and the network. The pages and
 * their store only ever talk to a `GenerationBackend`:
 *
 * - `publicBackend()` is what the pages start on. It reads the relay's public
 *   seller list, so real models and real prices show, and it can buy nothing.
 * - `liveBackend(deps)` sends real requests through an Antseed seller session.
 *   App-level glue attaches it with `attachLive(deps)` (see `index.ts`).
 *
 * There is no pretend backend: nothing in the app makes a result that a seller
 * did not make.
 */
import type { ImageOffer, VideoGenOffer } from '../network/generationOffers'
import type { ImageInput, ImageQuote } from '../network/imageRequest'
import type { CreateOutcome, SavedJob, WaitEvent, WaitOutcome } from '../network/videoEdit'
import type { VideoGenInput, VideoGenQuote } from '../network/videoGenRequest'

export interface AccountFacts {
  /** The relay answered with a seller list. */
  networkReachable: boolean
  /** USDC free to spend from the buyer's deposit, in base units. Null when there is no funded buyer to ask (no wallet connected). */
  freeDepositUsdc: bigint | null
}

export type ImageOutcome =
  /** The picture arrived. `chargedUsdc` is what it cost, in base units. */
  | { kind: 'made'; image: Blob; chargedUsdc: bigint }
  /** The deposit is too low, or too little of it is free. Nothing was made. */
  | { kind: 'needs-funds'; requiredReserveUsdc: bigint | null; reason: string }
  /** No picture. `charged` says whether money may have moved. */
  | { kind: 'failed'; reason: string; charged: 'no' | 'maybe' }

/** The video job this browser remembers, and a create that left without an answer. */
export interface VideoPending {
  job: SavedJob | null
  /** When an unanswered create was sent (epoch ms), or null. */
  unansweredSince: number | null
}

export interface WaitHooks {
  onEvent?(event: WaitEvent): void
  /**
   * Called with the finished video before the job is forgotten. Store it
   * durably here; if this throws, the job is kept so it can be fetched again.
   */
  onDelivered(video: Blob, bytes: number): Promise<void> | void
  signal?: AbortSignal
}

export interface GenerationBackend {
  /** True when requests can be sent: a buyer is open behind it. False for the public, read-only backend. */
  readonly connected: boolean
  /**
   * True when a seller's answer comes back over a browser connection, which
   * carries one answer of about 256 KiB and drops a larger one. False when the
   * Antseed app is the buyer: it reaches sellers over TCP and hands the page
   * the answer as an ordinary download, so a large picture arrives.
   */
  readonly browserPath: boolean

  /** What can be made right now, from the seller list. */
  offers(): Promise<{ image: ImageOffer[]; video: VideoGenOffer[] }>
  account(): Promise<AccountFacts>

  /** What `count` pictures cost, or the one reason they cannot be asked for. Pure and cheap. */
  quoteImages(offer: ImageOffer, input: ImageInput, count: number): ImageQuote
  quoteVideo(offer: VideoGenOffer, input: VideoGenInput): VideoGenQuote

  /** One picture: one request. `quotedUsdc` is the price of this one picture as the user saw it. */
  generateImage(offer: ImageOffer, input: ImageInput, quotedUsdc: bigint): Promise<ImageOutcome>

  pendingVideo(): VideoPending
  /**
   * Start one video. Throws `CreateBlockedError` instead of sending while a job
   * is remembered or an earlier create is unanswered. `tag` is kept with the job.
   */
  createVideo(offer: VideoGenOffer, input: VideoGenInput, quotedUsdc: bigint, tag: string): Promise<CreateOutcome>
  /** Ask for a job until the video streams back. The job is forgotten when it is delivered or over. */
  waitForVideo(job: SavedJob, hooks: WaitHooks): Promise<WaitOutcome>
  /** Give up the remembered job. Its video can then never be fetched. */
  forgetVideo(): void
  /** Accept that an unanswered create may have started a video nobody can find. */
  forgetUnanswered(): void
}

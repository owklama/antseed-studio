/**
 * The one way a paid video job is started and remembered, whichever page asks
 * for it: an edit (`videoEdit.ts`) or a generated video (`videoGen.ts`).
 *
 * Two rules keep a mistake from costing a second video:
 * - a create is never sent while a job is remembered, or while an earlier
 *   create may have reached a seller without an answer;
 * - the accepted price is compared with the price on the button, and the
 *   caller is told when it is higher, before anything is downloaded.
 */
import { faultCodeOf, type RequestInput, type SerializedHttpResponse } from '@antseed/web-sdk'
import type { KeyValueStore } from './buyerKey.ts'
import { isVideoProtocol } from './protocols.ts'
import { readCreateAnswer, type EditTarget, type VideoProtocol } from './videoRequest.ts'
import { reasonOf } from '../lib/errors.ts'

export const JOB_STORAGE = 'antseed-studio.proof-job'
export const PENDING_CREATE_STORAGE = 'antseed-studio.proof-create-sent'

/**
 * Where one page remembers its job. Each page that buys edits has its own pair,
 * so the proof page and the editor never pick up (or block on) each other's job.
 */
export interface JobKeys {
  job: string
  pendingCreate: string
}

/** The proof page's keys, and the default everywhere a `keys` argument is left out. */
export const PROOF_JOB_KEYS: JobKeys = { job: JOB_STORAGE, pendingCreate: PENDING_CREATE_STORAGE }

/** The part of a seller session this file uses. */
export interface EditSession {
  request(input: RequestInput, callbacks?: { onChunk?: (data: Uint8Array, done: boolean) => void }): Promise<SerializedHttpResponse>
}

export interface SavedJob extends EditTarget {
  sellerPeerId: string
  jobId: string
  /** The price the buyer accepted the job at, in USDC base units; null when the buyer reported none. */
  priceUsdc: string | null
  /** The price shown on the button the user clicked. */
  quotedUsdc: string
  seconds: number
  resolution: string
  prompt: string
  createdAt: number
  /** The caller's own reference, kept with the job (the editor stores the id of the strip the job fills). */
  tag?: string
}

/** The seller accepted the job above the price the user clicked on. Read from the job itself, so it holds after a reload. */
export function priceAboveQuote(job: Pick<SavedJob, 'priceUsdc' | 'quotedUsdc'>): boolean {
  return job.priceUsdc !== null && BigInt(job.priceUsdc) > BigInt(job.quotedUsdc)
}

const isAmount = (value: unknown): value is string => typeof value === 'string' && /^\d+$/.test(value)

export function loadJob(store: KeyValueStore, keys: JobKeys): SavedJob | null {
  const raw = store.getItem(keys.job)
  if (!raw) return null
  try {
    const job = JSON.parse(raw) as Partial<SavedJob>
    const complete =
      typeof job.sellerPeerId === 'string' && typeof job.provider === 'string' && typeof job.service === 'string' && isVideoProtocol(job.protocol)
      && typeof job.jobId === 'string' && job.jobId !== '' && isAmount(job.quotedUsdc) && typeof job.seconds === 'number'
    // A price that is not a whole number of base units is no price: the callers turn these into BigInts.
    return complete ? ({ ...job, priceUsdc: isAmount(job.priceUsdc) ? job.priceUsdc : null } as SavedJob) : null
  } catch {
    return null
  }
}

export function forgetJob(store: KeyValueStore, keys: JobKeys): void {
  store.removeItem(keys.job)
}

/** When an earlier create was sent and never answered (epoch ms), or null. */
export function unansweredCreate(store: KeyValueStore, keys: JobKeys): number | null {
  const raw = store.getItem(keys.pendingCreate)
  const sentAt = raw ? Number(raw) : Number.NaN
  return Number.isFinite(sentAt) ? sentAt : null
}

/** The user accepts that an unanswered create may have started a job that can no longer be found. */
export function forgetUnansweredCreate(store: KeyValueStore, keys: JobKeys): void {
  store.removeItem(keys.pendingCreate)
}

export type CreateOutcome =
  /** The seller accepted the job and it is remembered. `priceAboveQuote` means: stop and ask before downloading. */
  | { kind: 'accepted'; job: SavedJob; priceAboveQuote: boolean }
  | { kind: 'needs-funds'; requiredReserveUsdc: bigint | null; reason: string }
  /**
   * No job started. Nothing is charged for the video. `beforePayment` is set
   * when the request failed without an answer and the buyer signed no payment
   * authorization for it (see `CreateArgs.signatures`): no paid job can exist,
   * so the same request may simply be sent again.
   */
  | { kind: 'refused'; reason: string; beforePayment?: true }
  /** The request left and no answer came back: a job may have started. */
  | { kind: 'no-answer'; reason: string }

/** Thrown instead of sending a create that could buy a second video. */
export class CreateBlockedError extends Error {}

/** Buyer-side refusals that happen before the paid request is sent: no job can have started. */
const NOTHING_SENT = new Set(['invalid-request', 'buyer-budget-too-low', 'buyer-deposits-insufficient'])

/** Whether a request that threw was refused by the buyer's own checks, before anything left this browser. */
export function refusedBeforeSending(cause: unknown): boolean {
  const code = faultCodeOf(cause)
  return code !== undefined && code !== null && NOTHING_SENT.has(code)
}

export interface PaidCreateArgs {
  session: EditSession
  protocol: VideoProtocol
  /** Builds the request. Called only once nothing blocks the create, so a refusal to build it leaves no marker behind. */
  request: () => RequestInput
  /** What is remembered of the job besides its id, its prices and its time. */
  job: Omit<SavedJob, 'jobId' | 'priceUsdc' | 'quotedUsdc' | 'createdAt' | 'tag'>
  /** The price on the button, in USDC base units. */
  quotedUsdc: bigint
  store: KeyValueStore
  keys: JobKeys
  now?: () => number
  /** Saved with the job as `SavedJob.tag`. */
  tag?: string
  /**
   * How many payment authorizations this buyer's key has signed so far (see
   * `countingSigner` in client.ts), or null when that is not known. With it, a
   * request that fails without an answer while the count has not moved is
   * reported as `refused` with `beforePayment`, not as `no-answer`: a video
   * create is paid from a payment channel the buyer must sign open for that
   * one request, after the seller's first answer, so without a signature the
   * seller has nothing to be paid from and nothing to charge. Left out, every
   * unanswered request is `no-answer`, as before.
   */
  signatures?: () => number | null
  /** What to say when a create is refused because one is remembered, or because an earlier one went unanswered. */
  blocked: { running: string; unanswered: string }
}

export async function submitPaidCreate({ session, protocol, request: build, job: about, quotedUsdc, store, keys, now = Date.now, tag, signatures, blocked }: PaidCreateArgs): Promise<CreateOutcome> {
  if (loadJob(store, keys)) throw new CreateBlockedError(blocked.running)
  if (unansweredCreate(store, keys) !== null) throw new CreateBlockedError(blocked.unanswered)
  const request = build()
  store.setItem(keys.pendingCreate, String(now()))
  const signedBefore = signatures?.() ?? null
  let response: SerializedHttpResponse
  try {
    response = await session.request(request)
  } catch (cause) {
    const reason = reasonOf(cause)
    if (refusedBeforeSending(cause)) {
      forgetUnansweredCreate(store, keys)
      return { kind: 'refused', reason }
    }
    const signedAfter = signatures?.() ?? null
    if (signedBefore !== null && signedAfter !== null && signedAfter === signedBefore) {
      // Nothing was signed for payment while this request was out: no paid job can have started.
      forgetUnansweredCreate(store, keys)
      return { kind: 'refused', reason, beforePayment: true }
    }
    // The marker stays: only the user can decide to risk a second create.
    return { kind: 'no-answer', reason }
  }
  const answer = readCreateAnswer(protocol, response)
  if (answer.kind === 'accepted') {
    const job: SavedJob = {
      ...about,
      jobId: answer.jobId,
      priceUsdc: answer.priceUsdc === null ? null : answer.priceUsdc.toString(),
      quotedUsdc: quotedUsdc.toString(),
      createdAt: now(),
      ...(tag === undefined ? {} : { tag }),
    }
    // Remember the job before anything else can fail: it is the only way back to a video that is being made.
    try {
      store.setItem(keys.job, JSON.stringify(job))
    } catch {
      // A browser that refuses the write (storage full) still has a job at the seller. It is handed back so this page waits for it; the marker of an unanswered create stays, so a reload knows a job may have started and no second one is sent.
      return { kind: 'accepted', job, priceAboveQuote: priceAboveQuote(job) }
    }
    forgetUnansweredCreate(store, keys)
    return { kind: 'accepted', job, priceAboveQuote: priceAboveQuote(job) }
  }
  // The seller (or the buyer's own check) answered and no job started.
  forgetUnansweredCreate(store, keys)
  return answer.kind === 'needs-funds'
    ? { kind: 'needs-funds', requiredReserveUsdc: answer.requiredReserveUsdc, reason: answer.reason }
    : { kind: 'refused', reason: `HTTP ${answer.status}: ${answer.reason}` }
}

/**
 * Running one paid edit: create the job once, remember it before anything
 * else, then ask for it until the finished video streams back.
 *
 * Two rules keep a mistake from costing a second video:
 * - a create is never repeated while a job is remembered, or while an earlier
 *   create may have reached the seller without an answer;
 * - the video is charged when it is delivered, so nothing here downloads a job
 *   whose accepted price is above the price the user agreed to.
 */
import type { SerializedHttpResponse } from '@antseed/web-sdk'
import type { KeyValueStore } from './buyerKey.ts'
import { forgetJob, loadJob, submitPaidCreate, type CreateOutcome, type EditSession, type JobKeys, type SavedJob } from './paidCreate.ts'
import {
  createRequest,
  readRetrieveAnswer,
  retrieveRequest,
  type EditInput,
  type EditTarget,
} from './videoRequest.ts'

export {
  CreateBlockedError,
  JOB_STORAGE,
  PENDING_CREATE_STORAGE,
  PROOF_JOB_KEYS,
  forgetJob,
  forgetUnansweredCreate,
  loadJob,
  priceAboveQuote,
  unansweredCreate,
  type CreateOutcome,
  type EditSession,
  type JobKeys,
  type SavedJob,
} from './paidCreate.ts'
import { reasonOf } from '../lib/errors.ts'
import { MAX_EDIT_USDC } from './config.ts'
import { dollars } from './usdc.ts'

export interface CreateArgs {
  session: EditSession
  target: EditTarget
  sellerPeerId: string
  input: EditInput
  /** The price on the button, in USDC base units. */
  quotedUsdc: bigint
  store: KeyValueStore
  now?: () => number
  /** Which pair of storage keys to use: each page keeps its own unfinished job. */
  keys: JobKeys
  /** Saved with the job as `SavedJob.tag`. */
  tag?: string
  /** See `PaidCreateArgs.signatures`. */
  signatures?: () => number | null
}

export function createEdit({ target, sellerPeerId, input, keys, ...rest }: CreateArgs): Promise<CreateOutcome> {
  return submitPaidCreate({
    ...rest,
    keys,
    protocol: target.protocol,
    request: () => createRequest(target, input),
    job: { provider: target.provider, service: target.service, protocol: target.protocol, sellerPeerId, seconds: input.seconds, resolution: input.resolution, prompt: input.prompt.trim() },
    blocked: {
      running: 'An edit is already running. Resume it; a second create would buy a second video.',
      unanswered: 'An earlier request got no answer and may have started a job. Clear it first if you accept that risk.',
    },
  })
}

export type WaitOutcome =
  /** The finished video. It was charged at this moment, once. */
  | { kind: 'delivered'; video: Blob; bytes: number }
  /** The job is over without a video and is forgotten. The video is not charged. */
  | { kind: 'failed'; reason: string }
  /** Waiting stopped but the job is kept: it can be resumed. */
  | { kind: 'kept'; reason: string }

export type WaitEvent =
  /** A line for the log. `sellerStatus` is set when the line is the seller's own word for where the job stands ("queued", "processing"). */
  | { type: 'status'; text: string; sellerStatus?: string }
  | { type: 'download'; bytes: number }

export interface WaitArgs {
  session: EditSession
  job: SavedJob
  store: KeyValueStore
  onEvent?(event: WaitEvent): void
  signal?: AbortSignal
  /** Seconds between checks. */
  pollSeconds?: number
  /** Checks before giving up for now (the job is kept). 120 × 10 s = 20 minutes. */
  maxPolls?: number
  sleep?(ms: number, signal?: AbortSignal): Promise<void>
  /** Which pair of storage keys to use: each page keeps its own unfinished job. */
  keys: JobKeys
  /**
   * Called with the finished video before the job is forgotten, so a caller can
   * put it somewhere durable first. If it throws, the job is kept: the video
   * was delivered (and charged) but only the job can fetch it again.
   */
  onDelivered?(video: Blob, bytes: number): Promise<void> | void
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    signal?.addEventListener('abort', done, { once: true })
  })
}

const NOT_CHARGED = 'The video is not charged.'

/** The first `count` bytes of a file that arrived in pieces of any size. */
function firstBytes(chunks: readonly Uint8Array[], count: number): Uint8Array {
  const head = new Uint8Array(count)
  let filled = 0
  for (const chunk of chunks) {
    if (filled >= count) break
    const part = chunk.subarray(0, count - filled)
    head.set(part, filled)
    filled += part.length
  }
  return head.subarray(0, filled)
}

export async function waitForEdit({ session, job, store, onEvent, signal, pollSeconds = 10, maxPolls = 120, sleep = defaultSleep, keys, onDelivered }: WaitArgs): Promise<WaitOutcome> {
  const emit = (text: string) => onEvent?.({ type: 'status', text })
  let unreachable = 0
  let unknown = 0
  let unrecorded = 0
  // Another tab may have finished this job and started the next under the same keys: only this job is ever forgotten here.
  const forgetThisJob = () => {
    if (loadJob(store, keys)?.jobId === job.jobId) forgetJob(store, keys)
  }
  for (let poll = 1; poll <= maxPolls; poll++) {
    if (signal?.aborted) return { kind: 'kept', reason: 'Stopped. The job is kept and can be resumed.' }
    const chunks: Uint8Array[] = []
    let bytes = 0
    let response: SerializedHttpResponse | null = null
    let wait = pollSeconds
    try {
      response = await session.request(retrieveRequest(job, job.jobId), {
        onChunk: (data) => {
          if (data.length === 0) return
          chunks.push(data)
          bytes += data.length
          onEvent?.({ type: 'download', bytes })
        },
      })
    } catch (cause) {
      unreachable += 1
      const reason = reasonOf(cause)
      emit(bytes > 0 ? `Download interrupted after ${bytes} bytes: ${reason}` : `Seller not reachable: ${reason}`)
      if (unreachable >= 5) return { kind: 'kept', reason: `The seller could not be reached five times in a row (${reason}). The job is kept; resume later.` }
    }
    if (response) {
      unreachable = 0
      const head = firstBytes(chunks, 12)
      const answer = readRetrieveAnswer(response, { bytes, head })
      if (answer.kind !== 'unknown') unknown = 0
      switch (answer.kind) {
        case 'delivered': {
          const video = new Blob(chunks as BlobPart[], { type: 'video/mp4' })
          if (onDelivered) {
            try {
              await onDelivered(video, bytes)
            } catch (cause) {
              const reason = reasonOf(cause)
              return { kind: 'kept', reason: `The video arrived and was charged, but it could not be saved in this browser (${reason}). The job is kept so it can be fetched again.` }
            }
          }
          forgetThisJob()
          return { kind: 'delivered', video, bytes }
        }
        case 'unrecorded':
          unrecorded += 1
          emit('The file arrived but the delivery could not be saved in this browser. Downloading again.')
          if (unrecorded >= 3) return { kind: 'kept', reason: 'The video arrived three times but this browser could not record it. The job is kept; check the browser has storage left.' }
          break
        case 'not-accepted':
          forgetThisJob()
          return { kind: 'failed', reason: `${answer.reason}. ${NOT_CHARGED}` }
        case 'processing':
          onEvent?.({ type: 'status', text: `Seller says: ${answer.sellerStatus.toLowerCase()}`, sellerStatus: answer.sellerStatus.toLowerCase() })
          break
        case 'failed':
          forgetThisJob()
          return { kind: 'failed', reason: `${answer.reason}. ${NOT_CHARGED} A price above ${dollars(MAX_EDIT_USDC)} keeps the opening fee.` }
        case 'gone':
          forgetThisJob()
          return { kind: 'failed', reason: `The seller no longer has this job (HTTP ${answer.status}). ${NOT_CHARGED}` }
        case 'busy':
          wait = Math.min(Math.max(answer.retryAfterSeconds ?? pollSeconds, 1), 120)
          emit(`Seller is busy; asking again in ${wait} s`)
          break
        case 'unknown':
          unknown += 1
          emit(`Seller cannot read the job right now: ${answer.reason}`)
          if (unknown >= 30) return { kind: 'kept', reason: 'The seller could not read the job for five minutes. The job is kept; resume later.' }
          break
        case 'too-large':
          return { kind: 'kept', reason: `The finished video is larger than this page accepts (${answer.reason}). The job is kept.` }
        case 'stopped':
          return { kind: 'kept', reason: `The seller refused the check (HTTP ${answer.status}: ${answer.reason}). ${NOT_CHARGED} The job is kept until you forget it.` }
      }
    }
    if (poll < maxPolls) await sleep(wait * 1000, signal)
  }
  return { kind: 'kept', reason: 'Still not ready after 20 minutes. The job is kept; resume to keep waiting.' }
}

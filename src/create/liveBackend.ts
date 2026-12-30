/**
 * Real generations through the Antseed network.
 *
 * This file never opens a client: only one may exist in a tab, and the studio
 * already has it. It is handed the two things a client does (list sellers,
 * connect to one) and the buyer's account facts, and does the rest:
 *
 *   attachLive({
 *     sellers: () => client.sellers(),
 *     connect: (seller) => client.connect(seller),   // a session with request(input, callbacks)
 *     account: () => ({ networkReachable: true, freeDepositUsdc: buyer.freeUsdc }),
 *     store: localStorage,
 *   })
 *
 * Money rules, all enforced here or in the files this calls:
 * - nothing is sent until `generateImage` or `createVideo` is called, which
 *   the store does only on a click of the priced button;
 * - a request above 5.00 USDC is refused before it is built (the quotes);
 * - a video create is never repeated while a job is remembered or unanswered;
 * - a request is sent a second time, once, only when it ended without an
 *   answer and the buyer's key signed no payment authorization while it was
 *   out (`signatures`): a seller can take nothing without one, so the second
 *   request cannot buy a second result;
 * - the accepted price is compared with the quote before any download (the
 *   store stops and asks when `priceAboveQuote` is true).
 */
import type { SellerSummary } from '@antseed/web-sdk'
import type { KeyValueStore } from '../network/buyerKey'
import { imageOffers, videoGenOffers } from '../network/generationOffers'
import { imageRequest, quoteImages, readImageAnswer, readImageFault, sniffImage } from '../network/imageRequest'
import { CreateBlockedError, forgetJob, forgetUnansweredCreate, loadJob, unansweredCreate, waitForEdit, type EditSession } from '../network/videoEdit'
import { GENERATION_JOB_KEYS, createVideo } from '../network/videoGen'
import { quoteVideoGen } from '../network/videoGenRequest'
import type { AccountFacts, GenerationBackend } from './backend'
import { reasonOf } from '../lib/errors'

export interface LiveBackendDeps {
  /** The relay's current seller list. */
  sellers(): Promise<SellerSummary[]>
  /** A session with one seller. Only `request(input, callbacks)` is used. */
  connect(seller: SellerSummary): Promise<EditSession>
  account(): Promise<AccountFacts> | AccountFacts
  /** Where the video job is remembered across reloads: `localStorage`. */
  store: KeyValueStore
  now?(): number
  /** Passed to the waiting loop; tests make it instant. */
  sleep?(ms: number, signal?: AbortSignal): Promise<void>
  /**
   * How many payment authorizations the buyer's key has signed so far, or null
   * when that is not known. Left out, nothing is ever sent a second time.
   */
  signatures?(): number | null
  /** False when the buyer is the Antseed app, whose answers are not held to one browser frame. Left out, the browser path is assumed. */
  browserPath?(): boolean
  /** Download a picture a seller answered with as an https link. Defaults to `fetch`. */
  fetchLink?(url: string): Promise<Blob>
}

/** The largest picture taken from a seller's link. Far above any picture a model makes, far below what would fill memory. */
export const MAX_LINKED_PICTURE_BYTES = 64 * 1024 * 1024
const LINK_TIMEOUT_MS = 60_000

async function fetchPicture(url: string): Promise<Blob> {
  // No cookies and no referrer: the host only learns that someone fetched the picture.
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(LINK_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  if (Number(response.headers.get('content-length') ?? 0) > MAX_LINKED_PICTURE_BYTES) throw new Error('the file is too large to be a picture')
  return response.blob()
}

/**
 * A linked file as a picture of the type its first bytes say it is. What the
 * host calls it is not trusted: a seller chooses the link, and an SVG or a web
 * page served as `image/...` must never be kept as a result.
 */
async function pictureFrom(file: Blob): Promise<Blob> {
  if (file.size > MAX_LINKED_PICTURE_BYTES) throw new Error('the file is too large to be a picture')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const mime = sniffImage(bytes)
  if (!mime) throw new Error('not a picture')
  return new Blob([bytes as BlobPart], { type: mime })
}

export function liveBackend({ sellers, connect, account, store, now, sleep, signatures, browserPath, fetchLink = fetchPicture }: LiveBackendDeps): GenerationBackend {
  const keys = GENERATION_JOB_KEYS
  return {
    connected: true,
    get browserPath() {
      return browserPath?.() ?? true
    },
    async offers() {
      const list = await sellers()
      return { image: imageOffers(list), video: videoGenOffers(list) }
    },
    async account() {
      return account()
    },
    quoteImages,
    quoteVideo: quoteVideoGen,

    async generateImage(offer, input, quotedUsdc) {
      let session: EditSession
      try {
        session = await connect(offer.seller)
      } catch (cause) {
        return { kind: 'failed', reason: `The seller could not be reached (${reasonOf(cause)}). Nothing was sent.`, charged: 'no' }
      }
      const request = imageRequest(offer, input)
      let answer
      try {
        const signedBefore = signatures?.() ?? null
        try {
          answer = readImageAnswer(await session.request(request))
        } catch (cause) {
          const signedNow = signatures?.() ?? null
          if (readImageFault(cause).kind !== 'no-answer' || signedBefore === null || signedNow !== signedBefore) throw cause
          // Nothing was signed for payment, so nothing can be charged for the lost request: connect again and send it once more.
          try {
            session = await connect(offer.seller)
          } catch (again) {
            return { kind: 'failed', reason: `No answer came back (${reasonOf(cause)}), and the seller could not be reached again (${reasonOf(again)}). No payment was signed, so nothing was charged.`, charged: 'no' }
          }
          try {
            answer = readImageAnswer(await session.request(request))
          } catch (second) {
            if (readImageFault(second).kind === 'no-answer' && (signatures?.() ?? null) === signedBefore) {
              return { kind: 'failed', reason: `No answer came back, twice in a row (${reasonOf(second)}). No payment was signed, so nothing was charged. Try again.`, charged: 'no' }
            }
            throw second
          }
        }
      } catch (cause) {
        const fault = readImageFault(cause)
        return { kind: 'failed', reason: fault.reason, charged: fault.kind === 'not-sent' ? 'no' : 'maybe' }
      }
      switch (answer.kind) {
        case 'image':
          return { kind: 'made', image: new Blob([answer.bytes as BlobPart], { type: answer.mime }), chargedUsdc: quotedUsdc }
        case 'link':
          try {
            const image = await pictureFrom(await fetchLink(answer.url))
            return { kind: 'made', image, chargedUsdc: quotedUsdc }
          } catch (cause) {
            return {
              kind: 'failed',
              reason: `The seller answered with a link instead of the picture, and this browser could not download it (${reasonOf(cause)}). It was made, so it may be charged.`,
              charged: 'maybe',
            }
          }
        case 'needs-funds':
          return { kind: 'needs-funds', requiredReserveUsdc: answer.requiredReserveUsdc, reason: answer.reason }
        case 'refused':
          return { kind: 'failed', reason: `The seller refused (HTTP ${answer.status}): ${answer.reason}. Nothing was made.`, charged: 'no' }
        case 'empty':
          return answer.carried
            ? { kind: 'failed', reason: `${answer.reason}. It sent something in the picture's place, so it may be charged.`, charged: 'maybe' }
            : { kind: 'failed', reason: `${answer.reason}. Pictures are charged when delivered, so this one should not be.`, charged: 'no' }
      }
    },

    pendingVideo() {
      return { job: loadJob(store, keys), unansweredSince: unansweredCreate(store, keys) }
    },
    async createVideo(offer, input, quotedUsdc, tag) {
      // `createVideo` checks this again; it is checked here first so a blocked create never opens a connection.
      if (loadJob(store, keys) || unansweredCreate(store, keys) !== null) {
        throw new CreateBlockedError('A video is already being made, or an earlier request got no answer. A second create could buy a second video.')
      }
      let session: EditSession
      try {
        session = await connect(offer.seller)
      } catch (cause) {
        return { kind: 'refused', reason: `The seller could not be reached (${reasonOf(cause)})` }
      }
      const send = () => createVideo({ session, offer, input, quotedUsdc, store, keys, tag, ...(now ? { now } : {}), ...(signatures ? { signatures } : {}) })
      const first = await send()
      if (first.kind !== 'refused' || !first.beforePayment) return first
      // Nothing was signed for payment, so no paid job can exist: sending the same request once more cannot buy a second video.
      try {
        session = await connect(offer.seller)
      } catch (cause) {
        return { kind: 'refused', reason: `The request ended without an answer before any payment was signed (${first.reason}), and the seller could not be reached again (${reasonOf(cause)})` }
      }
      const second = await send()
      if (second.kind === 'refused' && second.beforePayment) {
        return { kind: 'refused', reason: `The request ended without an answer before any payment was signed, twice in a row (${second.reason})` }
      }
      return second
    },
    async waitForVideo(job, { onEvent, onDelivered, signal }) {
      let session: EditSession
      try {
        const seller = (await sellers()).find((candidate) => candidate.peerId === job.sellerPeerId)
        if (!seller) return { kind: 'kept', reason: 'The seller that has this video is not on the network right now. The job is kept; resume later.' }
        session = await connect(seller)
      } catch (cause) {
        return { kind: 'kept', reason: `The seller could not be reached (${reasonOf(cause)}). The job is kept; resume later.` }
      }
      return waitForEdit({ session, job, store, keys, onEvent, onDelivered, signal, ...(sleep ? { sleep } : {}) })
    },
    forgetVideo() {
      forgetJob(store, keys)
    },
    forgetUnanswered() {
      forgetUnansweredCreate(store, keys)
    },
  }
}

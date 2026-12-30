/**
 * What the pages run on until a buyer is attached: the relay's public seller
 * list, read-only. Real models and real prices show; nothing can be bought,
 * and nothing is made up. A video job remembered from an earlier visit is
 * still seen here (it lives in `store`), so the page can say it is waiting
 * for the wallet, and the user can give it up.
 */
import type { SellerSummary } from '@antseed/web-sdk'
import type { KeyValueStore } from '../network/buyerKey'
import { imageOffers, videoGenOffers } from '../network/generationOffers'
import { readPublicSellers } from '../network/generationSellers'
import { quoteImages } from '../network/imageRequest'
import { forgetJob, forgetUnansweredCreate, loadJob, unansweredCreate } from '../network/videoEdit'
import { GENERATION_JOB_KEYS } from '../network/videoGen'
import { quoteVideoGen } from '../network/videoGenRequest'
import type { GenerationBackend } from './backend'

export interface PublicBackendDeps {
  /** The relay's public list. Defaults to `GET {relay}/sellers`. */
  sellers?(): Promise<SellerSummary[]>
  /** Where a video job is remembered (`localStorage`), or null when there is nowhere. */
  store?: KeyValueStore | null
}

export const NOT_CONNECTED = 'No wallet is connected, so nothing was sent.'
export const WAITING_FOR_WALLET = 'This video is waiting at the seller. Connect your wallet to pick it up; the job is kept.'

export function publicBackend({ sellers = () => readPublicSellers(), store = null }: PublicBackendDeps = {}): GenerationBackend {
  const keys = GENERATION_JOB_KEYS
  let reachable = false
  return {
    connected: false,
    browserPath: true,
    async offers() {
      try {
        const list = await sellers()
        reachable = true
        return { image: imageOffers(list), video: videoGenOffers(list) }
      } catch (cause) {
        reachable = false
        throw cause
      }
    },
    async account() {
      return { networkReachable: reachable, freeDepositUsdc: null }
    },
    quoteImages,
    quoteVideo: quoteVideoGen,

    async generateImage() {
      return { kind: 'failed', reason: NOT_CONNECTED, charged: 'no' }
    },
    pendingVideo() {
      return store ? { job: loadJob(store, keys), unansweredSince: unansweredCreate(store, keys) } : { job: null, unansweredSince: null }
    },
    async createVideo() {
      return { kind: 'refused', reason: NOT_CONNECTED }
    },
    async waitForVideo() {
      return { kind: 'kept', reason: WAITING_FOR_WALLET }
    },
    forgetVideo() {
      if (store) forgetJob(store, keys)
    },
    forgetUnanswered() {
      if (store) forgetUnansweredCreate(store, keys)
    },
  }
}

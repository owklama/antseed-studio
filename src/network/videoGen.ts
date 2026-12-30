/**
 * Starting one generated video. The waiting and the download are the edit's
 * own (`waitForEdit` in `videoEdit.ts`), used with this page's storage keys;
 * only the create is written here, because an edit's create carries a source
 * video and this one does not. The same two rules hold:
 * - a create is never sent while a job is remembered, or while an earlier
 *   create may have reached a seller without an answer;
 * - the answer's price is compared with the price on the button, and the
 *   caller is told when it is higher, before anything is downloaded.
 */
import type { KeyValueStore } from './buyerKey.ts'
import type { VideoGenOffer } from './generationOffers.ts'
import { submitPaidCreate, type CreateOutcome, type EditSession, type JobKeys } from './paidCreate.ts'
import { paidSeconds, videoGenRequest, type VideoGenInput } from './videoGenRequest.ts'

/** Where the Video page remembers its job: its own pair, so it never blocks on the editor's or the proof page's. */
export const GENERATION_JOB_KEYS: JobKeys = { job: 'antseed-studio.create-job', pendingCreate: 'antseed-studio.create-sent' }

export interface CreateVideoArgs {
  session: EditSession
  offer: VideoGenOffer
  input: VideoGenInput
  /** The price on the button, in USDC base units. */
  quotedUsdc: bigint
  store: KeyValueStore
  now?: () => number
  keys?: JobKeys
  /** Saved with the job: the id of the library entry it fills. */
  tag?: string
  /** See `PaidCreateArgs.signatures`. */
  signatures?: () => number | null
}

export function createVideo({ offer, input, keys = GENERATION_JOB_KEYS, ...rest }: CreateVideoArgs): Promise<CreateOutcome> {
  return submitPaidCreate({
    ...rest,
    keys,
    protocol: offer.protocol,
    request: () => videoGenRequest(offer, input),
    job: {
      provider: offer.provider,
      service: offer.service,
      protocol: offer.protocol,
      sellerPeerId: offer.peerId,
      // What the job is paid by, which is not the chosen length when it follows a video or a sound.
      seconds: paidSeconds(offer, input),
      resolution: input.resolution,
      prompt: input.prompt.trim(),
    },
    blocked: {
      running: 'A video is already being made. Wait for it; a second create would buy a second video.',
      unanswered: 'An earlier request got no answer and may have started a video. Clear it first if you accept that risk.',
    },
  })
}

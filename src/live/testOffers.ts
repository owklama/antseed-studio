/** Offers read from the made-up seller snapshot, for tests. Seller A is the only one a browser can use for a prompt edit. */
import { sellerSummaryFromMetadata, type SellerSummary } from '@antseed/web-sdk'
import { SELLER_A, SELLER_SNAPSHOT } from '../network/fixtures/sellerSnapshot.ts'
import { editOffers, type EditOffer } from '../network/offers.ts'

export const TEST_SELLERS: SellerSummary[] = SELLER_SNAPSHOT.map(sellerSummaryFromMetadata)
export const TEST_OFFERS: EditOffer[] = editOffers(TEST_SELLERS)
/** `peerId:provider:service` of the one usable prompt offer: 480p 0.0325, 720p 0.065, 1080p 0.13 USDC a second. */
export const PROMPT_OFFER_ID = `${SELLER_A}:venice-video:example-video-to-video`
/** The one upscaler a browser can use: 0.044 USDC a video, at 2x or 4x. */
export const UPSCALE_OFFER_ID = `${SELLER_A}:venice-video:example-video-upscale`

/**
 * The sellers with one more service on Seller A: a reference-to-video model
 * that takes a photo and the video as references, 5 or 8 seconds, 0.05 USDC a
 * second at 720p. The plain list has no model a swap can run on.
 */
export function sellersWithReferenceModel(): SellerSummary[] {
  return TEST_SELLERS.map((seller) => {
    if (seller.peerId !== SELLER_A) return seller
    const summary = structuredClone(seller)
    const name = 'example-reference-to-video'
    const provider = 'venice-video'
    summary.providerServiceCapabilities![provider].services[name] = {
      inputs: ['text', 'image', 'video'],
      outputs: ['video'],
      video: { inputs: ['reference_image', 'reference_video'], requiredInputs: ['reference_image'], resolutions: ['720p', '1080p'], durationsSeconds: [5, 8] },
    }
    summary.providerServiceApiProtocols![provider].services[name] = ['venice-video']
    summary.providerServiceUnitBillingModels![provider].services[name] = {
      'venice-video': {
        version: 1,
        components: [
          { unit: 'video_seconds', priceUsd: 0.05, match: { resolution: '720p', reference_video: 'true' } },
          { unit: 'video_seconds', priceUsd: 0.089, match: { resolution: '1080p', reference_video: 'true' } },
        ],
      },
    }
    return summary
  })
}
